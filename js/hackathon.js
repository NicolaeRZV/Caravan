// =====================================================================
//  Hackathon și certificat (Etapa 3). Tabele: hackathoane, hackathon_inscrieri,
//  certificate (supabase/hackathon.sql).
//   • Elevul vede sesiunile, se înscrie de la 90 de ore (din care 20 de voluntariat), își vede orele
//     de hackathon și certificatul (când e emis).
//   • Fondatorii creează sesiuni, deschid/închid înscrierile, trec orele
//     de hackathon (se adaugă la activități) și emit certificatele.
//  Se încarcă după fișierele aplicației principale (js/comun.js … js/pornire.js) și folosește: supaFetch, readSession, isOwner,
//  allVolunteers, loadAllVolunteersForOwner, escapeHtml, formatHours,
//  formatShortDate, getNextHackathonSession, renderJourney, showLoading, hideLoading.
// =====================================================================

const HK_TABLE_SESIUNI = 'hackathoane';
const HK_TABLE_INSCRIERI = 'hackathon_inscrieri';
const HK_TABLE_CERTIFICATE = 'certificate';
const HK_ORE_INSCRIERE = 90;
const HK_ORE_CERTIFICAT = 120;
const HK_ORE_IMPLICITE = 20;

let hkSesiuni = [];
let hkInscrierileMele = [];
let hkToateInscrierile = []; // doar fondatori
let hkCertificate = [];      // al meu (elev) sau toate (fondator)
let hkIndisponibil = false;  // tabelele nu există încă în Supabase

// Folosite și de bara de progres (js/parcurs.js → renderJourney).
let hackathonOreMele = 0;
let certificatulMeu = null;

function hkEmail() {
    return (readSession()?.user?.email || '').trim().toLowerCase();
}

function hkTabelLipsa(status, text) {
    return status === 404 || /PGRST205|42P01|does not exist|Could not find the table/i.test(text || '');
}

async function hkGet(path) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${path}`);
    if (!res.ok) {
        const text = await res.text();
        if (hkTabelLipsa(res.status, text)) hkIndisponibil = true;
        else console.error('Hackathon: încărcare eșuată', path, res.status, text);
        return [];
    }
    return res.json();
}

async function hkSend(method, path, body) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${path}`, {
        method,
        headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
        body: body ? JSON.stringify(body) : undefined
    });
    if (!res.ok) {
        const text = await res.text();
        let msg = '';
        try { msg = JSON.parse(text).message || ''; } catch { /* text simplu */ }
        throw new Error(msg || `Eroare ${res.status}`);
    }
    return res.json().catch(() => null);
}

// ---------- Ore ----------

function hkOreAprobateMele() {
    return Number(currentVolunteerHoursApproved || 0) + Number(currentVolunteerHoursApprovedV2 || 0);
}

function hkOreVoluntar(v) {
    return Number(v?.OreVoluntariat || 0) + Number(v?.OreAprobateV2 || 0);
}

function hkNumeVoluntar(email) {
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === String(email || '').toLowerCase());
    return v?.NumeComplet || email;
}

function hkPerioada(s) {
    return `${formatShortDate(s.data_start)} – ${formatShortDate(s.data_sfarsit)}`;
}

const HK_STATUS = {
    Inscris: { text: 'Înscris', cls: 'pending' },
    Finalizat: { text: 'Finalizat', cls: 'approved' },
    Retras: { text: 'Retras', cls: 'declined' }
};

function hkBadge(status) {
    const s = HK_STATUS[status] || { text: status, cls: 'pending' };
    return `<span class="vol-status vol-status--${s.cls}">${escapeHtml(s.text)}</span>`;
}

// ---------- Încărcare ----------

async function hkIncarca() {
    hkIndisponibil = false;
    const email = hkEmail();
    hkSesiuni = await hkGet(`${HK_TABLE_SESIUNI}?select=*&order=data_start.desc`);
    if (hkIndisponibil) return;
    hkInscrierileMele = await hkGet(`${HK_TABLE_INSCRIERI}?select=*&email=eq.${encodeURIComponent(email)}&order=creat_la.desc`);
    if (isOwner) {
        hkToateInscrierile = await hkGet(`${HK_TABLE_INSCRIERI}?select=*&order=creat_la.asc`);
        hkCertificate = await hkGet(`${HK_TABLE_CERTIFICATE}?select=*&order=data_emiterii.desc`);
    } else {
        hkCertificate = await hkGet(`${HK_TABLE_CERTIFICATE}?select=*&email=eq.${encodeURIComponent(email)}`);
    }

    hackathonOreMele = hkInscrierileMele
        .filter(i => i.status === 'Finalizat')
        .reduce((sum, i) => sum + Number(i.ore_aprobate || 0), 0);
    certificatulMeu = hkCertificate.find(c => String(c.email || '').toLowerCase() === email) || null;
}

// ---------- Acțiuni elev ----------

async function hkInscrie(sesiuneId) {
    showLoading('Te înscriem la hackathon...');
    try {
        const user = readSession()?.user;
        const nume = (user?.user_metadata?.name || user?.email || '').trim();
        const existenta = hkInscrierileMele.find(i => i.hackathon_id === sesiuneId);
        if (existenta) {
            await hkSend('PATCH', `${HK_TABLE_INSCRIERI}?id=eq.${existenta.id}`, { status: 'Inscris' });
        } else {
            await hkSend('POST', HK_TABLE_INSCRIERI, { hackathon_id: sesiuneId, email: hkEmail(), nume });
        }
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Nu te-am putut înscrie. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

async function hkRetrage(inscriereId) {
    if (!confirm('Sigur te retragi de la acest hackathon? Te poți înscrie din nou cât înscrierile sunt deschise.')) return;
    showLoading('Te retragem...');
    try {
        await hkSend('PATCH', `${HK_TABLE_INSCRIERI}?id=eq.${inscriereId}`, { status: 'Retras' });
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Nu s-a putut face retragerea.');
    } finally {
        hideLoading();
    }
}

// ---------- Acțiuni fondatori ----------

async function hkCreeazaSesiune(e) {
    e.preventDefault();
    const nume = document.getElementById('hk-nou-nume').value.trim();
    const sezon = document.getElementById('hk-nou-sezon').value;
    const dataStart = document.getElementById('hk-nou-start').value;
    const dataSfarsit = document.getElementById('hk-nou-sfarsit').value;
    const mesaj = document.getElementById('hk-nou-mesaj');
    mesaj.className = 'form-hint';
    if (!nume || !dataStart || !dataSfarsit) {
        mesaj.textContent = 'Completează numele și datele.';
        mesaj.classList.add('form-hint--error');
        return;
    }
    if (dataSfarsit < dataStart) {
        mesaj.textContent = 'Data de sfârșit trebuie să fie după data de început.';
        mesaj.classList.add('form-hint--error');
        return;
    }
    showLoading('Creăm sesiunea...');
    try {
        await hkSend('POST', HK_TABLE_SESIUNI, {
            nume, sezon, data_start: dataStart, data_sfarsit: dataSfarsit, inscrieri_deschise: false
        });
        e.target.reset();
        hkUmpleFormularSesiune();
        await hkReincarca();
        const m = document.getElementById('hk-nou-mesaj');
        if (m) { m.textContent = 'Sesiunea a fost creată. Deschide înscrierile când e momentul.'; m.className = 'form-hint form-hint--ok'; }
    } catch (err) {
        mesaj.textContent = err.message || 'Sesiunea nu a putut fi creată.';
        mesaj.classList.add('form-hint--error');
    } finally {
        hideLoading();
    }
}

async function hkComutaInscrieri(sesiuneId, deschide) {
    showLoading(deschide ? 'Deschidem înscrierile...' : 'Închidem înscrierile...');
    try {
        await hkSend('PATCH', `${HK_TABLE_SESIUNI}?id=eq.${sesiuneId}`, { inscrieri_deschise: deschide });
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Nu s-a putut salva.');
    } finally {
        hideLoading();
    }
}

async function hkFinalizeaza(inscriereId) {
    const input = document.getElementById(`hk-ore-${inscriereId}`);
    const ore = Number(input?.value || 0);
    if (!(ore >= 0 && ore <= 40)) {
        alert('Scrie un număr de ore între 0 și 40.');
        return;
    }
    showLoading('Salvăm orele de hackathon...');
    try {
        await hkSend('PATCH', `${HK_TABLE_INSCRIERI}?id=eq.${inscriereId}`, { status: 'Finalizat', ore_aprobate: ore });
        await loadAllVolunteersForOwner();
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Orele nu au putut fi salvate.');
    } finally {
        hideLoading();
    }
}

async function hkEmiteCertificat(email) {
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === email);
    if (!v) return;
    const nume = String(v.NumeComplet || '').trim();
    if (!nume || nume.includes('@')) {
        alert('Voluntarul nu are numele complet completat. Completează-l înainte de a emite certificatul.');
        return;
    }
    if (!confirm(`Emiți certificatul pentru ${nume} (${formatHours(hkOreVoluntar(v))} ore)?`)) return;
    showLoading('Emitem certificatul...');
    try {
        await hkSend('POST', HK_TABLE_CERTIFICATE, { email, nume, ore_total: hkOreVoluntar(v) });
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Certificatul nu a putut fi emis.');
    } finally {
        hideLoading();
    }
}

// ---------- Afișare: elev ----------

function hkRenderElev() {
    const host = document.getElementById('hk-elev');
    if (!host) return;

    if (hkIndisponibil) {
        host.innerHTML = `<div class="empty-state"><p>Hackathonul nu este activat încă în aplicație. ${isOwner ? 'Rulează <code>supabase/hackathon.sql</code> în Supabase (pasul 8 din ghid).' : 'Revino în curând.'}</p></div>`;
        return;
    }

    const ore = hkOreAprobateMele();
    const elig = getHackathonEligibility(currentVolunteerHoursApproved, currentVolunteerHoursApprovedV2);
    const terminat = hackathonOreMele >= 20;
    const poate = elig.ok && !terminat;
    const cePlipseste = [];
    if (elig.missingTotal > 0) cePlipseste.push(`${formatHours(elig.missingTotal)} ore în total`);
    if (elig.missingVol > 0) cePlipseste.push(`${formatHours(elig.missingVol)} ore de voluntariat`);
    const sesiune = getNextHackathonSession();
    const deschise = hkSesiuni.filter(s => s.inscrieri_deschise);
    const azi = new Date().toISOString().slice(0, 10);

    const statusCard = `
        <div class="hk-hero ${poate || terminat ? 'hk-hero--ok' : ''}">
            <div class="hk-hero-icon">${terminat ? '🏁' : poate ? '🚀' : '🔒'}</div>
            <div>
                <div class="hk-hero-title">${terminat
                    ? `Ai terminat hackathonul: ${formatHours(hackathonOreMele)} ore!`
                    : poate
                        ? 'Poți participa la hackathon!'
                        : `Te poți înscrie de la ${HK_ORE_INSCRIERE} de ore aprobate, din care ${JOURNEY_HACKATHON_MIN_VOLUNTEERING} de voluntariat`}</div>
                <div class="hk-hero-sub">
                    Ai <strong>${formatHours(ore)}</strong> ore aprobate, din care <strong>${formatHours(elig.vol)}</strong> de voluntariat${poate || terminat || !cePlipseste.length ? '' : ` · îți mai trebuie ${cePlipseste.join(' și ')}`}.
                    Hackathonul durează 20–30 de ore, în care facilitezi activități pentru alți copii; orele se adaugă la activități.
                    Sesiuni: la începutul primăverii și al toamnei · următoarea: <strong>${escapeHtml(sesiune.label)}</strong>.
                </div>
            </div>
        </div>`;

    const sesiuniHtml = deschise.length
        ? deschise.map(s => {
            const insc = hkInscrierileMele.find(i => i.hackathon_id === s.id);
            const activ = insc && insc.status !== 'Retras';
            let actiune;
            if (insc && insc.status === 'Finalizat') {
                actiune = hkBadge('Finalizat');
            } else if (activ) {
                actiune = `<span class="vol-status vol-status--approved">✓ Ești înscris</span>
                    <button type="button" class="hk-link-btn" data-hk="retrage" data-id="${insc.id}">Retrage-te</button>`;
            } else if (terminat) {
                actiune = '<span class="hk-session-meta">Ai terminat deja hackathonul</span>';
            } else if (poate) {
                actiune = `<button type="button" class="add-btn" data-hk="inscrie" data-id="${s.id}">Mă înscriu</button>`;
            } else {
                actiune = `<button type="button" class="add-btn" disabled title="De la ${HK_ORE_INSCRIERE} de ore, din care ${JOURNEY_HACKATHON_MIN_VOLUNTEERING} de voluntariat">Mă înscriu</button>`;
            }
            return `
                <div class="hk-session">
                    <div class="hk-session-main">
                        <div class="hk-session-name">${escapeHtml(s.nume)}</div>
                        <div class="hk-session-meta">📅 ${escapeHtml(hkPerioada(s))}${s.data_start <= azi && s.data_sfarsit >= azi ? ' · <strong>în desfășurare</strong>' : ''}</div>
                    </div>
                    <div class="hk-session-actions">${actiune}</div>
                </div>`;
        }).join('')
        : `<div class="vol-history-empty">Momentan nu sunt înscrieri deschise. Următoarea sesiune: ${escapeHtml(sesiune.label)}.</div>`;

    const mele = hkInscrierileMele.length
        ? hkInscrierileMele.map(i => {
            const s = hkSesiuni.find(x => x.id === i.hackathon_id);
            return `
                <div class="vol-history-item">
                    <div class="vol-history-main">
                        <div class="vol-history-place">${escapeHtml(s?.nume || 'Hackathon')}</div>
                        <div class="vol-history-meta">${s ? escapeHtml(hkPerioada(s)) : ''}${i.status === 'Finalizat' ? ` · ${formatHours(i.ore_aprobate)} ore` : ''}</div>
                    </div>
                    ${hkBadge(i.status)}
                </div>`;
        }).join('')
        : '<div class="vol-history-empty">Nu te-ai înscris încă la niciun hackathon.</div>';

    let certificat;
    if (certificatulMeu) {
        certificat = `
            <div class="hk-cert hk-cert--ok">
                <div class="hk-cert-icon">🎓</div>
                <div class="hk-cert-body">
                    <div class="hk-cert-title">Certificatul tău a fost emis!</div>
                    <div class="hk-cert-sub">Emis pe ${escapeHtml(formatShortDate(certificatulMeu.data_emiterii))}. Îl primești de la fondatoare.</div>
                </div>
            </div>`;
    } else if (ore >= HK_ORE_CERTIFICAT) {
        certificat = `
            <div class="hk-cert">
                <div class="hk-cert-icon">🎉</div>
                <div class="hk-cert-body">
                    <div class="hk-cert-title">Ai strâns ${HK_ORE_CERTIFICAT} de ore!</div>
                    <div class="hk-cert-sub">Fondatoarele verifică orele și îți pregătesc certificatul.</div>
                </div>
            </div>`;
    } else {
        certificat = `
            <div class="hk-cert">
                <div class="hk-cert-icon">🎓</div>
                <div class="hk-cert-body">
                    <div class="hk-cert-title">Certificatul se emite la ${HK_ORE_CERTIFICAT} de ore</div>
                    <div class="hk-cert-sub">Ai ${formatHours(ore)} ore aprobate · mai ai ${formatHours(HK_ORE_CERTIFICAT - ore)}.</div>
                </div>
            </div>`;
    }

    host.innerHTML = `
        ${statusCard}
        <div class="history-box">
            <div class="box-header">
                <h3>Înscrieri deschise</h3>
                <p class="box-subtitle">Te poți înscrie doar în perioadele anunțate de fondatori.</p>
            </div>
            <div class="history-content">${sesiuniHtml}</div>
        </div>
        <div class="history-box">
            <div class="box-header"><h3>Hackathoanele mele</h3></div>
            <div class="vol-history-list">${mele}</div>
        </div>
        <div class="history-box">
            <div class="box-header"><h3>Certificat</h3></div>
            ${certificat}
        </div>
    `;
}

// ---------- Afișare: fondatori ----------

function hkUmpleFormularSesiune() {
    const sezonEl = document.getElementById('hk-nou-sezon');
    const numeEl = document.getElementById('hk-nou-nume');
    if (!sezonEl || !numeEl) return;
    const s = getNextHackathonSession();
    const an = (s.label.match(/\d{4}/) || [new Date().getFullYear()])[0];
    sezonEl.value = s.season === 'primăvara' ? 'primavara' : 'toamna';
    numeEl.value = `Hackathon ${s.season === 'primăvara' ? 'primăvara' : 'toamna'} ${an}`;
}

function hkRenderFondatori() {
    const host = document.getElementById('hk-fondatori-lista');
    const certHost = document.getElementById('hk-fondatori-certificate');
    if (!host || !certHost || !isOwner) return;
    if (hkIndisponibil) {
        host.innerHTML = '';
        certHost.innerHTML = '';
        return;
    }

    host.innerHTML = hkSesiuni.length
        ? hkSesiuni.map(s => {
            const inscrisi = hkToateInscrierile.filter(i => i.hackathon_id === s.id && i.status !== 'Retras');
            const randuri = inscrisi.length
                ? inscrisi.map(i => {
                    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === String(i.email).toLowerCase());
                    const fin = i.status === 'Finalizat';
                    return `
                        <div class="hk-reg">
                            <div class="hk-reg-main">
                                <div class="vol-history-place">${escapeHtml(i.nume || hkNumeVoluntar(i.email))}</div>
                                <div class="vol-history-meta">${escapeHtml(i.email)}${v ? ` · ${formatHours(hkOreVoluntar(v))} ore aprobate în total` : ''}</div>
                            </div>
                            ${hkBadge(i.status)}
                            <div class="hk-reg-hours">
                                <input type="number" id="hk-ore-${i.id}" min="0" max="40" step="0.5" value="${fin ? Number(i.ore_aprobate) : HK_ORE_IMPLICITE}" aria-label="Ore de hackathon">
                                <button type="button" class="volunteer-rank-add-btn" data-hk="finalizeaza" data-id="${i.id}">${fin ? 'Modifică orele' : 'Finalizează'}</button>
                            </div>
                        </div>`;
                }).join('')
                : '<div class="vol-history-empty">Niciun elev înscris încă.</div>';
            return `
                <div class="hk-admin-session">
                    <div class="hk-session">
                        <div class="hk-session-main">
                            <div class="hk-session-name">${escapeHtml(s.nume)}</div>
                            <div class="hk-session-meta">📅 ${escapeHtml(hkPerioada(s))} · ${inscrisi.length} înscriși · înscrieri <strong>${s.inscrieri_deschise ? 'deschise' : 'închise'}</strong></div>
                        </div>
                        <div class="hk-session-actions">
                            <button type="button" class="${s.inscrieri_deschise ? 'join-quick-cancel-btn' : 'add-btn'} hk-toggle" data-hk="${s.inscrieri_deschise ? 'inchide' : 'deschide'}" data-id="${s.id}">
                                ${s.inscrieri_deschise ? 'Închide înscrierile' : 'Deschide înscrierile'}
                            </button>
                        </div>
                    </div>
                    <div class="hk-reg-list">${randuri}</div>
                </div>`;
        }).join('')
        : '<div class="vol-history-empty">Nu există încă nicio sesiune de hackathon.</div>';

    // Certificate: eligibili (≥ 120 de ore, fără certificat) și emise.
    const emise = new Set(hkCertificate.map(c => String(c.email).toLowerCase()));
    const eligibili = (allVolunteers || [])
        .filter(v => hkOreVoluntar(v) >= HK_ORE_CERTIFICAT && !emise.has(String(v.Email || '').trim().toLowerCase()));

    const eligibiliHtml = eligibili.length
        ? eligibili.map(v => `
            <div class="hk-reg">
                <div class="hk-reg-main">
                    <div class="vol-history-place">${escapeHtml(v.NumeComplet || v.Email)}</div>
                    <div class="vol-history-meta">${escapeHtml(v.Email)} · ${formatHours(hkOreVoluntar(v))} ore</div>
                </div>
                <button type="button" class="add-btn" data-hk="emite" data-email="${escapeHtml(String(v.Email).trim().toLowerCase())}">Emite certificatul</button>
            </div>`).join('')
        : '<div class="vol-history-empty">Nimeni nu așteaptă certificatul acum.</div>';

    const emiseHtml = hkCertificate.length
        ? hkCertificate.map(c => `
            <div class="hk-reg">
                <div class="hk-reg-main">
                    <div class="vol-history-place">${escapeHtml(c.nume)}</div>
                    <div class="vol-history-meta">${escapeHtml(formatShortDate(c.data_emiterii))} · cod ${escapeHtml(c.cod)}</div>
                </div>
            </div>`).join('')
        : '<div class="vol-history-empty">Niciun certificat emis încă.</div>';

    certHost.innerHTML = `
        <h4 class="vol-history-title">Pregătiți pentru certificat (${HK_ORE_CERTIFICAT}+ ore)</h4>
        <div class="vol-history-list">${eligibiliHtml}</div>
        <h4 class="vol-history-title" style="margin-top:18px">Certificate emise</h4>
        <div class="vol-history-list">${emiseHtml}</div>
    `;
}

function hkRenderTot() {
    hkRenderElev();
    hkRenderFondatori();
    if (typeof renderJourney === 'function') renderJourney();
    if (typeof renderSituatie === 'function') renderSituatie();
}

async function hkReincarca() {
    await hkIncarca();
    hkRenderTot();
}

// ---------- Pornire ----------

async function initHackathon() {
    const root = document.getElementById('hackathon');
    if (!root) return;

    root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-hk]');
        if (!btn || btn.disabled) return;
        const id = Number(btn.dataset.id);
        const act = btn.dataset.hk;
        if (act === 'inscrie') hkInscrie(id);
        if (act === 'retrage') hkRetrage(id);
        if (act === 'deschide') hkComutaInscrieri(id, true);
        if (act === 'inchide') hkComutaInscrieri(id, false);
        if (act === 'finalizeaza') hkFinalizeaza(id);
        if (act === 'emite') hkEmiteCertificat(btn.dataset.email);
    });

    const form = document.getElementById('hk-nou-form');
    if (form) {
        form.addEventListener('submit', hkCreeazaSesiune);
        hkUmpleFormularSesiune();
    }

    if (isOwner && !(allVolunteers || []).length) {
        await loadAllVolunteersForOwner();
    }
    await hkReincarca();
}
