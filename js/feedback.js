// =====================================================================
//  Feedback după activități (supabase/feedback.sql)
//  • Elevul: la activitățile la care a fost înscris și care au avut loc,
//    butonul „⭐ Lasă feedback”: steluțe pentru activitate și pentru echipă,
//    plus „Ce ai schimba?”. Îl poate modifica oricând.
//  • Fondatorii: văd pe fiecare activitate media și părerile, cu nume.
//  • Facilitatorii: văd același lucru la activitățile lor, fără nume.
//  Se încarcă după activitati-ui.js și folosește: supaFetch, SUPABASE_URL,
//  isOwner, isFacilitator, isMyFacilitatedActivity, myActivities,
//  currentActivities, allVolunteers, escapeHtml, formatDate, ziuaDeAzi.
// =====================================================================

const FEEDBACK_TABLE = 'feedback';
let feedbackIndisponibil = false;      // tabelul nu există încă în Supabase
let feedbackulMeu = {};                // activitate_id -> rândul meu
let feedbackEchipa = [];               // pentru fondatori / facilitatori
let feedbackActivitateDeschisa = null;

function feedbackLipsa(status, text) {
    return status === 404 || /PGRST20[25]|Could not find the (table|function)/i.test(text || '');
}

function feedbackActivitateTrecuta(activity) {
    return !!activity && !!activity.date && String(activity.date).slice(0, 10) <= ziuaDeAzi();
}

function feedbackStele(n) {
    // 4,5 rămâne 4 stele pline (nu se rotunjește în sus decât de la ,75)
    const v = Math.max(0, Math.min(5, Math.floor((Number(n) || 0) + 0.25)));
    return '★★★★★'.slice(0, v) + '☆☆☆☆☆'.slice(0, 5 - v);
}

function feedbackMedie(lista, cheie) {
    if (!lista.length) return 0;
    return lista.reduce((s, f) => s + Number(f[cheie] || 0), 0) / lista.length;
}

function feedbackNr(n) {
    return Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 1 });
}

// ---------- încărcare ----------
async function incarcaFeedback() {
    feedbackulMeu = {};
    feedbackEchipa = [];
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${FEEDBACK_TABLE}?select=*&order=creat_la.desc`, { method: 'GET' });
        const text = await res.text();
        if (!res.ok) {
            feedbackIndisponibil = feedbackLipsa(res.status, text);
            if (!feedbackIndisponibil) console.error('feedback', res.status, text);
            return;
        }
        feedbackIndisponibil = false;
        const rows = JSON.parse(text);
        const eu = (getCurrentUser()?.email || '').toLowerCase();
        rows.filter(r => String(r.email || '').toLowerCase() === eu)
            .forEach(r => { feedbackulMeu[Number(r.activitate_id)] = r; });
        if (isOwner) {
            feedbackEchipa = rows;
        } else if (isFacilitator) {
            const r2 = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_feedback_activitati_mele`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}'
            });
            if (r2.ok) feedbackEchipa = await r2.json();
        }
    } catch (err) {
        console.error('feedback', err);
    }
}

// ---------- ce se vede pe carduri ----------
// Pe cardurile din „M-am înscris”: butonul pentru elev.
function feedbackButonHtml(activity) {
    if (feedbackIndisponibil || !feedbackActivitateTrecuta(activity)) return '';
    const id = Number(activity.supabase_id || activity.id);
    const al = feedbackulMeu[id];
    if (al) {
        return `<button type="button" class="feedback-btn feedback-btn--trimis" onclick="event.stopPropagation(); deschideFeedback(${id})" title="Modifică feedbackul">
            <span class="feedback-stele-mici">${feedbackStele(al.nota_activitate)}</span> Feedback trimis · modifică</button>`;
    }
    return `<button type="button" class="feedback-btn" onclick="event.stopPropagation(); deschideFeedback(${id})">⭐ Lasă feedback</button>`;
}

// Pe cardurile din „Toate”: media, pentru fondatori și pentru facilitatorul activității.
function feedbackRezumatHtml(activity) {
    if (feedbackIndisponibil) return '';
    if (!isOwner && !(isFacilitator && typeof isMyFacilitatedActivity === 'function' && isMyFacilitatedActivity(activity))) return '';
    const id = Number(activity.supabase_id || activity.id);
    const lista = feedbackEchipa.filter(f => Number(f.activitate_id) === id);
    if (!lista.length) {
        return feedbackActivitateTrecuta(activity) ? '<div class="feedback-rezumat feedback-rezumat--gol">⭐ Niciun feedback încă</div>' : '';
    }
    return `<button type="button" class="feedback-rezumat" onclick="event.stopPropagation(); deschideRezultateFeedback(${id})" title="Vezi părerile">
        ⭐ <strong>${feedbackNr(feedbackMedie(lista, 'nota_activitate'))}</strong> activitate · <strong>${feedbackNr(feedbackMedie(lista, 'nota_echipa'))}</strong> echipă
        <span>· ${lista.length} ${lista.length === 1 ? 'părere' : 'păreri'} →</span></button>`;
}

// Deasupra listei „M-am înscris”: câte activități așteaptă feedback.
function feedbackAmintire() {
    const host = document.getElementById('feedback-amintire');
    if (!host) return;
    if (feedbackIndisponibil || isOwner) { host.innerHTML = ''; return; }
    const lipsa = (myActivities || []).filter(a => feedbackActivitateTrecuta(a) && !feedbackulMeu[Number(a.supabase_id || a.id)]);
    if (!lipsa.length) { host.innerHTML = ''; return; }
    host.innerHTML = `<div class="feedback-amintire">
        <span>⭐ Ai ${lipsa.length === 1 ? 'o activitate' : `${lipsa.length} activități`} fără feedback. Spune-ne cum a fost, durează 30 de secunde.</span>
        <button type="button" class="feedback-btn" onclick="deschideFeedback(${Number(lipsa[0].supabase_id || lipsa[0].id)})">Dă feedback</button>
    </div>`;
}

// ---------- fereastra pentru elev ----------
function feedbackRandStele(nume, eticheta, valoare) {
    return `<fieldset class="feedback-intrebare">
        <legend>${eticheta}</legend>
        <div class="feedback-stele" role="radiogroup" aria-label="${escapeHtml(eticheta)}">
            ${[5, 4, 3, 2, 1].map(n => `
                <input type="radio" id="fb-${nume}-${n}" name="${nume}" value="${n}" ${Number(valoare) === n ? 'checked' : ''}>
                <label for="fb-${nume}-${n}" title="${n} ${n === 1 ? 'stea' : 'stele'}">★</label>`).join('')}
        </div>
        <div class="feedback-stele-text" data-text-pentru="${nume}"></div>
    </fieldset>`;
}

const FEEDBACK_TEXT_STELE = ['', 'Slab', 'Așa și așa', 'Bine', 'Foarte bine', 'Excelent'];

function deschideFeedback(activitateId) {
    const activity = (myActivities || []).find(a => Number(a.supabase_id || a.id) === Number(activitateId))
        || (currentActivities || []).find(a => Number(a.supabase_id || a.id) === Number(activitateId));
    if (!activity) return;
    feedbackActivitateDeschisa = Number(activitateId);
    const al = feedbackulMeu[feedbackActivitateDeschisa] || {};
    const m = document.getElementById('feedback-modal');
    m.querySelector('.feedback-titlu-activitate').textContent = `${activity.name} · ${formatDate(activity.date)}`;
    m.querySelector('#feedback-intrebari').innerHTML =
        feedbackRandStele('nota_activitate', 'Cum ți s-a părut activitatea?', al.nota_activitate) +
        feedbackRandStele('nota_echipa', 'Cum a fost echipa care a organizat-o?', al.nota_echipa);
    document.getElementById('feedback-text').value = al.ce_ai_schimba || '';
    document.getElementById('feedback-mesaj').textContent = '';
    m.querySelectorAll('.feedback-stele input:checked').forEach(i => actualizeazaTextStele(i));
    m.classList.add('active');
}

function actualizeazaTextStele(input) {
    const t = document.querySelector(`[data-text-pentru="${input.name}"]`);
    if (t) t.textContent = FEEDBACK_TEXT_STELE[Number(input.value)] || '';
}

function inchideFeedback() {
    document.getElementById('feedback-modal')?.classList.remove('active');
}

async function trimiteFeedback(e) {
    e.preventDefault();
    const mesaj = document.getElementById('feedback-mesaj');
    const notaA = document.querySelector('#feedback-modal input[name="nota_activitate"]:checked');
    const notaE = document.querySelector('#feedback-modal input[name="nota_echipa"]:checked');
    if (!notaA || !notaE) {
        mesaj.textContent = 'Alege câte o notă (steluțe) la ambele întrebări.';
        mesaj.className = 'form-hint form-hint--eroare';
        return;
    }
    const corp = {
        nota_activitate: Number(notaA.value),
        nota_echipa: Number(notaE.value),
        ce_ai_schimba: document.getElementById('feedback-text').value.trim().slice(0, 500) || null
    };
    const id = feedbackActivitateDeschisa;
    const exista = feedbackulMeu[id];
    mesaj.textContent = 'Se trimite…';
    mesaj.className = 'form-hint';
    try {
        const res = exista
            ? await supaFetch(`${SUPABASE_URL}/rest/v1/${FEEDBACK_TABLE}?id=eq.${exista.id}`, {
                method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corp) })
            : await supaFetch(`${SUPABASE_URL}/rest/v1/${FEEDBACK_TABLE}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
                body: JSON.stringify(Object.assign({ activitate_id: id }, corp)) });
        if (!res.ok) {
            const text = await res.text();
            console.error('feedback trimis', res.status, text);
            mesaj.textContent = /row-level security/i.test(text)
                ? 'Poți da feedback doar la activitățile la care ai fost înscris, după ce au avut loc.'
                : 'Nu s-a putut trimite. Încearcă din nou.';
            mesaj.className = 'form-hint form-hint--eroare';
            return;
        }
        inchideFeedback();
        await reimprospateazaFeedback();
        if (typeof showToast === 'function') showToast('Mulțumim pentru feedback! ⭐');
    } catch (err) {
        console.error('feedback trimis', err);
        mesaj.textContent = 'Nu s-a putut trimite. Încearcă din nou.';
        mesaj.className = 'form-hint form-hint--eroare';
    }
}

// ---------- fereastra cu rezultatele (fondatori / facilitatori) ----------
function feedbackNumeElev(email) {
    const e = String(email || '').toLowerCase();
    const v = (typeof allVolunteers !== 'undefined' ? allVolunteers : []).find(x => String(x.Email || '').toLowerCase() === e);
    return (v && v.NumeComplet) || e;
}

function deschideRezultateFeedback(activitateId) {
    const id = Number(activitateId);
    const activity = (currentActivities || []).find(a => Number(a.supabase_id || a.id) === id);
    const lista = feedbackEchipa.filter(f => Number(f.activitate_id) === id);
    const m = document.getElementById('feedback-rezultate-modal');
    m.querySelector('.feedback-titlu-activitate').textContent = activity ? `${activity.name} · ${formatDate(activity.date)}` : '';
    const distributie = cheie => [5, 4, 3, 2, 1].map(n => {
        const c = lista.filter(f => Number(f[cheie]) === n).length;
        const pct = lista.length ? Math.round(c / lista.length * 100) : 0;
        return `<div class="fb-bara"><span>${n}★</span><i><b style="width:${pct}%"></b></i><span>${c}</span></div>`;
    }).join('');
    const cuNume = isOwner;
    m.querySelector('#feedback-rezultate').innerHTML = `
        <div class="fb-medii">
            <div class="fb-medie"><strong>${feedbackNr(feedbackMedie(lista, 'nota_activitate'))}</strong><span>${feedbackStele(feedbackMedie(lista, 'nota_activitate'))}</span><em>activitatea</em>${distributie('nota_activitate')}</div>
            <div class="fb-medie"><strong>${feedbackNr(feedbackMedie(lista, 'nota_echipa'))}</strong><span>${feedbackStele(feedbackMedie(lista, 'nota_echipa'))}</span><em>echipa</em>${distributie('nota_echipa')}</div>
        </div>
        <p class="form-hint">${lista.length} ${lista.length === 1 ? 'părere' : 'păreri'}${cuNume ? '' : ' · anonime'}</p>
        <h3 class="fb-subtitlu">Ce ar schimba</h3>
        ${lista.filter(f => f.ce_ai_schimba).length
            ? lista.filter(f => f.ce_ai_schimba).map(f => `
                <div class="fb-comentariu">
                    <div class="fb-comentariu-cap"><span>${feedbackStele(f.nota_activitate)}</span>${cuNume ? `<strong>${escapeHtml(feedbackNumeElev(f.email))}</strong>` : ''}</div>
                    <p>${escapeHtml(f.ce_ai_schimba)}</p>
                </div>`).join('')
            : '<div class="vol-history-empty">Nimeni nu a scris încă ce ar schimba.</div>'}`;
    m.classList.add('active');
}

function inchideRezultateFeedback() {
    document.getElementById('feedback-rezultate-modal')?.classList.remove('active');
}

// ---------- pornire ----------
async function reimprospateazaFeedback() {
    await incarcaFeedback();
    if (typeof renderMyActivities === 'function') renderMyActivities();
    if (typeof renderCurrentActivities === 'function') renderCurrentActivities();
    feedbackAmintire();
}

function construiesteFerestreFeedback() {
    if (document.getElementById('feedback-modal')) return;
    const html = `
    <div class="modal" id="feedback-modal">
        <div class="modal-content modal-content--compact">
            <span class="close" data-fb-inchide>&times;</span>
            <h2>Cum a fost?</h2>
            <p class="box-subtitle feedback-titlu-activitate"></p>
            <form id="feedback-form" novalidate>
                <div id="feedback-intrebari"></div>
                <div class="form-group">
                    <label for="feedback-text">Ce ai schimba? <small>(opțional)</small></label>
                    <textarea id="feedback-text" rows="3" maxlength="500" placeholder="ex.: mai mult timp pentru exerciții, o pauză la mijloc…"></textarea>
                </div>
                <p class="form-hint" id="feedback-mesaj" role="status"></p>
                <button type="submit" class="submit-btn">Trimite feedbackul</button>
                <p class="user-profile-note feedback-nota">Fondatorii văd cine a scris. Facilitatorii văd părerile fără nume.</p>
            </form>
        </div>
    </div>
    <div class="modal" id="feedback-rezultate-modal">
        <div class="modal-content">
            <span class="close" data-fb-rez-inchide>&times;</span>
            <h2>Feedback</h2>
            <p class="box-subtitle feedback-titlu-activitate"></p>
            <div id="feedback-rezultate"></div>
        </div>
    </div>`;
    document.body.insertAdjacentHTML('beforeend', html);

    document.getElementById('feedback-form').addEventListener('submit', trimiteFeedback);
    document.getElementById('feedback-modal').addEventListener('change', e => {
        if (e.target.matches('.feedback-stele input')) actualizeazaTextStele(e.target);
    });
    document.querySelector('[data-fb-inchide]').addEventListener('click', inchideFeedback);
    document.querySelector('[data-fb-rez-inchide]').addEventListener('click', inchideRezultateFeedback);
    document.getElementById('feedback-modal').addEventListener('click', e => { if (e.target.id === 'feedback-modal') inchideFeedback(); });
    document.getElementById('feedback-rezultate-modal').addEventListener('click', e => { if (e.target.id === 'feedback-rezultate-modal') inchideRezultateFeedback(); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') { inchideFeedback(); inchideRezultateFeedback(); } });

    // locul pentru amintire, deasupra listei „M-am înscris”
    const lista = document.getElementById('my-activities-list');
    const container = lista && lista.closest('.activities-container');
    if (container && !document.getElementById('feedback-amintire')) {
        container.insertAdjacentHTML('beforebegin', '<div id="feedback-amintire"></div>');
    }
}

async function initFeedback() {
    construiesteFerestreFeedback();
    await reimprospateazaFeedback();
}

window.deschideFeedback = deschideFeedback;
window.deschideRezultateFeedback = deschideRezultateFeedback;
