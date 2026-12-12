// =====================================================================
//  Lucruri folosite peste tot: datele ținute în memorie, numele tabelelor și coloanelor din Supabase,
//  departamentele, fereastra „Se încarcă…” și funcții mici (formatDate, escapeHtml).
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

// Date în memorie (activitățile vin din Supabase; cotizația e în cotizatie.js)
let currentActivities = [];
let myActivities = [];
let selectedActivityForJoin = null;
let joinedActivityIds = []; // Track which activity IDs the user has joined
let userPrivilegii = null; // Rank from Voluntari (Privilegii column)
let isOwner = false; // true when Privilegii === "Owner"
let isFacilitator = false; // true when Privilegii === "Facilitator" (a terminat programul, organizează activități)
let allVolunteers = []; // Loaded only for Owner in stats tab
let ownerVolunteersReady = false; // true after a successful owner fetch of Voluntari
let ownerVolunteersFailed = false;
let availableVolunteerRanks = []; // All known rank values for owner UI
let checklistActivities = []; // Activities from ChecklistACTIVITYS table
let checklistCompletionCounts = {}; // email -> how many checklist activities are finished
let activeParticipantsActivity = null; // Activity currently shown in Participants modal (for force-add)
let currentVolunteerHoursApproved = 0;
let currentVolunteerHoursPending = 0;
let currentVolunteerHoursApprovedV2 = 0; // Voluntariat Intern/Extern approved
let currentVolunteerHoursPendingV2 = 0; // Voluntariat Intern/Extern pending
let pendingParticipationsForOwner = []; // Owner-only: per-activity pending hours records
let pendingPresenceApprovalsForIncharge = []; // rows from Participari awaiting organiser decision

// Activity modal: organiser + participants selected from Voluntari pool
let activityOrganiserSelectedEmail = '';
let activityInchargeSelectedEmail = '';
let activitySelectedParticipantEmails = []; // array of lowercased emails
let quickJoinActivityRef = null; // activity opened from "Join" on Current Activities card

const DEPARTAMENT_OPTIONS = [
    'STEAM',
    'DIY',
    'Activism civic',
    'Fun',
    'Minte sanatoasa',
    'Book Club'
];

// Activitati table: comma-separated department names (same list as Voluntari)
const ACTIVITY_DEPARTMENT_COLUMN = 'Departament';

// Departamente cu nume vechi, citite sub numele nou.
const DEPARTAMENT_REDENUMIRI = {
    'Activitati ciclism': 'Activism civic'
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

// Global loading overlay helpers
function showLoading(message) {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.classList.add('active');
    const textEl = overlay.querySelector('.loading-text');
    if (textEl && message) {
        textEl.textContent = message;
    }
}

function hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.classList.remove('active');
}

// Configurarea Supabase (URL, cheie, sesiune) e în supabase-api.js; toate cererile trec prin supaFetch().
// IMPORTANT: table name must match exactly what exists in Supabase (case-sensitive)
const SUPABASE_ACTIVITY_TABLE = "Activitati";
const SUPABASE_VOLUNTEER_TABLE = "Voluntari";
const SUPABASE_CHECKLIST_TABLE = "ChecklistACTIVITYS";
// New: per-activity participation approvals (create this table in Supabase)
const SUPABASE_PARTICIPATION_TABLE = "Participari";
const PARTICIPATION_ORGANISER_COLUMN = "Organiser";
const PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY = "Organiser Aproved";
const PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK = "OrganiserApproved";
// Column names for checklist table (must match Supabase exactly)
const CHECKLIST_NAME_COLUMN = "CHECKLISTactivitate NAME";
const CHECKLIST_FINISHED_COLUMN = "Finisshed list";
const CHECKLIST_IN_PROGRESS_COLUMN = "In progress";
const CHECKLIST_REQUIRED_2_COLUMN = "Required 2";
// Extra column in Activitati to remember which checklist task this activity belongs to
// You need to create this text column in Supabase table "Activitati".
const ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN = "SpecialChecklistName";
const ACTIVITY_INCHARGE_COLUMN = "Responsabil";
// Emailul facilitatorului care conduce activitatea (supabase/facilitatori-activitati.sql).
const ACTIVITY_FACILITATOR_COLUMN = "FacilitatorEmail";

// Utility functions
function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString('ro-RO', { year: 'numeric', month: 'long', day: 'numeric' });
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
