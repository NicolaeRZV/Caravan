let currentActivities = [];
let activitatiEroare = false;
let myActivities = [];
let selectedActivityForJoin = null;
let joinedActivityIds = [];
let userPrivilegii = null;
let isOwner = false;
let isFacilitator = false;
// Departamentele omului logat și cele la care e șef (le pune fondatorul).
let myDepartments = [];
let myChiefDepartments = [];
let allVolunteers = [];
let ownerVolunteersReady = false;
let ownerVolunteersFailed = false;
let availableVolunteerRanks = [];
let checklistActivities = [];
let activeParticipantsActivity = null;
let currentVolunteerHoursApproved = 0;
let currentVolunteerHoursPending = 0;
let currentVolunteerHoursApprovedV2 = 0;
let currentVolunteerHoursPendingV2 = 0;
let pendingParticipationsForOwner = null;
let pendingPresenceApprovalsForIncharge = [];

let activitySelectedParticipantEmails = [];
let quickJoinActivityRef = null;

const DEPARTAMENT_OPTIONS = [
    'DIY',
    'Fun',
    'STEAM',
    'Activism civic',
    'Book Club',
    'Cooking'
];

const ACTIVITY_DEPARTMENT_COLUMN = 'Departament';

const DEPARTAMENT_REDENUMIRI = {
    'Activitati ciclism': 'Activism civic',
    'Minte sanatoasa': 'Cooking',
    'Minte sănătoasă': 'Cooking',
    'Bookclub': 'Book Club',
    'FUN': 'Fun'
};
function normalizeDepartament(d) {
    const v = String(d == null ? '' : d).trim();
    return DEPARTAMENT_REDENUMIRI[v] || v;
}

function parseActivityDepartments(raw) {
    if (raw == null || raw === '') return [];
    return String(raw)
        .split(',')
        .map(s => normalizeDepartament(s))
        .filter(Boolean)
        .filter(d => DEPARTAMENT_OPTIONS.includes(d));
}

// Lista de departamente a unui om (Voluntari."Departament" / "DepartamenteSef").
function parseDepartmentList(raw) {
    return [...new Set(parseActivityDepartments(raw))];
}

// Doar rangul Facilitator are departament. Rolul în departament (membru / șef)
// se pune tot doar la facilitatori. Ownerii sunt separați și nu primesc unul.
// Denumirea din interfață, fără schimbarea valorii folosite pentru permisiuni.
function etichetaRang(rang) {
    return rang === 'Owner' ? 'Fondator' : rang;
}

function persoanaAreDepartament(rank) {
    return String(rank || '').trim().toLowerCase() === 'facilitator';
}

// Facilitator șef pe cel puțin un departament.
function isDeptChief() {
    return isFacilitator && myChiefDepartments.length > 0;
}

// Cine poate adăuga activități în calendar: fondatorii și șefii de departament.
function canCreateActivities() {
    return isOwner || isDeptChief();
}

// Departamentele în care poate pune activități cel logat.
function departmentsICanOrganize() {
    return isOwner ? DEPARTAMENT_OPTIONS.slice() : myChiefDepartments.slice();
}

// Șeful poate modifica sau șterge activitățile din departamentul lui.
function isChiefOfActivity(activity) {
    if (!isDeptChief() || !activity) return false;
    return (activity.departments || []).some(d => myChiefDepartments.includes(d));
}

// Facilitatorii pe fiecare departament: câți sunt și cine e șef.
function facilitatorsByDepartment(rows) {
    const map = new Map(DEPARTAMENT_OPTIONS.map(d => [d, { dep: d, nr: 0, sefi: [] }]));
    (rows || []).forEach(v => {
        if (!persoanaAreDepartament(v.Privilegii)) return;
        const sefi = parseDepartmentList(v.DepartamenteSef);
        parseDepartmentList(v.Departament).forEach(d => {
            const e = map.get(d);
            if (!e) return;
            e.nr += 1;
            if (sefi.includes(d)) e.sefi.push(String(v.NumeComplet || v.Email || '').trim());
        });
    });
    return Array.from(map.values());
}

function departmentsToStorageString(arr) {
    const uniq = [...new Set((arr || []).filter(d => DEPARTAMENT_OPTIONS.includes(d)))];
    return uniq.length ? uniq.join(', ') : null;
}

function departmentToSlug(d) {
    return String(d || '')
        .trim()
        .toLowerCase()
        .replace(/\s+/g, '-')
        .replace(/[^a-z0-9-]/g, '');
}

function getActivityCardClassName(activity) {
    const parts = ['activity-card'];
    if (activity.isChecklistSpecial) parts.push('activity-card-special');
    const depts = activity.departments || [];
    if (!depts.length) {
        parts.push('activity-card-dept-none');
    } else if (depts.length === 1) {
        parts.push(`activity-card-dept-${departmentToSlug(depts[0])}`);
    } else {
        parts.push('activity-card-dept-multi');
    }
    return parts.join(' ');
}

function renderActivityDepartmentBadgesHtml(activity) {
    const depts = activity.departments || [];
    if (!depts.length) return '';
    return `<div class="activity-dept-badges">${depts.map(d => {
        const slug = departmentToSlug(d);
        return `<span class="activity-dept-badge activity-dept-badge--${slug}">${escapeHtml(d)}</span>`;
    }).join('')}</div>`;
}

const SUPABASE_ACTIVITY_TABLE = "Activitati";
const SUPABASE_VOLUNTEER_TABLE = "Voluntari";
const SUPABASE_CHECKLIST_TABLE = "ChecklistACTIVITYS";
const SUPABASE_PARTICIPATION_TABLE = "Participari";
const PARTICIPATION_ORGANISER_COLUMN = "Organiser";
const PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY = "Organiser Aproved";
const CHECKLIST_NAME_COLUMN = "CHECKLISTactivitate NAME";
const CHECKLIST_FINISHED_COLUMN = "Finisshed list";
const CHECKLIST_IN_PROGRESS_COLUMN = "In progress";
const CHECKLIST_REQUIRED_2_COLUMN = "Required 2";
const ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN = "SpecialChecklistName";
const ACTIVITY_INCHARGE_COLUMN = "Responsabil";
const ACTIVITY_FACILITATOR_COLUMN = "FacilitatorEmail";

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('ro-RO', { year: 'numeric', month: 'long', day: 'numeric' });
}

// Data de azi după ora locală (România), nu după ora universală.
function ziuaDeAzi() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function escapeHtml(text) {
    return String(text == null ? '' : text)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const ICONITE = {
    data: '<rect x="3.5" y="5" width="17" height="15.5" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    ora: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    loc: '<path d="M12 21s-6.5-5.8-6.5-10.5a6.5 6.5 0 0 1 13 0C18.5 15.2 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.3"/>',
    persoana: '<circle cx="12" cy="8" r="3.8"/><path d="M4.5 20.5c.6-3.9 3.7-6.3 7.5-6.3s6.9 2.4 7.5 6.3"/>',
    grup: '<circle cx="9" cy="8.5" r="3.3"/><path d="M3 20c.5-3.4 2.9-5.6 6-5.6s5.5 2.2 6 5.6"/><path d="M15.5 5.4a3.3 3.3 0 0 1 0 6.3M17.6 14.7c1.9.7 3.1 2.6 3.4 5.3"/>',
    telefon: '<path d="M6.5 3.5h3l1.6 4.4-2 1.3a11.5 11.5 0 0 0 5.7 5.7l1.3-2 4.4 1.6v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2z"/>',
    inima: '<path d="M12 19.5s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 7.6a3.9 3.9 0 0 1 7 2.3c0 5.2-7 9.6-7 9.6z"/>',
    steag: '<path d="M6 21V4M6 4.5h10.5l-2.2 4 2.2 4H6"/>',
    diploma: '<circle cx="12" cy="9" r="5"/><path d="M9.3 13.3 8.3 21l3.7-2 3.7 2-1-7.7"/>',
    anunt: '<path d="M4 10.2v3.6h3l7 4.2V6L7 10.2H4z"/><path d="M17.5 9.2a3.8 3.8 0 0 1 0 5.6"/>'
};

function iconita(nume, clasa = '') {
    const desen = ICONITE[nume];
    if (!desen) return '';
    return `<svg class="iconita${clasa ? ` ${clasa}` : ''}" viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${desen}</svg>`;
}

// Ordinea stabilă păstrează și actualizările primite în același moment.
async function incarcaDupaData(tabel, coloane) {
    const lista = [];
    const limita = 500;
    while (true) {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${tabel}?select=${coloane}&order=creat_la.desc,id.desc&limit=${limita}&offset=${lista.length}`);
        if (!res.ok) throw Object.assign(new Error('Nu s-a încărcat ' + tabel), { status: res.status });
        const pagina = await res.json();
        lista.push(...pagina);
        if (pagina.length < limita) return lista;
    }
}
