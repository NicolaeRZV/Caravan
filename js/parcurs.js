function applyPersonalProgressVisibility() {
    document.querySelectorAll('.personal-progress').forEach(el => {
        el.style.display = isOwner ? 'none' : '';
    });
}

const JOURNEY_GOAL_TOTAL = 120;
const JOURNEY_GOAL_VOLUNTEERING = 20;
const JOURNEY_GOAL_ACTIVITIES = JOURNEY_GOAL_TOTAL - JOURNEY_GOAL_VOLUNTEERING;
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

function goToTab(tabId) {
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

function renderOwnerOverview(host) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Situația asociației');

    const user = getCurrentUser();
    const name = getUserDisplayName(user);
    const greeting = `Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}!`;
    const head = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">${greeting}</div>
                <h2 class="journey-title">Situația asociației</h2>
            </div>
        </div>`;

    if (!ownerVolunteersReady) {
        host.innerHTML = head + `
            <div class="journey-next">${ownerVolunteersFailed
                ? 'Nu am putut încărca datele despre voluntari.'
                : 'Se încarcă datele despre asociație…'}</div>`;
        return;
    }

    const rows = allVolunteers || [];
    if (rows.length === 0) {
        host.innerHTML = head + '<div class="journey-next">Nu există oameni în asociație încă.</div>';
        return;
    }

    const ownerCount = rows.filter(v => (v.Privilegii || '').trim() === 'Owner').length;
    const volunteerCount = rows.length - ownerCount;

    let approvedAct = 0;
    let approvedVol = 0;
    let pendingAct = 0;
    let pendingVol = 0;
    let peopleWithPending = 0;

    rows.forEach(v => {
        const pendingRow = Number(v.OreNeaprobate || 0) + Number(v.OreNeaprobateV2 || 0);
        approvedAct += Number(v.OreVoluntariat || 0);
        approvedVol += Number(v.OreAprobateV2 || 0);
        pendingAct += Number(v.OreNeaprobate || 0);
        pendingVol += Number(v.OreNeaprobateV2 || 0);
        if (pendingRow > 0) peopleWithPending += 1;
    });

    const deptCards = facilitatorsByDepartment(rows).map(({ dep, nr, sefi }) => {
        const label = nr === 0 ? 'niciun facilitator' : (nr === 1 ? '1 facilitator' : `${nr} facilitatori`);
        const sef = sefi.length ? ` · șef: ${escapeHtml(sefi.join(', '))}` : (nr ? ' · fără șef' : '');
        return `
            <li class="journey-step">
                <div class="journey-step-body">
                    <div class="journey-step-title">${escapeHtml(dep)}</div>
                    <div class="journey-step-meta">${label}${sef}</div>
                </div>
            </li>`;
    }).join('');

    const peoplePendingLabel = peopleWithPending === 1 ? 'o persoană' : 'persoane';

    host.innerHTML = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">${greeting}</div>
                <h2 class="journey-title">Situația asociației</h2>
            </div>
            <div class="journey-total">
                <div class="journey-total-value">${rows.length}</div>
                <div class="journey-total-label">${rows.length === 1 ? 'persoană' : 'oameni'}</div>
            </div>
        </div>
        <ol class="journey-steps journey-steps--overview">
            ${ownerStatTile(String(rows.length), 'Oameni', 'în total')}
            ${ownerStatTile(String(ownerCount), ownerCount === 1 ? 'Owner' : 'Owneri', 'în asociație')}
            ${ownerStatTile(String(volunteerCount), volunteerCount === 1 ? 'Voluntar' : 'Voluntari', 'în asociație')}
            ${ownerStatTile(formatHours(approvedAct + approvedVol), 'Ore aprobate', `${formatHours(approvedAct)} activități, ${formatHours(approvedVol)} voluntariat`)}
            ${ownerStatTile(formatHours(pendingAct + pendingVol), 'Ore în așteptare', `${formatHours(pendingAct)} activități, ${formatHours(pendingVol)} voluntariat`)}
            ${ownerStatTile(String(peopleWithPending), 'Cu ore în așteptare', peoplePendingLabel)}
        </ol>
        <h3 class="journey-kicker">Facilitatori pe departamente</h3>
        <ul class="journey-people">${deptCards}</ul>
    `;
}

function renderFacilitatorOverview(host) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Activitățile tale de facilitator');
    const user = getCurrentUser();
    const name = getUserDisplayName(user);
    const greeting = `Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}!`;
    const today = ziuaDeAzi();
    const mine = (currentActivities || []).filter(isMyFacilitatedActivity);
    const upcoming = mine.filter(a => String(a.date || '') >= today);
    const participants = upcoming.reduce((sum, a) => sum + Number(a.participantsCount || 0), 0);
    const next = upcoming.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];

    host.innerHTML = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">${greeting}</div>
                <h2 class="journey-title">Facilitator · programul terminat</h2>
            </div>
        </div>
        <ol class="journey-steps journey-steps--overview">
            ${ownerStatTile(String(upcoming.length), upcoming.length === 1 ? 'Activitate viitoare' : 'Activități viitoare', 'organizate de tine')}
            ${ownerStatTile(String(participants), participants === 1 ? 'Participant înscris' : 'Participanți înscriși', 'la activitățile viitoare')}
            ${ownerStatTile(String(mine.length), 'Activități în total', 'conduse de tine')}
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
    return Math.min(act, JOURNEY_GOAL_ACTIVITIES) + Math.min(vol, JOURNEY_GOAL_VOLUNTEERING);
}

function textOre(n) {
    return `${formatHours(n)} ${n === 1 ? 'oră' : 'ore'}`;
}

function renderJourney() {
    const host = document.getElementById('journey');
    if (!host) return;

    const sumar = document.getElementById('sumar-scurt');
    if (isFacilitator) {
        const numar = currentActivities.filter(a => isMyFacilitatedActivity(a) && !feedbackActivitateTrecuta(a)).length;
        sumar.textContent = numar === 1 ? 'Organizezi o activitate' : `Activități de organizat · ${numar}`;
        renderFacilitatorOverview(host);
        return;
    }

    if (isOwner) {
        const persoane = (allVolunteers || []).filter(v => Number(v.OreNeaprobate) > 0 || Number(v.OreNeaprobateV2) > 0);
        sumar.textContent = allVolunteers?.length
            ? `Voluntari cu ore în așteptare · ${persoane.length}`
            : 'Situația asociației';
        renderOwnerOverview(host);
        return;
    }
    host.style.display = '';
    host.setAttribute('aria-label', 'Progresul tău în AUSF');

    const act = Math.max(0, Number(currentVolunteerHoursApproved || 0));
    const vol = Math.max(0, Number(currentVolunteerHoursApprovedV2 || 0));
    const pending = Math.max(0, Number(currentVolunteerHoursPending || 0) + Number(currentVolunteerHoursPendingV2 || 0));

    const total = progresObiectiv(act, vol);
    const aprobate = act + vol;
    const elig = getHackathonEligibility(act, vol);
    const terminat = hackathonOreMele >= JOURNEY_HACKATHON_MIN_HOURS;
    const certificat = certificatulMeu;
    const poateParticipa = elig.ok && !terminat;
    const etapa = terminat ? 'Hackathon finalizat' : poateParticipa ? 'Te poți înscrie'
        : elig.missingVol ? `Mai ai nevoie de ${textOre(elig.missingVol)} de voluntariat`
        : elig.missingTotal ? `Mai ai nevoie de ${textOre(elig.missingTotal)}`
        : 'Completează checklistul';

    sumar.innerHTML = `
        <span class="acasa-ore-aprobate">
            <strong class="impact-total">${formatHours(aprobate)}</strong>
            <span>${aprobate === 1 ? 'oră aprobată' : 'ore aprobate'}</span>
        </span>
        <span class="impact-obiectiv">
            <span class="sumar-linie"><span>Progres</span> <strong>${formatHours(total)} / ${JOURNEY_GOAL_TOTAL} ore</strong></span>
            <span class="sumar-bara"><span style="width:${Math.min(100, total / JOURNEY_GOAL_TOTAL * 100)}%"></span></span>
            ${pending ? `<span class="sumar-ore">${textOre(pending)} în așteptare</span>` : ''}
        </span>`;
    host.innerHTML = `
        <div class="pas"><strong>Activități</strong><span>${formatHours(act)} / ${JOURNEY_GOAL_ACTIVITIES} ore</span></div>
        <div class="pas"><strong>Voluntariat</strong><span>${formatHours(vol)} / ${JOURNEY_GOAL_VOLUNTEERING} ore</span></div>
        <button type="button" class="pas" data-pas="hackathon"><strong>Hackathon</strong><span>${etapa} ›</span></button>
        ${certificat ? `<div class="pas"><strong>Certificat</strong><span>Emis pe ${escapeHtml(formatShortDate(certificat.data_emiterii))}</span></div>` : ''}
        <button type="button" class="pas" data-pas="total-hours">Vezi toate orele <span aria-hidden="true">→</span></button>`;
    host.querySelectorAll('[data-pas]').forEach(b => {
        b.onclick = () => {
            goToTab(b.dataset.pas);
            if (b.dataset.pas === 'total-hours') document.querySelector('[data-ore-sectiune="ore"]').click();
        };
    });
}
