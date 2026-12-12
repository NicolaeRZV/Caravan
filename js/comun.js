let currentActivities = [];
let myActivities = [];
let selectedActivityForJoin = null;
let joinedActivityIds = [];
let userPrivilegii = null;
let isOwner = false;
let isFacilitator = false;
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
    'STEAM',
    'DIY',
    'Activism civic',
    'Fun',
    'Minte sanatoasa',
    'Book Club'
];

const ACTIVITY_DEPARTMENT_COLUMN = 'Departament';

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

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
