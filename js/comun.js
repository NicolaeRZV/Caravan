let currentActivities = [];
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
let checklistCompletionCounts = {};
let activeParticipantsActivity = null;
let currentVolunteerHoursApproved = 0;
let currentVolunteerHoursPending = 0;
let currentVolunteerHoursApprovedV2 = 0;
let currentVolunteerHoursPendingV2 = 0;
let pendingParticipationsForOwner = [];
let pendingPresenceApprovalsForIncharge = [];

let activityOrganiserSelectedEmail = '';
let activityInchargeSelectedEmail = '';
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
const PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK = "OrganiserApproved";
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
