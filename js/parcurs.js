function applyPersonalProgressVisibility() {
    document.querySelectorAll('.personal-progress').forEach(el => {
        el.style.display = isOwner ? 'none' : '';
    });
}

const JOURNEY_GOAL_TOTAL = 120;
const JOURNEY_HACKATHON_UNLOCK = 90;
const JOURNEY_HACKATHON_MIN_VOLUNTEERING = 20;

function checklistPersonalComplet() {
    return checklistActivities.length > 0 && checklistActivities.every(item => item.isCompletedByCurrentUser);
}

function getHackathonEligibility(activityHours, volunteeringHours, checklistComplet = checklistPersonalComplet()) {
    const act = Math.max(0, Number(activityHours || 0));
    const vol = Math.max(0, Number(volunteeringHours || 0));
    const total = act + vol;
    const missingTotal = Math.max(0, JOURNEY_HACKATHON_UNLOCK - total);
    const missingVol = Math.max(0, JOURNEY_HACKATHON_MIN_VOLUNTEERING - vol);
    return { ok: missingTotal === 0 && missingVol === 0 && checklistComplet, checklistComplet, total, vol, missingTotal, missingVol };
}
window.getHackathonEligibility = getHackathonEligibility;
const JOURNEY_HACKATHON_MIN_HOURS = 20;
const HACKATHON_SESSION_MONTHS = [2, 8];

const RO_MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie',
    'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

function getNextHackathonSession(now = new Date()) {
    const y = now.getFullYear();
    const m = now.getMonth();
    if (HACKATHON_SESSION_MONTHS.includes(m)) {
        return { label: `acum (${RO_MONTHS[m]} ${y})`, isNow: true, season: m === 2 ? 'primăvara' : 'toamna' };
    }
    const month = HACKATHON_SESSION_MONTHS.find(sm => sm > m);
    const year = month === undefined ? y + 1 : y;
    const target = month === undefined ? HACKATHON_SESSION_MONTHS[0] : month;
    return {
        label: `începutul lui ${RO_MONTHS[target]} ${year}`,
        isNow: false,
        season: target === 2 ? 'primăvara' : 'toamna'
    };
}

function formatHours(n) {
    return Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 1 });
}

const butoaneParcurs = document.querySelectorAll('.parcurs-meniu [data-etapa]');
for (const buton of butoaneParcurs) {
    buton.addEventListener('click', () => {
        for (const optiune of butoaneParcurs) {
            const activa = optiune === buton;
            optiune.setAttribute('aria-pressed', String(activa));
            document.getElementById(optiune.getAttribute('aria-controls')).hidden = !activa;
        }
    });
}

function goToTab(tabId) {
    if (!isOwner && !isFacilitator && ['checklist', 'hackathon', 'certificat'].includes(tabId)) {
        document.querySelector('.tab-btn[data-tab="checklist"]').click();
        const buton = document.querySelector(`.parcurs-meniu [data-etapa="${tabId}"]`);
        buton.click();
        buton.focus({ preventScroll: true });
        return;
    }
    const btn = document.querySelector(`.tab-btn[data-tab="${tabId}"]`);
    if (btn) btn.click();

}
window.goToTab = goToTab;

function casetaVerificare(tip, titlu, numar, detaliu) {
    return `<button type="button" class="asociatie-verificare${numar > 0 ? ' necesita-verificare' : ''}"
                data-verificare="${tip}" ${numar === null ? 'disabled' : ''}>
        <span class="verificare-titlu">${titlu}</span>
        <strong>${numar ?? '—'}</strong>
        <span class="verificare-detaliu">${detaliu}</span>
        <span class="verificare-sageata" aria-hidden="true">→</span>
    </button>`;
}

function deschideVerificari(tip) {
    const ore = tip === 'ore';
    if (ore) {
        document.getElementById('volunteer-pending-only').checked = true;
        renderVolunteerStats();
    }
    goToTab(ore ? 'volunteer-stats' : 'payments');
    const lista = document.getElementById(ore ? 'volunteer-verificari' : 'cotizatii-owner-pending-box');
    lista.focus({ preventScroll: true });
    lista.scrollIntoView({ block: 'start', behavior: 'instant' });
}

function renderOwnerOverview(host) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Situația asociației');

    const user = getCurrentUser();
    const profil = allVolunteers.find(v => v.Email?.trim().toLowerCase() === user?.email?.toLowerCase());
    const nume = getUserDisplayName(user);
    const numeAfisat = nume && !nume.includes('@') ? nume : profil?.NumeComplet?.trim();
    const salut = numeAfisat && !numeAfisat.includes('@') ? `Bună, ${escapeHtml(numeAfisat.split(/\s+/)[0])}!` : 'Bună!';
    const head = `
        <div class="asociatie-cap">
            <div>
                <h2>${salut}</h2>
                <p>Situația asociației</p>
            </div>
            <button type="button" class="asociatie-statistici">Statistici <span aria-hidden="true">→</span></button>
        </div>`;
    let continut;
    if (!ownerVolunteersReady || ownerVolunteersFailed) {
        const mesaj = ownerVolunteersFailed ? 'Date indisponibile.' : 'Se încarcă…';
        continut = `<p class="asociatie-stare" role="status">${mesaj}</p>`;
    } else {
        let voluntari = 0;
        let facilitatori = 0;
        let aprobate = 0;
        let inAsteptare = 0;
        for (const v of allVolunteers) {
            if (persoanaAreDepartament(v.Privilegii)) facilitatori++;
            else if (profilEsteElev(v)) voluntari++;
            else continue;

            aprobate += Number(v.OreVoluntariat || 0) + Number(v.OreAprobateV2 || 0);
            inAsteptare += Number(v.OreNeaprobate || 0) + Number(v.OreNeaprobateV2 || 0);
        }
        const active = activitatiIndisponibile() ? '—' : currentActivities.filter(a => !feedbackActivitateTrecuta(a)).length;
        const plati = cotizatiiOwnerIncarcate
            ? cotizatiiToate.filter(p => p.status === 'In verificare').length
            : null;
        const cereri = pendingParticipationsForOwner === null ? null : getOwnerPendingItems('').length;
        const detaliuOre = textOre(inAsteptare) + ' în așteptare';
        continut = `<div class="asociatie-panou">
            <div class="asociatie-verificari">
                ${casetaVerificare('ore', 'Cereri de ore de verificat', cereri, detaliuOre)}
                ${casetaVerificare('plati', 'Plăți de verificat', plati, plati === null ? '—' : plati ? 'Vezi plățile' : 'La zi')}
            </div>
            <dl class="asociatie-cifre">
                <div><dt>Voluntari</dt><dd>${voluntari}</dd></div>
                <div><dt>Facilitatori</dt><dd>${facilitatori}</dd></div>
                <div><dt>Activități active</dt><dd>${active}</dd></div>
                <div><dt>Ore aprobate</dt><dd>${formatHours(aprobate)}</dd></div>
            </dl>
        </div>`;
    }
    host.innerHTML = head + continut;
    host.querySelectorAll('[data-verificare]').forEach(btn => {
        btn.onclick = () => deschideVerificari(btn.dataset.verificare);
    });
    host.querySelector('.asociatie-statistici').onclick = () => goToTab('statistici');
}

function renderFacilitatorOverview(host) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Activitățile mele');
    const name = getUserDisplayName(getCurrentUser());
    const salut = name && !name.includes('@') ? `Bună, ${escapeHtml(name.split(/\s+/)[0])}!` : 'Bună!';
    const mine = currentActivities.filter(isMyFacilitatedActivity);
    const { total } = bilantFacilitare(mine);
    const upcoming = mine.filter(activitateViitoare);
    const participants = upcoming.reduce((sum, a) => sum + Number(a.participantsCount || 0), 0);
    const inceput = a => {
        const interval = intervalActivitate(a);
        return interval.start || interval.final;
    };
    const next = upcoming.sort((a, b) => inceput(a) - inceput(b))[0];
    const pending = pendingPresenceApprovalsForIncharge.length;

    host.innerHTML = `
        <div class="asociatie-cap">
            <div><h2>${salut}</h2><p>Activitățile mele</p></div>
            <button type="button" class="asociatie-statistici" id="journey-fac-part">Participanții mei →</button>
        </div>
        <div class="fac-bilant">
            <button type="button" id="fac-prezente" class="asociatie-verificare${pending ? ' necesita-verificare' : ''}">
                <strong>${pending}</strong>
                <span class="verificare-titlu">${pending === 1 ? 'Prezență de confirmat' : 'Prezențe de confirmat'}</span>
                <span class="verificare-sageata" aria-hidden="true">→</span>
            </button>
            <dl class="asociatie-cifre">
                <div><dt>${upcoming.length === 1 ? 'Activitate viitoare' : 'Activități viitoare'}</dt><dd>${upcoming.length}</dd></div>
                <div><dt>${participants === 1 ? 'Înscriere' : 'Înscrieri'}</dt><dd>${participants}</dd></div>
                <div><dt>Ore facilitate</dt><dd>${formatHours(total)}</dd></div>
            </dl>
        </div>
        <div class="fac-urmatoarea">
            <span>${next
                ? `<strong>${escapeHtml(next.name)}</strong> · ${escapeHtml(formatDate(next.date))} ${escapeHtml(next.timeInterval || '')}`
                : activitatiIndisponibile() ? 'Activitățile nu s-au putut încărca.' : 'Nu ai activități programate.'}</span>
            ${canCreateActivities() ? '<button type="button" class="asociatie-statistici" id="journey-fac-add">Adaugă activitate</button>' : ''}
        </div>`;
    document.getElementById('fac-prezente').onclick = () => goToTab('my-activitys');
    document.getElementById('journey-fac-add')?.addEventListener('click', () => {
        goToTab('current-activities');
        openActivityModal('current');
    });
    document.getElementById('journey-fac-part')?.addEventListener('click', () => goToTab('participanti'));
}

function progresObiectiv(act, vol) {
    return Math.min(act + vol, JOURNEY_GOAL_TOTAL);
}

function textOre(n) {
    return `${formatHours(n)} ${n === 1 ? 'oră' : 'ore'}`;
}

const SOARE_RAZE = [
    'M3 26c0-1.6 2.2-2.4 5.4-1.9L15 26l-6.6 1.9C5.2 28.4 3 27.6 3 26z',
    'M9.2 9.2c1.1-1.1 3.3-.2 5.2 2.4l3.6 5.8-5.8-3.6C9.6 12 8.1 10.3 9.2 9.2z',
    'M24 3c1.6 0 2.4 2.2 1.9 5.4L24 15l-1.9-6.6C21.6 5.2 22.4 3 24 3z',
    'M38.8 9.2c1.1 1.1-.4 2.8-3 4.6L30 17.4l3.6-5.8c1.9-2.6 4.1-3.5 5.2-2.4z',
    'M45 26c0 1.6-2.2 2.4-5.4 1.9L33 26l6.6-1.9c3.2-.5 5.4.3 5.4 1.9z'
];
const SOARE_ARC = 'M8 44a16 16 0 0 1 32 0';
const soareVazut = {};

function soareSigla() {
    return `<svg class="soare" viewBox="0 0 48 48" aria-hidden="true">
        ${SOARE_RAZE.map(d => `<path class="soare-raza aprinsa" d="${d}"/>`).join('')}
        <path class="soare-arc" d="${SOARE_ARC}"/>
        <path class="soare-miez" d="M15 44a9 9 0 0 1 18 0"/>
    </svg>`;
}

function soareLungime(procent) {
    return procent >= 100 ? 100 : Math.max(.01, procent * 1.09 - 9);
}

function soareProgres(procent, eticheta) {
    const intreg = Math.floor(procent);
    return `<svg class="soare soare--progres${procent >= 100 ? ' soare--plin' : ''}" viewBox="0 0 48 48" role="img" aria-label="${eticheta}" data-procent="${procent}">
        ${SOARE_RAZE.map((d, i) => `<path class="soare-raza${procent >= (i + 1) * 20 ? ' aprinsa' : ''}" d="${d}"/>`).join('')}
        <path class="soare-cale" d="${SOARE_ARC}"/>
        ${procent > 0 ? `<path class="soare-arc" d="${SOARE_ARC}" pathLength="100" stroke-dasharray="${soareLungime(procent)} 200"/>` : ''}
        <text x="24" y="43.5" text-anchor="middle" aria-hidden="true">${intreg}%</text>
    </svg>`;
}

function animaSoarele(host, cheie) {
    const soare = host.querySelector('.soare--progres');
    const nou = Number(soare.dataset.procent);
    const vechi = soareVazut[cheie];
    soareVazut[cheie] = nou;
    if (vechi === undefined || nou <= vechi || !soare.getClientRects().length
        || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    soare.querySelector('.soare-arc').animate(
        { strokeDasharray: [`${soareLungime(vechi)} 200`, `${soareLungime(nou)} 200`] },
        { duration: 520, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    const raze = [...soare.querySelectorAll('.soare-raza')];
    raze.filter((_, i) => nou >= 100 || ((i + 1) * 20 > vechi && (i + 1) * 20 <= nou)).forEach((raza, i) => raza.animate(
        [{ transform: 'scale(.7)', opacity: .2 }, { transform: 'scale(1.12)', opacity: 1, offset: .6 }, { transform: 'none', opacity: 1 }],
        { duration: 420, delay: 160 + i * 60, easing: 'ease-out', fill: 'backwards' }));
}

let oreBaraVazute = 0;

function renderJourney() {
    const host = document.getElementById('journey');
    if (!host) return;

    const sumar = document.getElementById('sumar-scurt');
    if (isFacilitator) {
        renderFacilitatorOverview(host);
        return;
    }

    if (isOwner) {
        sumar.textContent = 'Situația asociației';
        renderOwnerOverview(host);
        return;
    }
    const act = Math.max(0, Number(currentVolunteerHoursApproved || 0));
    const vol = Math.max(0, Number(currentVolunteerHoursApprovedV2 || 0));
    const pending = Math.max(0, Number(currentVolunteerHoursPending || 0) + Number(currentVolunteerHoursPendingV2 || 0));

    const total = progresObiectiv(act, vol);
    const aprobate = act + vol;
    const elig = getHackathonEligibility(act, vol);
    const terminat = hackathonOreMele >= JOURNEY_HACKATHON_MIN_HOURS;
    hkRenderElev(elig, terminat);

    document.getElementById('acasa-ore').innerHTML = `
        <span class="acasa-ore-aprobate">
            <strong class="impact-total">${formatHours(aprobate)}</strong>
            <span>${aprobate === 1 ? 'oră aprobată' : 'ore aprobate'}</span>
            <span class="acasa-link">Ore <span aria-hidden="true">›</span></span>
        </span>
        <span class="sumar-linie">Progres <strong>${formatHours(total)} / ${JOURNEY_GOAL_TOTAL} ore</strong></span>
        <span class="acasa-prag" style="--ajuns:${total / JOURNEY_GOAL_TOTAL * 100}%">
            <span class="acasa-bara"><span></span></span>
            <span class="acasa-prag-label">Prag de ore · ${JOURNEY_HACKATHON_UNLOCK} h</span>
        </span>
        ${pending ? `<span class="sumar-ore">${textOre(pending)} în așteptare</span>` : ''}`;
    if (total !== oreBaraVazute) {
        const facute = document.querySelector('.acasa-bara span');
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
            facute.animate(
                { clipPath: [`inset(0 ${100 - oreBaraVazute / JOURNEY_GOAL_TOTAL * 100}% 0 0 round 7px)`, getComputedStyle(facute).clipPath] },
                { duration: 600, easing: 'cubic-bezier(.22, 1, .36, 1)' });
        }
        oreBaraVazute = total;
    }

    const pas = document.getElementById('acasa-pas');
    const actiune = urmatorulPas(elig, terminat, total);
    pas.replaceChildren();
    if (!actiune) return;
    if (!actiune.deschide) {
        pas.textContent = actiune.text;
        return;
    }
    const buton = document.createElement('button');
    buton.type = 'button';
    buton.textContent = actiune.text;
    buton.onclick = actiune.deschide;
    pas.append(buton);
}

function urmatorulPas(elig, terminat, total) {
    if (certificatulMeu) return { text: 'Vezi certificatul', deschide: () => goToTab('certificat') };
    if (!elig.checklistComplet && checklistActivities.length) {
        return { text: 'Completează checklistul', deschide: () => goToTab('checklist') };
    }
    if (!terminat && hkInscrierileMele.some(i => i.status === 'Inscris')) {
        return { text: 'Vezi înscrierea la Hackathon', deschide: () => goToTab('hackathon') };
    }
    if (!terminat && elig.missingVol) {
        return { text: `Mai ai nevoie de ${textOre(elig.missingVol)} de voluntariat`, deschide: () => document.getElementById('adauga-ore').click() };
    }
    if (terminat ? total < JOURNEY_GOAL_TOTAL : elig.missingTotal) {
        return { text: 'Alege o activitate', deschide: () => document.getElementById('vezi-program').click() };
    }
    if (!elig.checklistComplet) return { text: 'Checklist indisponibil' };
    if (terminat) return { text: 'Certificatul așteaptă emiterea', deschide: () => goToTab('certificat') };
    return { text: 'Vezi sesiunile de Hackathon', deschide: () => goToTab('hackathon') };
}
