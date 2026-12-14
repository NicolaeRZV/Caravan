// =====================================================================
//  Profilul unui elev, văzut de fondatori: ore, cotizație, checklist.
//  Și secțiunea „Checklist” din Statistici (cine cât a completat).
//  Checklistul îl văd și îl bifează doar elevii; fondatorii îl verifică aici.
// =====================================================================

function profilEsteElev(v) {
    const r = String((v && v.Privilegii) || '').trim().toLowerCase();
    return r !== 'owner' && r !== 'facilitator';
}

function profilElevi() {
    return (allVolunteers || []).filter(v => profilEsteElev(v) && String(v.Email || '').trim());
}

// Cât a bifat un elev din checklist: { gata, total, pct, sarcini: [{ nume, gata, jumatate }] }.
function profilChecklistElev(email) {
    const e = String(email || '').trim().toLowerCase();
    const items = checklistActivities || [];
    const sarcini = items.map(it => {
        const gata = (it.finishedList || []).some(x => x.toLowerCase() === e);
        const jumatate = !gata && it.required2 && (it.inProgressList || []).some(x => x.toLowerCase() === e);
        return { nume: it.name || '', gata, jumatate };
    });
    const gata = sarcini.filter(s => s.gata).length;
    const total = sarcini.length;
    return { gata, total, pct: total ? Math.round(gata / total * 100) : 0, sarcini };
}

function profilCotizatie(email) {
    if (typeof cotSituatie !== 'function' || typeof cotizatiiToate === 'undefined') return null;
    const e = String(email || '').trim().toLowerCase();
    const plati = (cotizatiiToate || []).filter(p => String(p.email || '').toLowerCase() === e);
    return cotSituatie(plati);
}

function profilBara(pct, cls = '') {
    return `<span class="pe-bara ${cls}"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></span>`;
}

// O propoziție despre unde se află elevul pe drumul spre certificat.
function profilUndeEste(act, vol) {
    const total = act + vol;
    if (total >= 120 && vol >= 20) return { ton: 'ok', text: 'A strâns orele pentru certificat.' };
    const h = typeof getHackathonEligibility === 'function' ? getHackathonEligibility(act, vol) : null;
    if (h && h.ok) return { ton: 'ok', text: 'Poate intra la hackathon.' };
    if (h) {
        const parti = [];
        if (h.missingTotal) parti.push(`${formatHours(h.missingTotal)} ore până la 90`);
        if (h.missingVol) parti.push(`${formatHours(h.missingVol)} ore de voluntariat până la 20`);
        return { ton: '', text: `Pentru hackathon îi mai trebuie ${parti.join(' și ')}.` };
    }
    return { ton: '', text: '' };
}

function profilUltimaPlata(email) {
    if (typeof cotizatiiToate === 'undefined') return null;
    const e = String(email || '').trim().toLowerCase();
    return (cotizatiiToate || [])
        .filter(p => String(p.email || '').toLowerCase() === e && p.status === 'Confirmata')
        .sort((a, b) => String(b.data_platii || '').localeCompare(String(a.data_platii || '')))[0] || null;
}

const PROFIL_STATUS_ORE = { Approved: ['Aprobat', 'ok'], Pending: ['În așteptare', 'asteapta'], Declined: ['Respins', 'nu'] };

async function profilIncarcaCereri(email) {
    const host = document.getElementById('pe-cereri');
    if (!host) return;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/Participari?select=*&VolunteerEmail=eq.${encodeURIComponent(email)}&order=id.desc&limit=8`);
        if (!res.ok) throw new Error(await res.text());
        const rows = await res.json();
        if (!document.getElementById('pe-cereri')) return;
        host.innerHTML = rows.length
            ? `<ul class="pe-cereri">${rows.map(r => {
                const [st, cls] = PROFIL_STATUS_ORE[r.Status] || [r.Status || '—', ''];
                const zi = r.DataActivitate || (r.created_at ? String(r.created_at).slice(0, 10) : '');
                return `<li>
                    <span class="pe-cerere-nume">${escapeHtml(r.ActivityName || 'Activitate')}${zi ? `<small>${escapeHtml(formatDate(zi))}</small>` : ''}</span>
                    <span class="pe-cerere-ore">${formatHours(Number(r.Hours || 0))} h</span>
                    <span class="pe-stare pe-stare--${cls}">${escapeHtml(st)}</span>
                </li>`;
            }).join('')}</ul>`
            : '<p class="pe-gol">Nicio cerere de ore încă.</p>';
    } catch (err) {
        console.error('Profil elev: cererile de ore nu s-au încărcat', err);
        host.innerHTML = '<p class="pe-gol">Cererile de ore nu s-au putut încărca.</p>';
    }
}

function deschideProfilElev(email) {
    if (!isOwner) return;
    const e = String(email || '').trim().toLowerCase();
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === e);
    const host = document.getElementById('profil-elev-continut');
    const modal = document.getElementById('profil-elev-modal');
    if (!v || !host || !modal) return;

    const act = Number(v.OreVoluntariat || 0);
    const vol = Number(v.OreAprobateV2 || 0);
    const total = act + vol;
    const asteptare = Number(v.OreNeaprobate || 0) + Number(v.OreNeaprobateV2 || 0);
    const unde = profilUndeEste(act, vol);

    const contact = [
        v.Telefon ? `<a href="tel:${escapeHtml(String(v.Telefon).replace(/\s+/g, ''))}">${escapeHtml(v.Telefon)}</a>` : '',
        `<a href="mailto:${escapeHtml(v.Email)}">${escapeHtml(v.Email)}</a>`
    ].filter(Boolean).join(' · ');
    const detalii = [v.Disponibilitate ? `Disponibil ${String(v.Disponibilitate).toLowerCase()}` : ''].filter(Boolean).join(' · ');

    const s = profilCotizatie(e);
    const ultima = profilUltimaPlata(e);
    const cotHtml = !s
        ? '<p class="pe-gol">Cotizațiile nu sunt disponibile.</p>'
        : `<div class="pe-linie">
                <span class="pe-stare pe-stare--${s.tip === 'lazi' ? 'ok' : s.tip === 'restant' ? 'nu' : 'asteapta'}">${s.tip === 'lazi' ? 'La zi' : s.tip === 'restant' ? 'Restanță' : 'Fără plăți'}</span>
                <span>${escapeHtml(cotSituatieText(s))}</span>
           </div>
           ${ultima ? `<p class="pe-mic">Ultima plată: ${escapeHtml(String(ultima.suma || ''))} lei pe ${escapeHtml(formatDate(ultima.data_platii))}${ultima.perioada_start && typeof cotEticheta === 'function' ? `, pentru ${escapeHtml(cotEticheta(ultima.perioada_start, Number(ultima.perioada_luni || 3)))}` : ''}.</p>` : ''}
           ${s.inVerificare ? '<p class="pe-mic">Are o plată trimisă care așteaptă verificarea.</p>' : ''}`;

    const ck = profilChecklistElev(e);
    const deFacut = ck.sarcini.filter(x => !x.gata);
    const facute = ck.sarcini.filter(x => x.gata);
    const sarcina = x => `<li class="pe-sarcina${x.gata ? ' pe-sarcina--gata' : x.jumatate ? ' pe-sarcina--jum' : ''}">
            <span class="pe-sarcina-semn">${x.gata ? '✓' : x.jumatate ? '½' : ''}</span>
            <span>${escapeHtml(x.nume)}</span>
        </li>`;
    const ckHtml = !ck.total
        ? '<p class="pe-gol">Checklistul e gol.</p>'
        : `${deFacut.length ? `<p class="pe-sub">Mai are de bifat (${deFacut.length})</p><ul class="pe-sarcini">${deFacut.map(sarcina).join('')}</ul>` : '<p class="pe-mic">A bifat tot checklistul.</p>'}
           ${facute.length ? `<details class="pe-detalii"><summary>Bifate (${facute.length})</summary><ul class="pe-sarcini">${facute.map(sarcina).join('')}</ul></details>` : ''}`;

    host.innerHTML = `
        <header class="pe-cap">
            <div class="pe-avatar" aria-hidden="true">${escapeHtml(getInitials(v.NumeComplet || v.Email))}</div>
            <div class="pe-cap-text">
                <h2 class="pe-nume">${escapeHtml(v.NumeComplet || v.Email)}</h2>
                <div class="pe-mic">${contact}</div>
                ${detalii ? `<div class="pe-mic">${detalii}</div>` : ''}
            </div>
        </header>
        ${unde.text ? `<p class="pe-unde${unde.ton ? ' pe-unde--ok' : ''}">${escapeHtml(unde.text)}</p>` : ''}

        <section class="pe-sectiune">
            <h3>Ore</h3>
            <div class="pe-ore">
                <div><span>Activități</span><strong>${formatHours(act)}</strong><small>din 100</small></div>
                <div><span>Voluntariat</span><strong>${formatHours(vol)}</strong><small>din 20</small></div>
                <div><span>În așteptare</span><strong>${formatHours(asteptare)}</strong><small>de aprobat</small></div>
            </div>
            <div class="pe-drum" aria-label="${formatHours(total)} din 120 de ore">
                <span class="pe-drum-plin" style="width:${Math.min(100, total / 120 * 100)}%"></span>
                <span class="pe-drum-semn" style="left:75%" title="Hackathon: 90 de ore"></span>
            </div>
            <div class="pe-drum-text"><span>${formatHours(total)} din 120 de ore</span><span>hackathon la 90</span></div>
        </section>

        <section class="pe-sectiune">
            <h3>Cotizație</h3>
            ${cotHtml}
        </section>

        ${profilEsteElev(v) ? `<section class="pe-sectiune">
            <h3>Checklist <span class="pe-h-nr">${ck.gata} din ${ck.total}</span></h3>
            ${ckHtml}
        </section>` : ''}

        <section class="pe-sectiune">
            <h3>Ultimele cereri de ore</h3>
            <div id="pe-cereri"><p class="pe-gol">Se încarcă…</p></div>
        </section>

        <section class="pe-sectiune pe-admin">
            <h3>Administrare</h3>
            <div class="pe-linie">
                <span class="pe-mic">Rang</span>
                <select class="volunteer-rank-select" data-email="${escapeHtml(e)}" onchange="Promise.resolve(changeVolunteerRank(${v.id}, this.value)).then(() => deschideProfilElev(this.dataset.email))">
                    ${typeof buildRankOptionsHtml === 'function' ? buildRankOptionsHtml(v.Privilegii || '') : ''}
                </select>
            </div>
            ${typeof persoanaAreDepartament === 'function' && persoanaAreDepartament(v.Privilegii) && typeof volunteerDeptBoxHtml === 'function' ? volunteerDeptBoxHtml(v) : ''}
            ${String(v.Privilegii || '').trim().toLowerCase() !== 'owner' ? `<button type="button" class="vol-reseteaza" data-email="${escapeHtml(e)}" data-nume="${escapeHtml(v.NumeComplet || '')}" onclick="reseteazaParolaElev(this.dataset.email, this.dataset.nume)">Resetează parola</button>` : ''}
        </section>`;
    modal.classList.add('active');
    profilIncarcaCereri(e);
}

// Fișa scurtă pentru facilitator: doar ce ține de activitățile lui.
function deschideFisaFacilitator(email) {
    if (typeof participantiiMei === 'undefined') return;
    const e = String(email || '').trim().toLowerCase();
    const randuri = participantiiMei.filter(r => String(r.email || '').toLowerCase() === e);
    const host = document.getElementById('profil-elev-continut');
    const modal = document.getElementById('profil-elev-modal');
    if (!randuri.length || !host || !modal) return;
    const p = randuri[0];
    const azi = ziuaDeAzi();
    const acts = randuri.slice().sort((a, b) => String(b.data || '').localeCompare(String(a.data || '')));
    const trecute = acts.filter(a => a.data && a.data < azi).length;
    const tel = String(p.telefon || '').trim();

    host.innerHTML = `
        <header class="pe-cap">
            <div class="pe-avatar" aria-hidden="true">${escapeHtml(getInitials(p.nume || e))}</div>
            <div class="pe-cap-text">
                <h2 class="pe-nume">${escapeHtml(p.nume || e)}</h2>
                <div class="pe-mic">${tel ? `<a href="tel:${escapeHtml(tel.replace(/[^0-9+]/g, ''))}">${escapeHtml(tel)}</a>` : 'fără telefon'}</div>
            </div>
        </header>
        <p class="pe-unde">${acts.length === 1 ? 'E prima activitate cu tine.' : `Înscris la ${acts.length} activități de-ale tale (${trecute} ${trecute === 1 ? 'trecută' : 'trecute'}).`}</p>
        <ul class="pe-cereri">${acts.map(a => `
            <li>
                <span class="pe-cerere-nume">${escapeHtml(a.activitate || 'Activitate')}${a.data ? `<small>${escapeHtml(formatDate(a.data))}</small>` : ''}</span>
                <span></span>
                <span class="pe-stare${a.data && a.data < azi ? '' : ' pe-stare--asteapta'}">${a.data && a.data < azi ? 'trecută' : 'urmează'}</span>
            </li>`).join('')}</ul>`;
    modal.classList.add('active');
}

function inchideProfilElev() {
    document.getElementById('profil-elev-modal')?.classList.remove('active');
}

// Secțiunea „Checklist” din Statistici.
function profilChecklistStatsHtml() {
    const elevi = profilElevi();
    const items = checklistActivities || [];
    const formular = `
        <form id="checklist-form" class="pe-form">
            <label for="checklist-name">Adaugă o sarcină în checklist</label>
            <div class="volunteer-rank-add-row">
                <input type="text" id="checklist-name" placeholder="ex.: Știu să acord primul ajutor" required>
                <button type="submit" class="volunteer-rank-add-btn">Adaugă</button>
            </div>
        </form>`;

    if (!ownerVolunteersReady) {
        return `<div class="history-box st-section"><div class="box-header"><h3>Checklist</h3></div><div class="vol-history-empty">Se încarcă…</div>${formular}</div>`;
    }

    const randuri = elevi.map(v => ({ v, ck: profilChecklistElev(v.Email) }))
        .sort((a, b) => b.ck.pct - a.ck.pct || String(a.v.NumeComplet || '').localeCompare(String(b.v.NumeComplet || ''), 'ro'));
    const n = randuri.length;
    const media = n ? Math.round(randuri.reduce((s, r) => s + r.ck.pct, 0) / n) : 0;
    const complet = randuri.filter(r => r.ck.total && r.ck.gata === r.ck.total).length;
    const peste = randuri.filter(r => r.ck.pct >= 50).length;
    const zero = randuri.filter(r => r.ck.gata === 0).length;

    const sarcini = items.map(it => ({ nume: it.name || '', nr: it.finishedCount || 0 }));

    return `
        <div class="history-box st-section">
            <div class="box-header"><h3>Checklist</h3></div>
            <p class="form-hint">Checklistul îl bifează doar elevii. Apasă pe un elev ca să-i vezi profilul (ore, cotizație, checklist).</p>
            <div class="pe-cifre">
                <div><strong>${media}%</strong><span>media elevilor</span></div>
                <div><strong>${complet}</strong><span>au completat tot</span></div>
                <div><strong>${peste}</strong><span>peste jumătate</span></div>
                <div><strong>${zero}</strong><span>n-au bifat nimic</span></div>
            </div>
            ${n ? `<ul class="pe-elevi">${randuri.map(r => `
                <li><button type="button" class="pe-elev" data-profil-elev="${escapeHtml(String(r.v.Email || '').toLowerCase())}">
                    <span class="pe-elev-nume">${escapeHtml(r.v.NumeComplet || r.v.Email)}</span>
                    ${profilBara(r.ck.pct)}
                    <span class="pe-elev-pct">${r.ck.pct}%</span>
                </button></li>`).join('')}</ul>` : '<div class="vol-history-empty">Nu există elevi încă.</div>'}
            <details class="pe-detalii">
                <summary>Pe sarcini: câți elevi au terminat fiecare</summary>
                ${stListaOrizontala(sarcini, 'nume', 'nr')}
            </details>
            ${formular}
        </div>`;
}

document.addEventListener('click', (e) => {
    const fisa = e.target.closest('[data-fac-elev]');
    if (fisa) {
        e.preventDefault();
        deschideFisaFacilitator(fisa.dataset.facElev);
        return;
    }
    const deschide = e.target.closest('[data-profil-elev]');
    if (deschide) {
        e.preventDefault();
        deschideProfilElev(deschide.dataset.profilElev);
        return;
    }
    if (e.target.closest('[data-profil-elev-inchide]') || e.target.id === 'profil-elev-modal') {
        inchideProfilElev();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') inchideProfilElev();
});

document.addEventListener('submit', (e) => {
    if (e.target && e.target.id === 'checklist-form') {
        e.preventDefault();
        addChecklistActivity();
    }
});
