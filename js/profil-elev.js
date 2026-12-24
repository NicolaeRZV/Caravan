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
    return { gata, total, complet: total > 0 && gata === total, pct: total ? Math.round(gata / total * 100) : 0, sarcini };
}

function profilCotizatie(email) {
    if (typeof cotSituatie !== 'function' || typeof cotizatiiToate === 'undefined') return null;
    const e = String(email || '').trim().toLowerCase();
    const plati = (cotizatiiToate || []).filter(p => String(p.email || '').toLowerCase() === e);
    return cotSituatie(plati);
}

// O propoziție despre unde se află elevul pe drumul spre certificat.
function profilUndeEste(act, vol, ck, email) {
    if (!ck.total) return { text: 'Checklist indisponibil.' };
    if (hkFinalizatElev(email)) {
        if (!ck.complet) return { text: 'Checklist incomplet.' };
        const lipsa = HK_ORE_CERTIFICAT - act - vol;
        return lipsa > 0 ? { text: `Mai are nevoie de ${textOre(lipsa)} pentru certificat.` }
            : { ton: 'ok', text: 'Condiții de certificare îndeplinite.' };
    }
    const h = getHackathonEligibility(act, vol, ck.complet);
    if (h.ok) return { ton: 'ok', text: 'Poate participa la hackathon.' };
    const lipsuri = [];
    if (h.missingTotal) lipsuri.push(textOre(h.missingTotal) + ' aprobate în total');
    if (h.missingVol) lipsuri.push(textOre(h.missingVol) + ' de voluntariat');
    if (!ck.complet) lipsuri.push('checklist complet');
    return { text: 'Pentru hackathon mai are nevoie de ' + lipsuri.join(' · ') + '.' };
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
    const ck = profilChecklistElev(e);
    const facilitator = persoanaAreDepartament(v.Privilegii);
    const unde = facilitator ? { text: '' } : profilUndeEste(act, vol, ck, e);
    const nume = String(v.NumeComplet || '').trim().toLowerCase();
    const facilitate = facilitator
        ? bilantFacilitare(currentActivities.filter(a => activitateFacilitataDe(a, e, nume)))
        : null;

    const contact = [
        v.Telefon ? `<a href="tel:${escapeHtml(String(v.Telefon).replace(/\s+/g, ''))}">${escapeHtml(v.Telefon)}</a>` : '',
        `<a href="mailto:${escapeHtml(v.Email)}">${escapeHtml(v.Email)}</a>`
    ].filter(Boolean).join(' · ');
    const detalii = [String(v.Privilegii || '').trim().toLowerCase() !== 'owner' && v.Disponibilitate ? `Disponibil ${String(v.Disponibilitate).toLowerCase()}` : ''].filter(Boolean).join(' · ');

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

    const deFacut = ck.sarcini.filter(x => !x.gata);
    const facute = ck.sarcini.filter(x => x.gata);
    const sarcina = x => `<li class="pe-sarcina${x.gata ? ' pe-sarcina--gata' : x.jumatate ? ' pe-sarcina--jum' : ''}">
            <span class="pe-sarcina-semn">${x.gata ? '✓' : x.jumatate ? '½' : ''}</span>
            <span>${escapeHtml(x.nume)}</span>
        </li>`;
    const ckHtml = !ck.total
        ? '<p class="pe-gol">Checklist indisponibil.</p>'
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

        ${facilitator ? `<section class="pe-sectiune">
            <h3>Ore facilitate</h3>
            <strong>${textOre(facilitate.total)}</strong>
            <span class="pe-mic"> · ${facilitate.incheiate.length === 1 ? 'o activitate încheiată' : facilitate.incheiate.length + ' activități încheiate'}</span>
        </section>` : `<section class="pe-sectiune">
            <h3>Ore</h3>
            <div class="pe-ore">
                <div><span>Activități</span><strong>${formatHours(act)}</strong><small>aprobate</small></div>
                <div><span>Voluntariat</span><strong>${formatHours(vol)}</strong><small>aprobate</small></div>
                <div><span>În așteptare</span><strong>${formatHours(asteptare)}</strong><small>de aprobat</small></div>
            </div>
            <div class="pe-drum" aria-label="${formatHours(total)} din 120 de ore aprobate">
                <span class="pe-drum-plin" style="width:${Math.min(100, total / 120 * 100)}%"></span>
                <span class="pe-drum-semn" style="left:75%" title="${hkConditiiInscriere()}"></span>
            </div>
            <div class="pe-drum-text"><span>${formatHours(total)} din 120 de ore aprobate</span><span>Hackathon · ${hkConditiiInscriere()}</span></div>
        </section>

        <section class="pe-sectiune">
            <h3>Cotizație</h3>
            ${cotHtml}
        </section>`}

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

function profilChecklistStatsHtml() {
    const elevi = profilElevi();
    const total = elevi.length * checklistActivities.length;
    if (!ownerVolunteersReady || ownerVolunteersFailed || !total) {
        return stCard('—', 'Media checklistului');
    }
    const bifate = elevi.reduce((sum, elev) => sum + profilChecklistElev(elev.Email).gata, 0);
    return stCard(stNr(100 * bifate / total) + '%', 'Media checklistului');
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
