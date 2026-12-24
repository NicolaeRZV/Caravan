let checklistBifareInCurs = false;
let participantiiMei = [];
let participantiiMeiIndisponibil = false;

function esteFacilitator() {
    return (userPrivilegii || '').trim().toLowerCase() === 'facilitator';
}

function emailulMeu() {
    const user = getCurrentUser();
    return (user && user.email) ? user.email.trim().toLowerCase() : '';
}

function listaDinText(text) {
    return (text || '').split(',').map(x => x.trim()).filter(Boolean);
}

// Animația apare imediat la apăsare, fără să aștepte serverul.
function animaBifaChecklist(id) {
    const btn = document.querySelector(`.ck-row[data-bifa="${id}"]`);
    const item = (checklistActivities || []).find(x => String(x.supabase_id) === String(id));
    if (!btn || !item) return;
    const box = btn.querySelector('.ck-box');
    btn.classList.remove('ck-anim-bifa', 'ck-anim-jumatate', 'ck-anim-debifa');
    void btn.offsetWidth; // repornește animația
    if (item.isCompletedByCurrentUser) {
        btn.classList.remove('ck-row--done', 'ck-row--half');
        btn.classList.add('ck-anim-debifa');
        if (box) box.innerHTML = '';
    } else if (item.required2 && !item.isInProgressByCurrentUser) {
        btn.classList.add('ck-row--half', 'ck-anim-jumatate');
        if (box) box.innerHTML = '<span class="ck-half">1/2</span>';
    } else {
        btn.classList.remove('ck-row--half');
        btn.classList.add('ck-row--done', 'ck-anim-bifa');
        if (box) box.innerHTML = CHECKLIST_BIFA_SVG;
    }
    btn.setAttribute('aria-busy', 'true');
}

async function comutaBifaChecklist(id) {
    if (checklistBifareInCurs || isOwner) return;
    const email = emailulMeu();
    if (!email) return;
    checklistBifareInCurs = true;
    const eu = x => x.toLowerCase() === email;
    const citeste = async () => {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${id}&select=*`, {
            method: 'GET', headers: { 'Content-Type': 'application/json' }
        });
        if (!res.ok) throw new Error(await res.text());
        return (await res.json())[0] || null;
    };
    const inceput = Date.now();
    animaBifaChecklist(id);
    try {
        let row = await citeste();
        if (!row) return;

        // Ce vrea elevul, stabilit o singură dată: bifat, „1 din 2” sau debifat.
        const terminat0 = listaDinText(row[CHECKLIST_FINISHED_COLUMN]);
        const inLucru0 = listaDinText(row[CHECKLIST_IN_PROGRESS_COLUMN]);
        const necesita2 = row[CHECKLIST_REQUIRED_2_COLUMN] === true;
        let tinta = 'gata';
        if (terminat0.some(eu)) tinta = 'nimic';
        else if (necesita2 && !inLucru0.some(eu)) tinta = 'inLucru';

        // Dacă alt elev a bifat aceeași sarcină în aceeași clipă, serverul refuză
        // (lista s-a schimbat între timp); recitim lista și încercăm din nou.
        for (let incercare = 1; ; incercare++) {
            const nouTerminat = listaDinText(row[CHECKLIST_FINISHED_COLUMN]).filter(x => !eu(x));
            const nouInLucru = listaDinText(row[CHECKLIST_IN_PROGRESS_COLUMN]).filter(x => !eu(x));
            if (tinta === 'gata') nouTerminat.push(email);
            if (tinta === 'inLucru') nouInLucru.push(email);

            const payload = {};
            payload[CHECKLIST_FINISHED_COLUMN] = nouTerminat.join(', ');
            payload[CHECKLIST_IN_PROGRESS_COLUMN] = nouInLucru.join(', ');
            const up = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${id}`, {
                method: 'PATCH',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            if (up.ok) break;
            const text = await up.text();
            if (incercare >= 3) throw new Error(text);
            await new Promise(r => setTimeout(r, 300 * incercare));
            row = await citeste();
            if (!row) return;
        }

        await loadChecklistFromSupabase();
        renderCurrentActivities();
        renderMyActivities();
        hkRenderTot();
        // lăsăm animația să se termine înainte să redesenăm lista
        const ramas = 700 - (Date.now() - inceput);
        if (ramas > 0) await new Promise(r => setTimeout(r, ramas));
        renderChecklist();
        const toateGata = (checklistActivities || []).length > 0 && checklistActivities.every(x => x.isCompletedByCurrentUser);
        if (tinta === 'gata' && toateGata) document.querySelector('.ck-hero')?.classList.add('ck-hero--sarbatoare');
    } catch (err) {
        renderChecklist();
        console.error('Checklist toggle failed', err);
        alert('Nu am putut salva bifa. Încearcă din nou.');
    } finally {
        checklistBifareInCurs = false;
    }
}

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
    return `<a class="fac-tel" href="tel:${escapeHtml(cifre)}">${iconita('telefon')}${escapeHtml(t)}</a>`;
}

// Secțiunea aleasă în tab-ul Participanți: „viitoare” sau „trecute”.
let facSectiune = 'viitoare';
let facDeschise = null; // id-urile activităților deschise (null = încă nealese)

function aplicaSectiuneaFac() {
    const bara = document.getElementById('fac-sectiuni');
    const acts = document.getElementById('fac-activitati');
    if (bara) {
        bara.hidden = false;
        bara.querySelectorAll('[data-fac-sectiune]').forEach(b => {
            const activ = b.dataset.facSectiune === facSectiune;
            b.classList.toggle('activ', activ);
            b.setAttribute('aria-selected', activ ? 'true' : 'false');
        });
    }
    if (acts) acts.hidden = false;
}

function renderActivitatileMele() {
    const host = document.getElementById('fac-activitati');
    if (!host) return;
    if (participantiiMeiIndisponibil) {
        host.innerHTML = '<div class="empty-state"><p>Lista activităților tale va apărea după ce fondatorii activează funcția în Supabase.</p></div>';
        aplicaSectiuneaFac();
        return;
    }
    const grupe = new Map();
    participantiiMei.forEach(r => {
        if (!grupe.has(r.activitate_id)) {
            grupe.set(r.activitate_id, { id: r.activitate_id, nume: r.activitate, data: r.data, ora: r.ora, locatie: r.locatie, oameni: [] });
        }
        if (r.nume || r.email) grupe.get(r.activitate_id).oameni.push(r);
    });
    const toate = [...grupe.values()];
    const activitati = new Map(currentActivities.map(a => [String(a.supabase_id), a]));
    const incheiate = new Set(toate.filter(a => feedbackActivitateTrecuta(
        activitati.get(String(a.id)) || { date: a.data, timeInterval: a.ora }
    )));
    const viitoare = toate.filter(a => !incheiate.has(a)).sort((a, b) => String(a.data || '').localeCompare(String(b.data || '')));
    const trecute = [...incheiate].sort((a, b) => String(b.data).localeCompare(String(a.data))).slice(0, 10);

    const nrV = document.getElementById('fac-nr-viitoare');
    const nrT = document.getElementById('fac-nr-trecute');
    if (nrV) nrV.textContent = viitoare.length ? viitoare.length : '';
    if (nrT) nrT.textContent = trecute.length ? trecute.length : '';

    // implicit e deschisă doar cea mai apropiată activitate
    if (facDeschise === null && toate.length) facDeschise = new Set(viitoare.length ? [String(viitoare[0].id)] : []);
    const eDeschisa = id => !!facDeschise && facDeschise.has(String(id));

    const card = (a, trecuta) => {
        const deschis = eDeschisa(a.id);
        return `
        <div class="fac-act${trecuta ? ' fac-act--trecuta' : ''}${deschis ? ' deschis' : ''}">
            <button type="button" class="fac-act-head" data-fac-deschide="${escapeHtml(String(a.id))}" aria-expanded="${deschis}">
                <span class="fac-act-text">
                    <span class="fac-act-nume">${escapeHtml(a.nume || 'Activitate')}</span>
                    <span class="fac-act-meta">${iconita('data')}${a.data ? escapeHtml(formatDate(a.data)) : 'fără dată'}${a.ora ? ` · ${iconita('ora')}${escapeHtml(a.ora)}` : ''}${a.locatie ? ` · ${iconita('loc')}${escapeHtml(a.locatie)}` : ''}</span>
                </span>
                <span class="fac-act-nr" title="participanți">${iconita('grup')}${a.oameni.length}</span>
                <svg class="fac-act-sageata" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>
            </button>
            ${deschis ? `
                ${a.oameni.length ? `
                    <div class="fac-act-unelte">
                        <button type="button" class="fac-unealta" data-fac-copiaza="${escapeHtml(String(a.id))}">Copiază telefoanele</button>
                        <button type="button" class="fac-unealta" data-fac-tabel="${escapeHtml(String(a.id))}">Descarcă tabelul (Excel)</button>
                    </div>
                    <ul class="fac-pers">${a.oameni.map(o => `
                        <li>${o.email ? `<button type="button" class="fac-pers-nume fac-pers-link" data-fac-elev="${escapeHtml(String(o.email).toLowerCase())}">${escapeHtml(o.nume || o.email)}</button>` : `<span class="fac-pers-nume">${escapeHtml(o.nume || '')}</span>`}${linkTelefon(o.telefon)}</li>`).join('')}</ul>`
                : '<div class="fac-gol">Nu s-a înscris nimeni încă.</div>'}` : ''}
        </div>`;
    };

    activitatileMeleGrupe = grupe;
    const gol = facSectiune === 'trecute'
        ? '<div class="empty-state"><p>Nu ai activități trecute încă.</p></div>'
        : '<div class="empty-state"><p>Nu ai activități viitoare.</p></div>';
    const lista = facSectiune === 'trecute' ? trecute : viitoare;
    host.innerHTML = lista.length
        ? `<p class="fac-sectiune-text">Folosește numerele de telefon doar pentru organizare.</p>${lista.map(a => card(a, facSectiune === 'trecute')).join('')}`
        : gol;
    aplicaSectiuneaFac();
}

let activitatileMeleGrupe = new Map();

function telefoaneleActivitatii(a) {
    const vazute = new Set();
    return a.oameni
        .map(o => String(o.telefon || '').trim())
        .filter(t => t && !vazute.has(t) && vazute.add(t));
}

async function copiazaTelefoanele(btn, a) {
    const telefoane = telefoaneleActivitatii(a);
    const initial = btn.dataset.text || btn.textContent;
    btn.dataset.text = initial;
    if (!telefoane.length) {
        btn.textContent = 'Nimeni nu are telefon salvat';
        setTimeout(() => { btn.textContent = initial; }, 2500);
        return;
    }
    const text = telefoane.join('\n');
    try {
        await navigator.clipboard.writeText(text);
        btn.textContent = `Copiat (${telefoane.length})`;
        setTimeout(() => { btn.textContent = initial; }, 2500);
    } catch (err) {
        prompt('Copiază telefoanele:', telefoane.join(', '));
    }
}

function telefonPentruExcel(tel) {
    const t = String(tel || '').trim();
    const cifre = t.replace(/\D/g, '');
    if (/^0\d{9}$/.test(cifre)) return `${cifre.slice(0, 4)} ${cifre.slice(4, 7)} ${cifre.slice(7)}`;
    return t.replace(/^\+/, '00');
}

function descarcaTabelulActivitatii(a) {
    if (typeof stDescarcaCsv !== 'function') return;
    const nume = String(a.nume || 'activitate').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 40) || 'activitate';
    const oameni = [...a.oameni].sort((x, y) => String(x.nume || x.email || '').localeCompare(String(y.nume || y.email || ''), 'ro'));
    stDescarcaCsv(`participanti-${nume}${a.data ? '-' + a.data : ''}`, [
        { titlu: 'Nr.', val: r => oameni.indexOf(r) + 1 },
        { titlu: 'Nume', val: r => r.nume || '' },
        { titlu: 'Telefon', val: r => telefonPentruExcel(r.telefon) },
        { titlu: 'Email', val: r => r.email || '' },
        { titlu: 'Activitate', val: () => a.nume || '' },
        { titlu: 'Data', val: () => a.data ? formatDate(a.data) : '' },
        { titlu: 'Ora', val: () => a.ora || '' },
        { titlu: 'Locație', val: () => a.locatie || '' }
    ], oameni);
}

async function initSituatie() {
    document.getElementById('fac-sectiuni')?.addEventListener('click', (e) => {
        const b = e.target.closest('[data-fac-sectiune]');
        if (!b) return;
        facSectiune = b.dataset.facSectiune;
        renderActivitatileMele();
    });
    document.getElementById('fac-activitati')?.addEventListener('click', (e) => {
        const cap = e.target.closest('[data-fac-deschide]');
        if (cap) {
            const id = cap.dataset.facDeschide;
            if (!facDeschise) facDeschise = new Set();
            facDeschise.has(id) ? facDeschise.delete(id) : facDeschise.add(id);
            renderActivitatileMele();
            return;
        }
        const copiaza = e.target.closest('[data-fac-copiaza]');
        const tabel = e.target.closest('[data-fac-tabel]');
        const id = (copiaza || tabel)?.dataset.facCopiaza || (copiaza || tabel)?.dataset.facTabel;
        if (!id) return;
        const a = [...activitatileMeleGrupe.values()].find(x => String(x.id) === id);
        if (!a) return;
        if (copiaza) copiazaTelefoanele(copiaza, a);
        else descarcaTabelulActivitatii(a);
    });
    document.getElementById('checklist-list')?.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-bifa]');
        if (btn) comutaBifaChecklist(btn.dataset.bifa);
    });

    // Fondatorii văd checklistul elevilor în Statistici și în profilul fiecăruia, nu aici.
    const poateVedea = esteFacilitator();
    document.querySelectorAll('.facilitator-only').forEach(el => {
        el.style.display = poateVedea ? '' : 'none';
    });
    if (poateVedea) {
        await incarcaParticipantiiMei();
        renderMyActivitys();
        renderActivitatileMele();
    }
}
