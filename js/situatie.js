// =====================================================================
//  Caravan / AUSF – Situația elevului, bifele din checklist și lista
//  pentru facilitatori.
//
//  • Elevul: cardul „Situația mea” (ore, participări, cotizație) și
//    bifarea sarcinilor din checklist (doar propriile bife; serverul
//    verifică asta prin ausf_checklist_guard din rls.sql).
//  • Facilitatorii (și fondatorii): tab-ul „Participanți”, cu checklistul
//    fiecărui elev. Numele vin din funcția ausf_participanti_lista()
//    (supabase/facilitatori.sql), care dă doar nume, email și rang.
// =====================================================================

let situatieParticipari = [];       // participările aprobate ale elevului
let situatieParticipariIncarcate = false;
let participantiLista = [];          // pentru facilitatori
let participantiIndisponibil = false;
let participantDeschis = null;       // emailul elevului deschis în listă
let checklistBifareInCurs = false;
let participantiiMei = [];           // facilitatori: participanții activităților lor, cu telefon
let participantiiMeiIndisponibil = false;

function esteFacilitator() {
    return (userPrivilegii || '').trim().toLowerCase() === 'facilitator';
}

function emailulMeu() {
    const user = getCurrentUser();
    return (user && user.email) ? user.email.trim().toLowerCase() : '';
}

// ---------- Situația mea ----------

async function incarcaSituatieParticipari() {
    const email = emailulMeu();
    if (!email || isOwner) return;
    try {
        const res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*&VolunteerEmail=eq.${encodeURIComponent(email)}&Status=eq.Approved&order=id.desc&limit=500`,
            { method: 'GET', headers: { 'Content-Type': 'application/json' } }
        );
        if (res.ok) {
            situatieParticipari = await res.json();
            situatieParticipariIncarcate = true;
        }
    } catch (err) {
        console.error('Error loading approved participations', err);
    }
}

function situatieDataRand(row) {
    if (row[PARTICIPATION_DATE_COLUMN]) return row[PARTICIPATION_DATE_COLUMN];
    // activitățile au data în lista de activități
    const act = row.ActivityId != null
        ? (currentActivities || []).find(a => String(a.supabase_id ?? a.id) === String(row.ActivityId))
        : null;
    if (act && act.date) return act.date;
    return row.created_at || null;
}

function situatieRanduri() {
    const randuri = (situatieParticipari || []).map(row => {
        const voluntariat = typeof isVolunteeringEntry === 'function' && isVolunteeringEntry(row);
        const nume = String(row.ActivityName || 'Activitate').split(' · ').slice(0, 2).join(' · ');
        return {
            nume,
            tip: voluntariat ? 'Voluntariat' : 'Activitate',
            data: situatieDataRand(row),
            ore: Number(row.Hours || 0)
        };
    });
    // orele de hackathon finalizate (hackathon.js)
    if (typeof hkInscrierileMele !== 'undefined') {
        (hkInscrierileMele || []).filter(i => i.status === 'Finalizat' && Number(i.ore_aprobate) > 0).forEach(i => {
            const sesiune = (typeof hkSesiuni !== 'undefined' ? hkSesiuni : []).find(s => s.id === i.hackathon_id);
            randuri.push({
                nume: sesiune ? sesiune.nume : 'Hackathon',
                tip: 'Hackathon',
                data: i.finalizat_la || (sesiune && sesiune.data_sfarsit) || null,
                ore: Number(i.ore_aprobate)
            });
        });
    }
    randuri.sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    return randuri;
}

function situatieCotizatie() {
    if (typeof cotSituatie !== 'function') return null;
    if (typeof cotizatieIndisponibila !== 'undefined' && cotizatieIndisponibila) return null;
    const s = cotSituatie(typeof cotizatiiMele !== 'undefined' ? cotizatiiMele : []);
    const clasa = s.tip === 'lazi' ? 'ok' : (s.tip === 'restant' ? 'rau' : 'neutru');
    let text = cotSituatieText(s);
    if (s.tip === 'niciuna') text = 'Nicio plată confirmată încă';
    return { clasa, text, inVerificare: s.inVerificare };
}

function renderSituatie() {
    const host = document.getElementById('situatie');
    if (!host) return;
    if (isOwner) { host.innerHTML = ''; return; }

    const act = Math.max(0, Number(currentVolunteerHoursApproved || 0));
    const vol = Math.max(0, Number(currentVolunteerHoursApprovedV2 || 0));
    const pending = Math.max(0, Number(currentVolunteerHoursPending || 0) + Number(currentVolunteerHoursPendingV2 || 0));
    const total = act + vol;
    const cot = situatieCotizatie();
    const randuri = situatieRanduri();
    const extins = host.dataset.extins === '1';
    const vizibile = extins ? randuri : randuri.slice(0, 5);

    const lista = !situatieParticipariIncarcate
        ? '<div class="sit-gol">Se încarcă participările…</div>'
        : (randuri.length === 0
            ? '<div class="sit-gol">Nu ai încă ore aprobate. Înscrie-te la o activitate ca să începi!</div>'
            : `<ul class="sit-lista">${vizibile.map(r => `
                <li>
                    <span class="sit-tip sit-tip-${r.tip.toLowerCase()}">${r.tip}</span>
                    <span class="sit-nume">${escapeHtml(r.nume)}</span>
                    <span class="sit-data">${r.data ? escapeHtml(formatShortDate(r.data)) : '—'}</span>
                    <span class="sit-ore">${formatHours(r.ore)} h</span>
                </li>`).join('')}</ul>
               ${randuri.length > 5 ? `<button type="button" class="sit-mai-mult" data-sit="extinde">${extins ? 'Arată mai puține' : `Arată toate (${randuri.length})`}</button>` : ''}`);

    host.innerHTML = `
        <div class="sit-head">
            <h2>Situația mea</h2>
        </div>
        <div class="sit-cifre">
            <div class="sit-cifra">
                <span class="sit-val">${formatHours(total)}</span>
                <span class="sit-et">ore aprobate</span>
                <span class="sit-det">${formatHours(act)} activități · ${formatHours(vol)} voluntariat</span>
            </div>
            <div class="sit-cifra">
                <span class="sit-val">${formatHours(pending)}</span>
                <span class="sit-et">ore în așteptare</span>
                <span class="sit-det">se adaugă după aprobare</span>
            </div>
            <button type="button" class="sit-cifra sit-cot sit-cot-${cot ? cot.clasa : 'neutru'}" data-sit="cotizatie">
                <span class="sit-val">${cot ? (cot.clasa === 'ok' ? '✓ La zi' : (cot.clasa === 'rau' ? '! Restanță' : '—')) : '—'}</span>
                <span class="sit-et">cotizația</span>
                <span class="sit-det">${cot ? escapeHtml(cot.text) + (cot.inVerificare ? ' · o plată în verificare' : '') : 'Indisponibilă momentan'}</span>
            </button>
        </div>
        <div class="sit-sub">
            <h3>Orele la care am participat</h3>
            ${lista}
        </div>
    `;
}

// ---------- Bifele din checklist (elev) ----------

function listaDinText(text) {
    return (text || '').split(',').map(x => x.trim()).filter(Boolean);
}

async function comutaBifaChecklist(id) {
    if (checklistBifareInCurs || isOwner) return;
    const email = emailulMeu();
    if (!email) return;
    checklistBifareInCurs = true;
    try {
        // Citim rândul proaspăt, ca să nu ștergem bifele altor elevi.
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${id}&select=*`, {
            method: 'GET', headers: { 'Content-Type': 'application/json' }
        });
        if (!res.ok) throw new Error(await res.text());
        const row = (await res.json())[0];
        if (!row) return;

        const terminat = listaDinText(row[CHECKLIST_FINISHED_COLUMN]);
        const inLucru = listaDinText(row[CHECKLIST_IN_PROGRESS_COLUMN]);
        const eu = x => x.toLowerCase() === email;
        const necesita2 = row[CHECKLIST_REQUIRED_2_COLUMN] === true;

        let nouTerminat = terminat.filter(x => !eu(x));
        let nouInLucru = inLucru.filter(x => !eu(x));
        if (terminat.some(eu)) {
            // era bifată → o debifăm
        } else if (necesita2 && !inLucru.some(eu)) {
            nouInLucru.push(email);          // prima din două participări
        } else {
            nouTerminat.push(email);          // gata
        }

        const payload = {};
        payload[CHECKLIST_FINISHED_COLUMN] = nouTerminat.join(', ');
        payload[CHECKLIST_IN_PROGRESS_COLUMN] = nouInLucru.join(', ');
        const up = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!up.ok) throw new Error(await up.text());

        await loadChecklistFromSupabase();
        renderChecklist();
    } catch (err) {
        console.error('Checklist toggle failed', err);
        alert('Nu am putut salva bifa. Încearcă din nou.');
    } finally {
        checklistBifareInCurs = false;
    }
}

// ---------- Participanți (facilitatori) ----------

async function incarcaParticipanti() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_participanti_lista`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
        });
        if (!res.ok) {
            const text = await res.text();
            if (res.status === 404 || /PGRST202|Could not find the function/i.test(text)) participantiIndisponibil = true;
            console.error('Participants list failed', res.status, text);
            participantiLista = [];
            return;
        }
        participantiIndisponibil = false;
        participantiLista = (await res.json())
            .filter(p => (p.privilegii || '').trim() !== 'Owner')
            .sort((a, b) => (a.nume || a.email || '').localeCompare(b.nume || b.email || '', 'ro'));
    } catch (err) {
        console.error('Participants list failed', err);
        participantiLista = [];
    }
}

function stareChecklistPentru(email) {
    const e = (email || '').toLowerCase();
    return (checklistActivities || []).map(item => {
        const gata = (item.finishedList || []).some(x => x.toLowerCase() === e);
        const inLucru = !gata && (item.inProgressList || []).some(x => x.toLowerCase() === e);
        return { nume: item.name, gata, inLucru, necesita2: item.required2 };
    });
}

function renderParticipanti() {
    const host = document.getElementById('participanti-lista');
    if (!host) return;
    if (participantiIndisponibil) {
        host.innerHTML = '<div class="empty-state"><p>Lista va apărea după ce fondatorii activează funcția în Supabase (pasul 10 din ghid).</p></div>';
        return;
    }
    const q = (document.getElementById('participanti-cauta')?.value || '').trim().toLowerCase();
    const total = (checklistActivities || []).length;
    const lista = participantiLista.filter(p =>
        !q || (p.nume || '').toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q));

    if (!lista.length) {
        host.innerHTML = `<div class="empty-state"><p>${q ? 'Niciun participant găsit.' : 'Nu există participanți încă.'}</p></div>`;
        return;
    }

    host.innerHTML = lista.map(p => {
        const stare = stareChecklistPentru(p.email);
        const gata = stare.filter(s => s.gata).length;
        const deschis = participantDeschis === (p.email || '').toLowerCase();
        const pct = total ? Math.round(gata / total * 100) : 0;
        return `
            <div class="part-card${deschis ? ' deschis' : ''}">
                <button type="button" class="part-head" data-part="${escapeHtml((p.email || '').toLowerCase())}" aria-expanded="${deschis}">
                    <span class="part-avatar">${escapeHtml(getInitials(p.nume || p.email || '?'))}</span>
                    <span class="part-info">
                        <span class="part-nume">${escapeHtml(p.nume || p.email || '')}</span>
                        <span class="part-rang">${escapeHtml(p.privilegii || 'Voluntar')}</span>
                    </span>
                    <span class="part-progres">
                        <span class="part-bar"><span style="width:${pct}%"></span></span>
                        <span class="part-nr">${gata}/${total}</span>
                    </span>
                </button>
                ${deschis ? `<ul class="part-sarcini">${stare.map(s => `
                    <li class="${s.gata ? 'gata' : (s.inLucru ? 'in-lucru' : '')}">
                        <span class="part-bifa">${s.gata ? '✅' : (s.inLucru ? '🔄' : '⬜')}</span>
                        <span>${escapeHtml(s.nume || '')}</span>
                        ${s.necesita2 ? `<span class="checklist-badge">${s.inLucru ? '1/2' : '2×'}</span>` : ''}
                    </li>`).join('') || '<li>Checklistul este gol.</li>'}</ul>` : ''}
            </div>`;
    }).join('');
}

// ---------- Activitățile mele (facilitatori): participanți + telefon ----------
// Datele vin din ausf_participantii_mei() (supabase/facilitatori-activitati.sql):
// doar activitățile conduse de facilitatorul logat.

async function incarcaParticipantiiMei() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_participantii_mei`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
        });
        if (!res.ok) {
            const text = await res.text();
            participantiiMeiIndisponibil = res.status === 404 || /PGRST202|Could not find the function/i.test(text);
            if (!participantiiMeiIndisponibil) console.error('ausf_participantii_mei', res.status, text);
            participantiiMei = [];
            return;
        }
        participantiiMeiIndisponibil = false;
        participantiiMei = await res.json();
    } catch (err) {
        console.error('ausf_participantii_mei', err);
        participantiiMei = [];
    }
}

// Telefonul unui participant la o activitate a mea (folosit și în fereastra „Participanți” din js/activitati-ui.js).
function telefonParticipantulMeu(activityId, identificator) {
    const id = Number(activityId);
    const cine = String(identificator || '').trim().toLowerCase();
    const r = participantiiMei.find(x => Number(x.activitate_id) === id
        && (String(x.email || '').toLowerCase() === cine || String(x.nume || '').toLowerCase() === cine));
    return r ? { nume: r.nume, telefon: r.telefon } : null;
}
window.telefonParticipantulMeu = telefonParticipantulMeu;

function linkTelefon(tel) {
    const t = String(tel || '').trim();
    if (!t) return '<span class="fac-tel fac-tel--lipsa">fără telefon</span>';
    const cifre = t.replace(/[^0-9+]/g, '');
    return `<a class="fac-tel" href="tel:${escapeHtml(cifre)}">📞 ${escapeHtml(t)}</a>`;
}

function renderActivitatileMele() {
    const host = document.getElementById('fac-activitati');
    if (!host) return;
    host.hidden = false;
    if (participantiiMeiIndisponibil) {
        host.innerHTML = '<div class="empty-state"><p>Lista activităților tale va apărea după ce fondatorii activează funcția în Supabase.</p></div>';
        return;
    }
    const azi = new Date().toISOString().slice(0, 10);
    const grupe = new Map();
    participantiiMei.forEach(r => {
        if (!grupe.has(r.activitate_id)) {
            grupe.set(r.activitate_id, { id: r.activitate_id, nume: r.activitate, data: r.data, ora: r.ora, locatie: r.locatie, oameni: [] });
        }
        if (r.nume || r.email) grupe.get(r.activitate_id).oameni.push(r);
    });
    const toate = [...grupe.values()];
    const viitoare = toate.filter(a => !a.data || a.data >= azi).sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
    const trecute = toate.filter(a => a.data && a.data < azi).sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 5);

    const card = (a, trecuta) => `
        <div class="fac-act${trecuta ? ' fac-act--trecuta' : ''}">
            <div class="fac-act-head">
                <span class="fac-act-nume">${escapeHtml(a.nume || 'Activitate')}</span>
                <span class="fac-act-meta">📅 ${a.data ? escapeHtml(formatDate(a.data)) : 'fără dată'}${a.ora ? ` · 🕐 ${escapeHtml(a.ora)}` : ''}${a.locatie ? ` · 📍 ${escapeHtml(a.locatie)}` : ''} · <strong>${a.oameni.length}</strong> ${a.oameni.length === 1 ? 'participant' : 'participanți'}</span>
            </div>
            ${a.oameni.length
                ? `<ul class="fac-pers">${a.oameni.map(o => `
                    <li><span class="fac-pers-nume">${escapeHtml(o.nume || o.email || '')}</span>${linkTelefon(o.telefon)}</li>`).join('')}</ul>`
                : '<div class="fac-gol">Nu s-a înscris nimeni încă.</div>'}
        </div>`;

    host.innerHTML = `
        <div class="section-header">
            <h2>Activitățile mele</h2>
            <p class="section-subtitle">Cine s-a înscris la activitățile pe care le conduci. Apasă pe număr ca să suni. Telefoanele sunt doar pentru organizare.</p>
        </div>
        ${viitoare.length ? viitoare.map(a => card(a, false)).join('') : '<div class="empty-state"><p>Nu ai activități viitoare. Le creezi din tab-ul Activități → „Adaugă activitate”.</p></div>'}
        ${trecute.length ? `<h3 class="fac-trecute-titlu">Ultimele activități trecute</h3>${trecute.map(a => card(a, true)).join('')}` : ''}`;
}

// ---------- Pornire ----------

async function initSituatie() {
    const sit = document.getElementById('situatie');
    sit?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-sit]');
        if (!btn) return;
        if (btn.dataset.sit === 'extinde') {
            sit.dataset.extins = sit.dataset.extins === '1' ? '0' : '1';
            renderSituatie();
        }
        if (btn.dataset.sit === 'cotizatie') goToTab('payments');
    });

    document.getElementById('checklist-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-bifa]');
        if (btn) comutaBifaChecklist(btn.dataset.bifa);
    });

    // Tab-ul Participanți: doar facilitatori și fondatori.
    const poateVedea = esteFacilitator() || isOwner;
    document.querySelectorAll('.facilitator-only').forEach(el => {
        el.style.display = poateVedea ? '' : 'none';
    });
    if (esteFacilitator()) {
        await incarcaParticipantiiMei();
        renderActivitatileMele();
    }
    if (poateVedea) {
        document.getElementById('participanti-cauta')?.addEventListener('input', renderParticipanti);
        document.getElementById('participanti-lista')?.addEventListener('click', (e) => {
            const btn = e.target.closest('[data-part]');
            if (!btn) return;
            participantDeschis = participantDeschis === btn.dataset.part ? null : btn.dataset.part;
            renderParticipanti();
        });
        await incarcaParticipanti();
        renderParticipanti();
    }

    if (!isOwner) {
        await incarcaSituatieParticipari();
        renderSituatie();
    }
}
