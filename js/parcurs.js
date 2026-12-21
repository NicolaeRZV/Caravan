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

function getHackathonEligibility(activityHours, volunteeringHours) {
    const act = Math.max(0, Number(activityHours || 0));
    const vol = Math.max(0, Number(volunteeringHours || 0));
    const total = act + vol;
    const missingTotal = Math.max(0, JOURNEY_HACKATHON_UNLOCK - total);
    const missingVol = Math.max(0, JOURNEY_HACKATHON_MIN_VOLUNTEERING - vol);
    return { ok: missingTotal === 0 && missingVol === 0, total, vol, missingTotal, missingVol };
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
    const nav = document.querySelector('nav.tabs');
    if (nav && window.innerWidth > 720) {
        window.scrollTo({ top: nav.offsetTop - 80, behavior: 'smooth' });
    }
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

    const actCounted = Math.min(act, JOURNEY_GOAL_ACTIVITIES);
    const volCounted = Math.min(vol, JOURNEY_GOAL_VOLUNTEERING);
    const total = actCounted + volCounted;
    const pendingShown = Math.min(pending, JOURNEY_GOAL_TOTAL - total);
    const pct = v => `${(v / JOURNEY_GOAL_TOTAL * 100).toFixed(2)}%`;

    const actLeft = JOURNEY_GOAL_ACTIVITIES - actCounted;
    const volLeft = JOURNEY_GOAL_VOLUNTEERING - volCounted;
    const eligibility = getHackathonEligibility(act, vol);
    const toHackathon = eligibility.missingTotal;
    const hackathonUnlocked = eligibility.ok;
    const finished = total >= JOURNEY_GOAL_TOTAL;
    const realTotal = act + vol;
    const progres = total / JOURNEY_GOAL_TOTAL;
    sumar.innerHTML = `
        <svg class="rasarit" viewBox="0 0 200 150" aria-hidden="true">
            <g transform="translate(134 ${113 - progres * 48})" fill="#ffda54" stroke="#ffda54" stroke-width="4" stroke-linecap="round">
                <circle r="39"/>
                ${Array.from({length: 16}, (_, i) => `<path transform="rotate(${i * 22.5})" d="M0 -51v-8"/>`).join('')}
            </g>
            <path fill="#218465" d="M0 138Q90 62 200 97V150H0Z"/>
            <path fill="#11644e" d="M0 150Q102 149 200 82V150Z"/>
        </svg>
        <span class="impact-label">Impactul tău</span>
        <strong class="impact-total">${formatHours(realTotal)} <span>${realTotal === 1 ? 'oră aprobată' : 'ore aprobate'}</span></strong>
        <span class="sumar-linie">Obiectiv <strong>${formatHours(total)} / ${JOURNEY_GOAL_TOTAL} ore</strong></span>
        <span class="sumar-bara"><span style="width:${pct(total)}"></span></span>
        <span class="sumar-ore">Activități ${formatHours(act)} · Voluntariat ${formatHours(vol)}${pending ? ' · ' + formatHours(pending) + ' în așteptare' : ''}</span>`;
    const session = getNextHackathonSession();
    const hackHours = typeof hackathonOreMele !== 'undefined' ? Number(hackathonOreMele || 0) : 0;
    const certificate = typeof certificatulMeu !== 'undefined' ? certificatulMeu : null;
    const hackathonDone = hackHours >= JOURNEY_HACKATHON_MIN_HOURS;

    const check = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>';
    const lock = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';

    const steps = [
        {
            title: 'Activități',
            meta: actLeft <= 0 ? `${formatHours(act)} ore · gata!` : `${formatHours(act)} din ${JOURNEY_GOAL_ACTIVITIES} ore`,
            state: actLeft <= 0 ? 'done' : 'current'
        },
        {
            title: 'Voluntariat',
            meta: volLeft <= 0 ? `${formatHours(vol)} ore · gata!` : `${formatHours(vol)} din ${JOURNEY_GOAL_VOLUNTEERING} ore`,
            state: volLeft <= 0 ? 'done' : 'current'
        },
        {
            title: 'Hackathon',
            meta: hackathonDone
                ? `${formatHours(hackHours)} ore · gata!`
                : hackathonUnlocked
                    ? `Poți intra · sesiunea: ${session.label}`
                    : eligibility.missingTotal === 0
                        ? `Îți mai trebuie ${formatHours(eligibility.missingVol)} ore de voluntariat`
                        : `De la ${JOURNEY_HACKATHON_UNLOCK} de ore, din care ${JOURNEY_HACKATHON_MIN_VOLUNTEERING} de voluntariat`,
            state: hackathonDone ? 'done' : hackathonUnlocked ? 'current' : 'locked'
        },
        {
            title: 'Certificat',
            meta: certificate
                ? `Emis pe ${formatShortDate(certificate.data_emiterii)}`
                : finished ? 'Fondatorii îl pregătesc' : `La ${JOURNEY_GOAL_TOTAL} de ore`,
            state: certificate ? 'done' : finished ? 'current' : 'locked'
        }
    ];

    const dupaCertificat = (hackathonUnlocked && !hackathonDone
        ? ` Poți intra oricând la hackathon, și peste ${JOURNEY_GOAL_TOTAL} de ore: următoarea sesiune e <strong>${session.label}</strong>.`
        : '') + ' Rămâi în asociație cât vrei: orele noi se adaugă în continuare.';

    let next;
    if (certificate) {
        next = {
            text: '<strong>Felicitări!</strong> Certificatul tău a fost emis.' + dupaCertificat,
            button: hackathonUnlocked && !hackathonDone ? 'Mergi la hackathon' : 'Vezi activitățile',
            tab: hackathonUnlocked && !hackathonDone ? 'hackathon' : 'current-activities'
        };
    } else if (finished) {
        next = {
            text: `<strong>Felicitări!</strong> Ai strâns cele ${JOURNEY_GOAL_TOTAL} de ore. Fondatorii îți pregătesc certificatul.` + dupaCertificat,
            button: hackathonUnlocked && !hackathonDone ? 'Mergi la hackathon' : 'Vezi activitățile',
            tab: hackathonUnlocked && !hackathonDone ? 'hackathon' : 'current-activities'
        };
    } else if (hackathonUnlocked) {
        next = {
            text: `<strong>Poți intra la hackathon!</strong> Următoarea sesiune: <strong>${session.label}</strong>. Hackathonul durează ${JOURNEY_HACKATHON_MIN_HOURS}–${JOURNEY_HACKATHON_MAX_HOURS} de ore, facilitezi activități pentru alți copii, iar orele se adaugă la activități.`
                + (volLeft > 0 ? ` Nu uita de cele ${formatHours(volLeft)} ore de voluntariat.` : '')
        };
        next.button = 'Mergi la hackathon';
        next.tab = 'hackathon';
    } else {
        const nearSessionNote = toHackathon <= 15
            ? ` Următoarea sesiune de hackathon: ${session.label}.`
            : '';
        let hackText;
        if (eligibility.missingTotal === 0) {
            hackText = `<strong>Următorul pas:</strong> ai destule ore, dar ca să intri la hackathon îți mai trebuie <strong>${formatHours(eligibility.missingVol)} ore de voluntariat</strong> (minim ${JOURNEY_HACKATHON_MIN_VOLUNTEERING}).`;
        } else {
            hackText = `<strong>Următorul pas:</strong> mai ai ${formatHours(toHackathon)} ore până la ${JOURNEY_HACKATHON_UNLOCK}, de la care poți intra la hackathon`
                + (eligibility.missingVol > 0
                    ? `; din ele, minim ${formatHours(eligibility.missingVol)} trebuie să fie de voluntariat.`
                    : '.');
        }
        next = {
            text: hackText + nearSessionNote,
            button: eligibility.missingTotal === 0 ? 'Adaugă voluntariat' : 'Vezi activitățile',
            tab: 'current-activities'
        };
    }
    if (pending > 0) {
        next.text += ` <span style="opacity:.85">(${formatHours(pending)} ore așteaptă aprobarea.)</span>`;
    }

    const user = getCurrentUser();
    const name = getUserDisplayName(user);

    host.innerHTML = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}!</div>
                <h2 class="journey-title">Parcursul tău spre certificat</h2>
            </div>
            <div class="journey-total">
                <div class="journey-total-value">${formatHours(realTotal)}<span>${realTotal >= JOURNEY_GOAL_TOTAL ? ' ore' : ` / ${JOURNEY_GOAL_TOTAL} ore`}</span></div>
                <div class="journey-total-label">ore aprobate</div>
            </div>
        </div>

        <div class="journey-bar-wrap">
            <div class="journey-bar" role="progressbar" aria-valuemin="0" aria-valuemax="${JOURNEY_GOAL_TOTAL}" aria-valuenow="${total}" aria-label="Ore aprobate din ${JOURNEY_GOAL_TOTAL}">
                <div class="journey-hack-zone${hackathonUnlocked ? ' is-unlocked' : ''}" style="left:${pct(JOURNEY_HACKATHON_UNLOCK)}; width:${pct(JOURNEY_GOAL_TOTAL - JOURNEY_HACKATHON_UNLOCK)}"></div>
                <div class="journey-seg journey-seg--act" style="width:${pct(actCounted)}"></div>
                <div class="journey-seg journey-seg--vol" style="width:${pct(volCounted)}"></div>
                <div class="journey-seg journey-seg--pending" style="width:${pct(pendingShown)}"></div>
                <div class="journey-marker" style="left:${pct(JOURNEY_HACKATHON_UNLOCK)}" title="Hackathon"></div>
            </div>
            <div class="journey-scale" aria-hidden="true">
                <span style="left:0">0</span>
                <span style="left:${pct(JOURNEY_HACKATHON_UNLOCK)}">~${JOURNEY_HACKATHON_UNLOCK}<em> · Hackathon</em></span>
                <span style="left:100%">${JOURNEY_GOAL_TOTAL}<em> · Certificat</em></span>
            </div>
        </div>

        <div class="journey-legend">
            <span><i style="background:#fff"></i>Activități</span>
            <span><i style="background:var(--sun)"></i>Voluntariat</span>
            <span><i style="background:rgba(255,255,255,.4)"></i>În așteptare</span>
            <span><i style="background:transparent; outline:1.5px dashed rgba(255,255,255,.8); outline-offset:-1.5px"></i>Hackathon: de la ${JOURNEY_HACKATHON_UNLOCK} de ore, fără limită de sus (martie / septembrie)</span>
        </div>

        <ol class="journey-steps">
            ${steps.map((st, i) => `
                <li class="journey-step journey-step--${st.state}">
                    <span class="journey-step-icon">${st.state === 'done' ? check : st.state === 'locked' ? lock : i + 1}</span>
                    <div class="journey-step-body">
                        <div class="journey-step-title">${st.title}</div>
                        <div class="journey-step-meta">${st.meta}</div>
                    </div>
                </li>
            `).join('')}
        </ol>

        <div class="journey-next">
            <span>${next.text}</span>
            ${next.button ? `<button type="button" class="journey-next-btn" id="journey-next-btn">${next.button}</button>` : ''}
        </div>
    `;

    const btn = document.getElementById('journey-next-btn');
    if (btn) {
        btn.addEventListener('click', () => {
            goToTab(next.tab);
            if (next.focus) {
                const el = document.getElementById(next.focus);
                if (el) setTimeout(() => el.scrollIntoView({ behavior: 'smooth', block: 'center' }), 150);
            }
        });
    }
}
