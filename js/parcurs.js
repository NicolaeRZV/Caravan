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
const JOURNEY_HACKATHON_MAX_HOURS = 30;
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

function ownerStatTile(value, label, detail) {
    return `
        <li class="journey-step journey-step--stat">
            <div class="journey-step-body">
                <div class="journey-step-title">${value}</div>
                <div class="journey-step-meta">${label}${detail ? `<br>${detail}` : ''}</div>
            </div>
        </li>`;
}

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
        const active = currentActivities.filter(a => !feedbackActivitateTrecuta(a)).length;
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

function renderFacilitatorOverview(host, sumar) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Activitățile tale de facilitator');
    const user = getCurrentUser();
    const name = getUserDisplayName(user);
    const greeting = `Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}!`;
    const mine = (currentActivities || []).filter(isMyFacilitatedActivity);
    const { total, incheiate } = bilantFacilitare(mine);
    const upcoming = mine.filter(activitateViitoare);
    sumar.textContent = `${formatHours(total)} h facilitate · ${upcoming.length === 1 ? 'o activitate viitoare' : upcoming.length + ' activități viitoare'}`;
    const participants = upcoming.reduce((sum, a) => sum + Number(a.participantsCount || 0), 0);
    const next = upcoming.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];

    host.innerHTML = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">${greeting}</div>
                <h2 class="journey-title">Activitățile tale</h2>
            </div>
        </div>
        <ol class="journey-steps journey-steps--overview">
            ${ownerStatTile(String(upcoming.length), upcoming.length === 1 ? 'Activitate viitoare' : 'Activități viitoare', 'organizate de tine')}
            ${ownerStatTile(String(participants), participants === 1 ? 'Participant înscris' : 'Participanți înscriși', 'la activitățile viitoare')}
            ${ownerStatTile(formatHours(total), 'Ore facilitate', incheiate.length === 1 ? 'o activitate încheiată' : incheiate.length + ' activități încheiate')}
        </ol>
        <div class="journey-next">
            <span>${next
                ? `<strong>Următoarea ta activitate:</strong> ${escapeHtml(next.name)} · ${formatDate(next.date)}${next.timeInterval ? `, ${escapeHtml(next.timeInterval)}` : ''}.`
                : (canCreateActivities()
                    ? '<strong>Nu ai activități programate.</strong> Creează una, iar elevii se pot înscrie imediat.'
                    : '<strong>Nu ai activități programate.</strong> Activitățile le pune în calendar șeful departamentului.')}</span>
            ${canCreateActivities() ? '<button type="button" class="journey-next-btn" id="journey-fac-add">Adaugă activitate</button>' : ''}
            <button type="button" class="journey-next-btn" id="journey-fac-part">Participanții mei</button>
        </div>`;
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

function renderJourney() {
    const host = document.getElementById('journey');
    if (!host) return;

    const sumar = document.getElementById('sumar-scurt');
    if (isFacilitator) {
        renderFacilitatorOverview(host, sumar);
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
    const prag = JOURNEY_HACKATHON_UNLOCK / JOURNEY_GOAL_TOTAL * 100;

    document.getElementById('acasa-ore').innerHTML = `
        <span class="acasa-ore-aprobate">
            <strong class="impact-total">${formatHours(aprobate)}</strong>
            <span>${aprobate === 1 ? 'oră aprobată' : 'ore aprobate'}</span>
            <span class="acasa-link">Ore <span aria-hidden="true">›</span></span>
        </span>
        <span class="sumar-linie">Progres <strong>${formatHours(total)} / ${JOURNEY_GOAL_TOTAL} ore</strong></span>
        <span class="acasa-prag" style="--prag:${prag}%">
            <span class="sumar-bara"><span style="width:${total / JOURNEY_GOAL_TOTAL * 100}%"></span></span>
            <span class="acasa-prag-label">Prag de ore · ${JOURNEY_HACKATHON_UNLOCK} h</span>
        </span>
        ${pending ? `<span class="sumar-ore">${textOre(pending)} în așteptare</span>` : ''}`;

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
