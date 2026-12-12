// =====================================================================
//  Parcursul spre certificat (120 de ore), regula de intrare la hackathon și ce văd
//  fondatorii și facilitatorii în locul parcursului.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

// La Owner nu contează orele proprii: ascundem formularul de ore și cardurile „Orele mele”.
// Parcursul spre certificat e înlocuit, în același loc, de situația asociației (numere, fără nume).
// Se reaplică la fiecare render, ca să rămână ascuns și după reîncărcarea datelor.
// Tab-ul Voluntari, aprobările și orele celorlalți rămân vizibile.
function applyPersonalProgressVisibility() {
    document.querySelectorAll('.personal-progress').forEach(el => {
        el.style.display = isOwner ? 'none' : '';
    });
}

// =====================================================================
// Parcursul elevului (regulile AUSF, confirmate de asociație):
//   • certificat la 120 de ore = 100 de ore de activități + 20 de ore de voluntariat;
//   • hackathonul e ultima parte a formării: se intră de la 90 de ore aprobate în total,
//     DIN CARE minim 20 de ore de voluntariat (ex. 70 + 20 da; 100 + 10 nu),
//     și durează 20–30 de ore, care se adaugă la orele de ACTIVITĂȚI (din cele 100);
//   • hackathon doar de 2 ori pe an: la începutul primăverii și al toamnei.
// Orele de hackathon nu au încă evidență separată (vine în Etapa 3).
// =====================================================================
const JOURNEY_GOAL_TOTAL = 120;
const JOURNEY_GOAL_VOLUNTEERING = 20;
const JOURNEY_GOAL_ACTIVITIES = JOURNEY_GOAL_TOTAL - JOURNEY_GOAL_VOLUNTEERING; // 100
const JOURNEY_HACKATHON_UNLOCK = 90;
const JOURNEY_HACKATHON_MIN_VOLUNTEERING = 20;

// Cine poate intra la hackathon: 90 de ore aprobate în total, din care minim 20 de voluntariat.
// Aceeași regulă e verificată și în Supabase (supabase/ore-calculate.sql).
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
const HACKATHON_SESSION_MONTHS = [2, 8]; // martie, septembrie (lunile încep de la 0)

const RO_MONTHS = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie',
    'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];

// Următoarea sesiune de hackathon (început de martie sau de septembrie).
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

// În locul parcursului spre certificat: cifre despre asociație, fără nume, emailuri sau telefoane.
// Datele vin din allVolunteers, deja încărcat de loadAllVolunteersForOwner.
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
    const hasDepartment = rows.some(v => Object.prototype.hasOwnProperty.call(v, 'Departament'));
    const deptCounts = new Map();

    rows.forEach(v => {
        const pendingRow = Number(v.OreNeaprobate || 0) + Number(v.OreNeaprobateV2 || 0);
        approvedAct += Number(v.OreVoluntariat || 0);
        approvedVol += Number(v.OreAprobateV2 || 0);
        pendingAct += Number(v.OreNeaprobate || 0);
        pendingVol += Number(v.OreNeaprobateV2 || 0);
        if (pendingRow > 0) peopleWithPending += 1;
        if (!hasDepartment) return;
        const dep = String(v.Departament || '').trim() || 'Fără departament';
        deptCounts.set(dep, (deptCounts.get(dep) || 0) + 1);
    });

    const departments = Array.from(deptCounts.entries()).sort((a, b) => {
        const aNone = a[0] === 'Fără departament';
        const bNone = b[0] === 'Fără departament';
        if (aNone !== bNone) return aNone ? 1 : -1;
        const ia = DEPARTAMENT_OPTIONS.indexOf(a[0]);
        const ib = DEPARTAMENT_OPTIONS.indexOf(b[0]);
        if (ia === -1 && ib === -1) return a[0].localeCompare(b[0], 'ro');
        if (ia === -1) return 1;
        if (ib === -1) return -1;
        return ia - ib;
    });

    const deptCards = departments.map(([dep, count]) => {
        const label = count === 1 ? '1 persoană' : `${count} persoane`;
        return `
            <li class="journey-step">
                <div class="journey-step-body">
                    <div class="journey-step-title">${escapeHtml(dep)}</div>
                    <div class="journey-step-meta">${label}</div>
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
        ${hasDepartment ? `
            <h3 class="journey-kicker">Pe departamente</h3>
            <ul class="journey-people">${deptCards}</ul>
        ` : ''}
    `;
}

// Facilitatorii au terminat programul: în locul parcursului văd activitățile pe care le conduc.
function renderFacilitatorOverview(host) {
    host.style.display = '';
    host.setAttribute('aria-label', 'Activitățile tale de facilitator');
    const user = getCurrentUser();
    const name = getUserDisplayName(user);
    const greeting = `Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}! 👋`;
    const today = new Date().toISOString().slice(0, 10);
    const mine = (currentActivities || []).filter(isMyFacilitatedActivity);
    const upcoming = mine.filter(a => String(a.date || '') >= today);
    const participants = upcoming.reduce((sum, a) => sum + Number(a.participantsCount || 0), 0);
    const next = upcoming.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];

    host.innerHTML = `
        <div class="journey-top">
            <div>
                <div class="journey-greeting">${greeting}</div>
                <h2 class="journey-title">Facilitator · programul terminat ✓</h2>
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
                : '<strong>Nu ai activități programate.</strong> Creează una, iar elevii se pot înscrie imediat.'}</span>
            <button type="button" class="journey-next-btn" id="journey-fac-add">Adaugă activitate →</button>
            <button type="button" class="journey-next-btn" id="journey-fac-part">Participanții mei →</button>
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

    if (isFacilitator) {
        renderFacilitatorOverview(host);
        return;
    }

    // Fondatorul vede situația asociației, nu parcursul personal.
    if (isOwner) {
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
    const session = getNextHackathonSession();
    // Din hackathon.js (dacă e încărcat): orele de hackathon finalizate și certificatul emis.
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

    let next;
    if (certificate) {
        next = {
            text: '<strong>Felicitări!</strong> Certificatul tău a fost emis. Îl primești de la fondatoare.',
            button: 'Detalii',
            tab: 'hackathon'
        };
    } else if (finished) {
        next = { text: `<strong>Felicitări!</strong> Ai strâns toate cele ${JOURNEY_GOAL_TOTAL} de ore. Fondatorii îți pregătesc certificatul.` };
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
            // Are destule ore în total, dar nu și cele 20 de voluntariat.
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
                <div class="journey-greeting">Salut${name && !name.includes('@') ? `, ${escapeHtml(name)}` : ''}! 👋</div>
                <h2 class="journey-title">Parcursul tău spre certificat</h2>
            </div>
            <div class="journey-total">
                <div class="journey-total-value">${formatHours(total)}<span> / ${JOURNEY_GOAL_TOTAL} ore</span></div>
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
            <span><i style="background:transparent; outline:1.5px dashed rgba(255,255,255,.8); outline-offset:-1.5px"></i>Zona de hackathon (martie / septembrie)</span>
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
            ${next.button ? `<button type="button" class="journey-next-btn" id="journey-next-btn">${next.button} →</button>` : ''}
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
