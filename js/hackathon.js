const HK_TABLE_SESIUNI = 'hackathoane';
const HK_TABLE_INSCRIERI = 'hackathon_inscrieri';
const HK_TABLE_CERTIFICATE = 'certificate';
const HK_ORE_CERTIFICAT = JOURNEY_GOAL_TOTAL;
const HK_ORE_IMPLICITE = 20;

let hkSesiuni = [];
let hkInscrierileMele = [];
let hkToateInscrierile = [];
let hkCertificate = [];
let hkIndisponibil = false;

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
        try { msg = JSON.parse(text).message || ''; } catch {  }
        throw new Error(msg || `Eroare ${res.status}`);
    }
    return res.json().catch(() => null);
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

async function hkIncarca() {
    hkIndisponibil = false;
    const email = hkEmail();
    const [sesiuni, mele, toate, certificate] = await Promise.all([
        hkGet(`${HK_TABLE_SESIUNI}?select=*&order=data_start.desc`),
        isOwner ? [] : hkGet(`${HK_TABLE_INSCRIERI}?select=*&email=eq.${encodeURIComponent(email)}&order=creat_la.desc`),
        isOwner ? hkGet(`${HK_TABLE_INSCRIERI}?select=*&order=creat_la.asc`) : null,
        isOwner
            ? hkGet(`${HK_TABLE_CERTIFICATE}?select=*&order=data_emiterii.desc`)
            : hkGet(`${HK_TABLE_CERTIFICATE}?select=*&email=eq.${encodeURIComponent(email)}`)
    ]);
    hkSesiuni = sesiuni;
    hkInscrierileMele = mele;
    if (toate) hkToateInscrierile = toate;
    hkCertificate = certificate;

    hackathonOreMele = hkInscrierileMele
        .filter(i => i.status === 'Finalizat')
        .reduce((sum, i) => sum + Number(i.ore_aprobate || 0), 0);
    certificatulMeu = hkCertificate.find(c => String(c.email || '').toLowerCase() === email) || null;
}

function hkFinalizatElev(email) {
    const ore = hkToateInscrierile
        .filter(i => i.status === 'Finalizat' && i.email.trim().toLowerCase() === email)
        .reduce((sum, i) => sum + Number(i.ore_aprobate || 0), 0);
    return ore >= JOURNEY_HACKATHON_MIN_HOURS;
}

function hkConditiiInscriere() {
    return `${JOURNEY_HACKATHON_UNLOCK} de ore aprobate, din care cel puțin ${JOURNEY_HACKATHON_MIN_VOLUNTEERING} de voluntariat, și checklist complet`;
}

async function hkInscrie(sesiuneId) {
    showLoading('Te înscriem la hackathon...');
    try {
        await Promise.all([loadChecklistFromSupabase(), loadCurrentVolunteerHoursFromSupabase()]);
        const elig = getHackathonEligibility(currentVolunteerHoursApproved, currentVolunteerHoursApprovedV2);
        if (!elig.ok || hackathonOreMele >= JOURNEY_HACKATHON_MIN_HOURS) {
            hkRenderTot();
            alert(elig.ok ? 'Ai finalizat deja hackathonul.' : hkConditiiInscriere());
            return;
        }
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
    if (!isOwner || !email) return;
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === email);
    if (!v || hkOreVoluntar(v) < HK_ORE_CERTIFICAT) return;
    const nume = String(v.NumeComplet || '').trim();
    if (!nume || nume.includes('@')) {
        alert('Voluntarul nu are numele complet completat. Completează-l înainte de a emite certificatul.');
        return;
    }
    if (!confirm(`Emiți certificatul pentru ${nume} (${formatHours(hkOreVoluntar(v))} ore)?`)) return;
    showLoading('Emitem certificatul...');
    try {
        await Promise.all([loadChecklistFromSupabase(), hkIncarca()]);
        if (hkIndisponibil || !hkFinalizatElev(email)) {
            hkRenderFondatori();
            alert('Finalizarea hackathonului nu este confirmată.');
            return;
        }
        if (!profilChecklistElev(email).complet) {
            hkRenderFondatori();
            alert(checklistActivities.length ? 'Checklist incomplet.' : 'Checklist indisponibil. Reîncearcă.');
            return;
        }
        await hkSend('POST', HK_TABLE_CERTIFICATE, { email, nume, ore_total: hkOreVoluntar(v) });
        await hkReincarca();
    } catch (err) {
        alert(err.message || 'Certificatul nu a putut fi emis.');
    } finally {
        hideLoading();
    }
}

function certificatEmisHtml(c) {
    return `<div class="certificat-emis">
        <strong>${escapeHtml(c.nume)}</strong>
        <span>Emis la ${escapeHtml(formatShortDate(c.data_emiterii))}</span>
        <span>Cod <b>${escapeHtml(c.cod)}</b></span>
    </div>`;
}

function afiseazaCertificatProfil() {
    const host = document.getElementById('profil-certificat');
    host.hidden = isOwner || isFacilitator || !certificatulMeu;
    host.innerHTML = host.hidden ? '' : '<strong>Certificat emis</strong>' + certificatEmisHtml(certificatulMeu);
}

function hkSesiuniElev(elig, terminat) {
    const azi = ziuaDeAzi();
    return hkSesiuni.map(s => {
        const inscriere = hkInscrierileMele.find(i => i.hackathon_id === s.id);
        const activ = inscriere?.status === 'Inscris';
        const finalizat = inscriere?.status === 'Finalizat';
        const deschis = s.inscrieri_deschise && s.data_sfarsit >= azi;
        if (!activ && !finalizat && (!deschis || terminat || !elig.ok)) return '';
        let actiune;
        if (finalizat) {
            actiune = textOre(inscriere.ore_aprobate);
        } else if (activ) {
            actiune = hkBadge('Inscris');
            if (deschis) actiune += `<button type="button" class="hk-link-btn" data-hk="retrage" data-id="${inscriere.id}">Retrage-te</button>`;
        } else {
            actiune = `<button type="button" class="add-btn" data-hk="inscrie" data-id="${s.id}">Mă înscriu</button>`;
        }
        return `<div class="hk-session">
            <div>
                <div class="hk-session-name">${escapeHtml(s.nume)}</div>
                <div class="hk-session-meta">${escapeHtml(hkPerioada(s))}</div>
            </div>
            <div class="hk-session-actions">${actiune}</div>
        </div>`;
    }).join('');
}

function hkRenderElev(elig, terminat) {
    const host = document.getElementById('hk-elev');
    const progres = document.getElementById('etapa-progres');
    const total = checklistActivities.length;
    const gata = checklistActivities.filter(i => i.isCompletedByCurrentUser).length;
    progres.textContent = total ? `${elig.checklistComplet ? 'Complet' : 'Bifate'} · ${gata} din ${total}` : 'Indisponibil';
    progres.classList.toggle('gata', elig.checklistComplet);
    afiseazaCertificatProfil();

    const inscris = hkInscrierileMele.some(i => i.status === 'Inscris');
    const sesiuni = hkIndisponibil ? '' : hkSesiuniElev(elig, terminat);
    const stare = hkIndisponibil ? 'Indisponibil' : terminat ? 'Finalizat' : inscris ? 'Înscris'
        : elig.ok ? 'Eligibil' : 'Condiții neîndeplinite';
    const link = (act, text) => `<button type="button" class="etapa-link" data-hk="${act}">${text}</button>`;
    const checklist = !elig.checklistComplet && total ? link('checklist', 'Deschide checklistul') : '';
    const program = link('program', 'Vezi activitățile');
    let detalii = '';
    if (!hkIndisponibil && !terminat && !inscris) {
        if (!elig.ok) {
            const lipsuri = [];
            if (elig.missingTotal) lipsuri.push(textOre(elig.missingTotal) + ' în total');
            if (elig.missingVol) lipsuri.push(textOre(elig.missingVol) + ' de voluntariat');
            if (!elig.checklistComplet) lipsuri.push('checklistul');
            detalii = `<p>${hkConditiiInscriere()}.</p>
                <p>De completat · ${lipsuri.join(' · ')}</p>
                ${checklist}
                ${elig.missingVol ? link('ore', 'Adaugă ore de voluntariat') : elig.missingTotal ? program : ''}`;
        } else if (!sesiuni) {
            detalii = '<p>Momentan nu sunt sesiuni deschise pentru înscriere.</p>';
        }
    }

    const lipsa = Math.max(0, HK_ORE_CERTIFICAT - elig.total);
    const pregatit = !lipsa && terminat && elig.checklistComplet;
    const stareCert = certificatulMeu ? 'Emis' : hkIndisponibil ? 'Indisponibil'
        : pregatit ? 'În așteptarea emiterii' : 'În curs';
    let certificat = '';
    if (certificatulMeu) {
        certificat = certificatEmisHtml(certificatulMeu);
    } else if (!hkIndisponibil && !pregatit) {
        const ramase = [];
        if (lipsa) ramase.push(`${textOre(lipsa)} până la ${HK_ORE_CERTIFICAT} de ore aprobate`);
        if (!terminat) ramase.push('Hackathon finalizat');
        if (!elig.checklistComplet) ramase.push('checklist complet');
        certificat = `<p>Mai ai nevoie de ${ramase.join(' · ')}.</p>
            ${terminat ? checklist || (lipsa ? program : '') : link('hackathon', 'Vezi Hackathonul')}`;
    }
    host.innerHTML = `
        <section class="etapa" id="etapa-hackathon" tabindex="-1">
            <h3 class="etapa-cap">Hackathon <span class="etapa-stare ${terminat ? 'gata' : ''}">${stare}</span></h3>
            ${detalii}${sesiuni}
        </section>
        <section class="etapa" id="etapa-certificat" tabindex="-1">
            <h3 class="etapa-cap">Certificat <span class="etapa-stare ${certificatulMeu ? 'gata' : ''}">${stareCert}</span></h3>
            ${certificat}
        </section>`;
}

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
                            <div class="hk-session-meta">${iconita('data')}${escapeHtml(hkPerioada(s))} · ${inscrisi.length} înscriși · înscrieri <strong>${s.inscrieri_deschise ? 'deschise' : 'închise'}</strong></div>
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

    const emise = new Set(hkCertificate.map(c => String(c.email).toLowerCase()));
    const eligibili = (allVolunteers || [])
        .filter(v => hkOreVoluntar(v) >= HK_ORE_CERTIFICAT && !emise.has(String(v.Email || '').trim().toLowerCase()));

    const eligibiliHtml = eligibili.length
        ? eligibili.map(v => {
            const email = String(v.Email || '').trim().toLowerCase();
            const ck = profilChecklistElev(email);
            const finalizat = hkFinalizatElev(email);
            return `<div class="hk-reg">
                <div class="hk-reg-main">
                    <div class="vol-history-place">${escapeHtml(v.NumeComplet || email)}</div>
                    <div class="vol-history-meta">${escapeHtml(email)} · ${textOre(hkOreVoluntar(v))}</div>
                    <div class="vol-history-meta">${finalizat ? 'Hackathon finalizat' : 'Hackathon nefinalizat'}</div>
                    <button type="button" class="hk-link-btn" data-profil-elev="${escapeHtml(email)}">Checklist ${ck.total ? ck.gata + '/' + ck.total : 'indisponibil'}</button>
                </div>
                ${ck.complet && finalizat ? `<button type="button" class="add-btn" data-hk="emite" data-email="${escapeHtml(email)}">Emite certificatul</button>` : ''}
            </div>`;
        }).join('')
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
        <h4 class="vol-history-title">De verificat (${HK_ORE_CERTIFICAT}+ ore)</h4>
        <div class="vol-history-list">${eligibiliHtml}</div>
        <h4 class="vol-history-title" style="margin-top:18px">Certificate emise</h4>
        <div class="vol-history-list">${emiseHtml}</div>
    `;
}

function hkRenderTot() {
    hkRenderFondatori();
    if (typeof renderJourney === 'function') renderJourney();
    if (typeof renderInsigne === 'function') renderInsigne();
}

async function hkReincarca() {
    await hkIncarca();
    hkRenderTot();
}

async function initHackathon() {
    const root = document.getElementById(isOwner ? 'hackathon' : 'hk-elev');
    if (!root) return;

    root.addEventListener('click', (e) => {
        const btn = e.target.closest('[data-hk]');
        if (!btn || btn.disabled) return;
        const id = Number(btn.dataset.id);
        const act = btn.dataset.hk;
        if (act === 'checklist' || act === 'hackathon') goToTab(act);
        if (act === 'program') document.getElementById('vezi-program').click();
        if (act === 'ore') document.getElementById('adauga-ore').click();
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
        await (incarcareVoluntariLaPornire || loadAllVolunteersForOwner());
    }
    await hkReincarca();
}
