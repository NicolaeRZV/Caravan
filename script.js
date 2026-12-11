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


// Utilizatorul logat (din sesiunea salvată de supabase-api.js)
function getCurrentUser() {
    const session = readSession();
    return session && session.user ? session.user : null;
}

// Redirect to login page if not authenticated
function requireAuth() {
    const user = getCurrentUser();
    if (!user) {
        window.location.href = 'login.html';
        return null;
    }
    return user;
}

// Global logout handler (can be used from HTML onclick)
async function handleLogout() {
    localStorage.removeItem('ausf_joinedActivityIds');
    await apiSignOut();
    window.location.href = 'login.html';
}

// Expose logout globally for inline handlers
window.handleLogout = handleLogout;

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

// Fetch volunteer Privilegii (Rank) from Voluntari by email
async function fetchVolunteerPrivilegii(email) {
    if (!email) return null;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=Privilegii`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return null;
        const rows = await res.json();
        return rows.length > 0 && rows[0].Privilegii != null ? rows[0].Privilegii : null;
    } catch (err) {
        console.error('Error fetching Privilegii from Voluntari', err);
        return null;
    }
}

function getUserDisplayName(user) {
    const meta = (user && user.user_metadata) || {};
    return String(meta.name || meta.full_name || (user && user.email) || '').trim();
}

function getInitials(name) {
    const clean = String(name || '').replace(/@.*/, '').trim();
    if (!clean) return '?';
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : clean.slice(0, 2);
    return letters.toUpperCase();
}

// Setup header UI with user email and Rank from Privilegii
async function setupAuthUI(user) {
    const emailEl = document.getElementById('user-email');
    const rankEl = document.getElementById('user-rank');
    if (emailEl && user.email) {
        emailEl.textContent = user.email;
    }
    const displayName = getUserDisplayName(user);
    const nameEl = document.getElementById('user-name');
    if (nameEl) nameEl.textContent = displayName;
    const avatarEl = document.getElementById('user-avatar');
    if (avatarEl) avatarEl.textContent = getInitials(displayName);
    userPrivilegii = await fetchVolunteerPrivilegii(user?.email || '');
    isOwner = userPrivilegii === 'Owner';
    isFacilitator = !isOwner && (userPrivilegii || '').trim().toLowerCase() === 'facilitator';
    document.body.classList.toggle('is-owner', isOwner);
    document.body.classList.toggle('is-facilitator', isFacilitator);
    if (rankEl && userPrivilegii) {
        rankEl.textContent = userPrivilegii;
        rankEl.style.display = '';
    } else if (rankEl) {
        rankEl.style.display = 'none';
    }

    // Show owner-only UI elements and load global stats for owners
    document.querySelectorAll('.owner-only').forEach(el => {
        el.style.display = isOwner ? '' : 'none';
    });
    // Progresul personal (certificat, orele tale) nu e pentru fondatori
    applyPersonalProgressVisibility();
    if (isOwner) loadAllVolunteersForOwner();

    setupProfilePanel();
    await loadMyVolunteerProfile();
}

let profilePanelInitialized = false;

function setupProfilePanel() {
    if (profilePanelInitialized) return;
    const disp = document.getElementById('profile-disponibilitate');
    const dept = document.getElementById('profile-departament');
    const hint = document.getElementById('profile-save-hint');
    if (!disp || !dept) return;
    profilePanelInitialized = true;

    dept.innerHTML =
        '<option value="">— Alege —</option>' +
        DEPARTAMENT_OPTIONS.map(
            opt => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`
        ).join('');

    const showHint = (msg, isErr) => {
        if (!hint) return;
        hint.textContent = msg || '';
        hint.style.color = isErr ? '#c62828' : 'var(--gray)';
    };

    disp.addEventListener('change', async () => {
        showHint('Se salvează…');
        showLoading('Salvare…');
        try {
            const val = (disp.value || '').trim();
            await upsertVolunteerFieldsForCurrentUser({
                Disponibilitate: val || null
            });
            await loadMyVolunteerProfile();
            showHint('Disponibilitate salvată.');
        } catch (e) {
            showHint('Nu s-a putut salva. Încearcă din nou.', true);
        } finally {
            hideLoading();
        }
    });

    dept.addEventListener('change', async () => {
        if ((userPrivilegii || '').trim() === 'Voluntar') return;
        showHint('Se salvează…');
        showLoading('Salvare…');
        try {
            const val = (dept.value || '').trim();
            await upsertVolunteerFieldsForCurrentUser({
                Departament: val || null
            });
            await loadMyVolunteerProfile();
            showHint('Departament salvat.');
        } catch (e) {
            showHint('Nu s-a putut salva. Încearcă din nou.', true);
        } finally {
            hideLoading();
        }
    });
}

async function loadMyVolunteerProfile() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    const disp = document.getElementById('profile-disponibilitate');
    const deptWrap = document.getElementById('profile-departament-wrap');
    const dept = document.getElementById('profile-departament');

    try {
        const res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=Disponibilitate,Departament,Privilegii`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            }
        );
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        const rank = ((row && row.Privilegii) ? row.Privilegii : userPrivilegii || '').trim();

        if (disp) {
            const d = (row && row.Disponibilitate) ? String(row.Disponibilitate).trim() : '';
            disp.value = d === 'Dimineata' || d === 'Seara' ? d : '';
        }
        if (dept && deptWrap) {
            const showDept = rank && rank !== 'Voluntar';
            deptWrap.style.display = showDept ? '' : 'none';
            if (showDept) {
                const depVal = normalizeDepartament(row && row.Departament);
                dept.value = DEPARTAMENT_OPTIONS.includes(depVal) ? depVal : '';
            }
        }
    } catch (err) {
        console.error('Error loading volunteer profile', err);
    }
}

// Initialize
document.addEventListener('DOMContentLoaded', async () => {
    const user = requireAuth();
    if (!user) return;

    await setupAuthUI(user);

    await loadData();
    await loadPendingPresenceApprovalsForCurrentUser();
    setupTabs();
    setupForms();
    renderAll();
    setDefaultDate();
    if (typeof initCotizatie === 'function') await initCotizatie();
    if (typeof initHackathon === 'function') await initHackathon();
    if (typeof initNotite === 'function') await initNotite();
    if (typeof initSituatie === 'function') await initSituatie();
});

// Încarcă activitățile și checklistul din Supabase (cotizația se încarcă în cotizatie.js)
async function loadData() {
    // Load joined activity IDs from localStorage
    const savedJoinedIds = localStorage.getItem('ausf_joinedActivityIds');
    if (savedJoinedIds) joinedActivityIds = JSON.parse(savedJoinedIds);

    // Load activities from Supabase
    await loadActivitiesFromSupabase();

    // Load checklist activities from Supabase
    await loadChecklistFromSupabase();
    
    // Re-render with Supabase data
    renderAll();

    // Update owner stats with latest checklist completion counts
    if (isOwner) {
        renderVolunteerStats();
    }

    // Load current volunteer hours (approved + pending)
    await loadCurrentVolunteerHoursFromSupabase();

    await loadMyVolunteerProfile();
}

// Load hosted activities from Supabase
async function loadActivitiesFromSupabase() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?select=*`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase fetch failed', res.status, text);
            currentActivities = [];
            return;
        }

        const rows = await res.json();
        if (rows && rows.length > 0) {
            activityInchargeColumnAvailable = Object.prototype.hasOwnProperty.call(rows[0], ACTIVITY_INCHARGE_COLUMN);
        }

        // Map Supabase rows back into our in-memory format
        currentActivities = rows.map(row => {
            const participantsText = row.Participanti || '';
            const participantList = participantsText
                ? participantsText.split(',').map(p => p.trim()).filter(Boolean)
                : [];
            const deptRaw = row[ACTIVITY_DEPARTMENT_COLUMN] != null ? row[ACTIVITY_DEPARTMENT_COLUMN] : '';
            const departments = parseActivityDepartments(deptRaw);

            return {
                id: row.id || Date.now(),
                name: row.Nume || '',
                description: row.Descriere || '',
                date: row.Data || new Date().toISOString().split('T')[0],
                hours: parseFloat(row.Ore) || 0,
                organiser: row.Organizatori || '',
                facilitatorEmail: String(row[ACTIVITY_FACILITATOR_COLUMN] || '').trim().toLowerCase(),
                incharge: row[ACTIVITY_INCHARGE_COLUMN] || row.Organizatori || '',
                inchargeEmail: '',
                location: row.Locatie || '',
                timeInterval: row["Ora Organizarii"] || '', // Time interval when activity is hosted
                specialChecklistName: row[ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN] || '',
                isChecklistSpecial: !!row[ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN],
                supabase_id: row.id,
                participantsText,
                participantsCount: new Set(participantList).size,
                departments,
                departmentsText: departmentsToStorageString(departments)
            };
        });
        
        // Rebuild myActivities after loading currentActivities
        buildMyActivities();
    } catch (err) {
        console.error('Error loading activities from Supabase', err);
        currentActivities = [];
    }
}

// Build myActivities from currentActivities based on joined IDs
function buildMyActivities() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    const legacyName =
        (user && user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name))
            ? String(user.user_metadata.name || user.user_metadata.full_name).trim().toLowerCase()
            : '';
    if (!email) {
        myActivities = [];
        return;
    }

    myActivities = currentActivities
        .filter(activity => {
            const list = (activity.participantsText || '')
                .split(',')
                .map(x => x.trim())
                .filter(Boolean)
                .map(x => x.toLowerCase());
            return list.includes(email) || (legacyName ? list.includes(legacyName) : false);
        })
        .map(activity => ({
            ...activity,
            my_activity_id: activity.supabase_id
        }));
}

// Salvează local ID-urile activităților la care e înscris utilizatorul
function saveData() {
    localStorage.setItem('ausf_joinedActivityIds', JSON.stringify(joinedActivityIds));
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

// Activitatea e condusă de mine, ca facilitator? (aceeași regulă ca ausf_e_activitatea_mea din Supabase)
function isMyFacilitatedActivity(activity) {
    if (!isFacilitator || !activity) return false;
    const user = getCurrentUser();
    const email = (user?.email || '').trim().toLowerCase();
    const name = (getUserDisplayName(user) || '').trim().toLowerCase();
    const org = String(activity.organiser || '').trim().toLowerCase();
    return (!!email && (activity.facilitatorEmail === email || org === email))
        || (!!name && !name.includes('@') && org === name);
}
let activityInchargeColumnAvailable = false; // enable only when detected in loaded rows
let activityFacilitatorColumnAvailable = null; // null = încercăm; false = coloana nu există încă
let editingActivityId = null; // id-ul activității modificate (null = activitate nouă)

async function resolveVolunteerEmail(identifier) {
    const raw = String(identifier || '').trim();
    if (!raw) return '';
    if (raw.includes('@')) return raw.toLowerCase();

    const cached = (allVolunteers || []).find(v =>
        String(v?.NumeComplet || '').trim().toLowerCase() === raw.toLowerCase()
    );
    if (cached?.Email) return String(cached.Email).trim().toLowerCase();

    // Funcția de pe server (din supabase/rls.sql) întoarce doar emailul, fără alte date personale.
    try {
        const rpcRes = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_email_by_name`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ p_name: raw })
        });
        if (rpcRes.ok) {
            const email = await rpcRes.json();
            if (email) return String(email).trim().toLowerCase();
        }
    } catch (e) {
        // funcția nu există încă: continuăm cu metoda veche
    }

    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=Email&NumeComplet=eq.${encodeURIComponent(raw)}&limit=1`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return '';
        const rows = await res.json();
        const email = rows?.[0]?.Email;
        return email ? String(email).trim().toLowerCase() : '';
    } catch (e) {
        console.error('Error resolving volunteer email', e);
        return '';
    }
}

// Load checklist activities from Supabase (ChecklistACTIVITYS)
async function loadChecklistFromSupabase() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?select=*`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist fetch failed', res.status, text);
            checklistActivities = [];
            checklistCompletionCounts = {};
            return;
        }

        const rows = await res.json();
        const user = getCurrentUser();
        const userEmail = (user && user.email) ? user.email.toLowerCase() : null;

        checklistCompletionCounts = {};

        checklistActivities = rows.map(row => {
            const rawName = row[CHECKLIST_NAME_COLUMN] || '';
            const finishedRaw = row[CHECKLIST_FINISHED_COLUMN] || '';
            const inProgressRaw = row[CHECKLIST_IN_PROGRESS_COLUMN] || '';
            const required2 = row[CHECKLIST_REQUIRED_2_COLUMN] === true;

            const finishedList = finishedRaw
                ? finishedRaw.split(',').map(x => x.trim()).filter(Boolean)
                : [];
            const inProgressList = inProgressRaw
                ? inProgressRaw.split(',').map(x => x.trim()).filter(Boolean)
                : [];
            const finishedEmailsLower = finishedList.map(x => x.toLowerCase());
            const inProgressEmailsLower = inProgressList.map(x => x.toLowerCase());

            // Build global completion counts per email (only finished, not in-progress)
            finishedEmailsLower.forEach(email => {
                if (!email) return;
                if (!checklistCompletionCounts[email]) {
                    checklistCompletionCounts[email] = 0;
                }
                checklistCompletionCounts[email] += 1;
            });

            return {
                id: row.id,
                supabase_id: row.id,
                name: rawName,
                required2,
                finishedRaw,
                finishedList,
                inProgressRaw,
                inProgressList,
                finishedCount: finishedList.length,
                inProgressCount: inProgressList.length,
                isCompletedByCurrentUser: userEmail ? finishedEmailsLower.includes(userEmail) : false,
                isInProgressByCurrentUser: userEmail ? inProgressEmailsLower.includes(userEmail) : false,
            };
        });

        // Refresh searchable combobox
        setupChecklistSearchable();
    } catch (err) {
        console.error('Error loading checklist activities from Supabase', err);
        checklistActivities = [];
        checklistCompletionCounts = {};
        setupChecklistSearchable();
    }
}

// Searchable checklist combobox for linking activity to checklist task
let checklistSearchableInitialized = false;
function setupChecklistSearchable() {
    const searchInput = document.getElementById('activity-checklist-search');
    const valueInput = document.getElementById('activity-checklist-value');
    const dropdown = document.getElementById('activity-checklist-dropdown');
    const specialCheckbox = document.getElementById('activity-is-checklist-special');

    if (!searchInput || !valueInput || !dropdown) return;

    function renderDropdown(filter) {
        const items = checklistActivities || [];
        const term = (filter || '').toLowerCase().trim();
        const filtered = term
            ? items.filter(item => (item.name || '').toLowerCase().includes(term))
            : items;

        if (filtered.length === 0) {
            dropdown.innerHTML = '<div class="checklist-dropdown-empty">Nicio sarcină găsită</div>';
            return;
        }

        dropdown.innerHTML = filtered.map(item => `
            <div class="checklist-dropdown-item" data-value="${escapeHtml(item.name || '')}" data-id="${item.supabase_id || item.id}">
                ${escapeHtml(item.name || '')}${item.required2 ? ' <span style="font-size:0.75rem;color:var(--gray);">(necesită 2)</span>' : ''}
            </div>
        `).join('');

        dropdown.querySelectorAll('.checklist-dropdown-item').forEach(el => {
            el.addEventListener('click', () => {
                const val = el.getAttribute('data-value');
                searchInput.value = val;
                valueInput.value = val;
                dropdown.classList.remove('open');
                searchInput.blur();
            });
        });
    }

    if (!checklistSearchableInitialized) {
        checklistSearchableInitialized = true;
        searchInput.addEventListener('focus', () => {
            if (searchInput.disabled) return;
            renderDropdown(searchInput.value);
            dropdown.classList.add('open');
        });

        searchInput.addEventListener('input', () => {
            renderDropdown(searchInput.value);
            valueInput.value = searchInput.value;
            dropdown.classList.add('open');
        });

        searchInput.addEventListener('blur', () => {
            setTimeout(() => dropdown.classList.remove('open'), 150);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                dropdown.classList.remove('open');
                searchInput.blur();
            }
        });
    }

    // Sync disabled state and clear when checkbox toggles (runs every time)
    if (specialCheckbox) {
        searchInput.disabled = !specialCheckbox.checked;
        if (!specialCheckbox.checked) {
            searchInput.value = '';
            valueInput.value = '';
        }
    }
}

// Owner-only: searchable organiser + multi-participant picker for activity modal.
let activityVolunteerPickersInitialized = false;
function setupActivityVolunteerPickers() {
    if (activityVolunteerPickersInitialized) return;
    activityVolunteerPickersInitialized = true;

    const organiserInput = document.getElementById('activity-organiser');
    const organiserEmailInput = document.getElementById('activity-organiser-email');
    const organiserDropdown = document.getElementById('activity-organiser-dropdown');
    const inchargeInput = document.getElementById('activity-incharge');
    const inchargeEmailInput = document.getElementById('activity-incharge-email');
    const inchargeDropdown = document.getElementById('activity-incharge-dropdown');

    const participantSearch = document.getElementById('activity-participants-search');
    const participantsEmailsInput = document.getElementById('activity-participants-emails');
    const participantsDropdown = document.getElementById('activity-participants-dropdown');
    const selectedBox = document.getElementById('activity-participants-selected');

    if (!organiserInput || !organiserEmailInput || !organiserDropdown) return;
    if (!inchargeInput || !inchargeEmailInput || !inchargeDropdown) return;
    if (!participantSearch || !participantsEmailsInput || !participantsDropdown || !selectedBox) return;

    function normalizeEmail(email) {
        return (email || '').trim().toLowerCase();
    }

    function getVolunteerItems() {
        // allVolunteers is loaded for owner stats; if not loaded yet, it will be fetched on demand
        return (allVolunteers || [])
            .map(v => ({
                id: v.id,
                email: normalizeEmail(v.Email),
                name: (v.NumeComplet || '').trim(),
                rank: (v.Privilegii || '').trim(),
            }))
            .filter(v => v.email || v.name);
    }

    function renderVolunteerDropdown(dropdownEl, filter, onPick) {
        const items = getVolunteerItems();
        const term = (filter || '').toLowerCase().trim();
        const filtered = term
            ? items.filter(v =>
                (v.name || '').toLowerCase().includes(term) ||
                (v.email || '').toLowerCase().includes(term)
            )
            : items.slice(0, 40);

        const limited = filtered.slice(0, 40);
        if (limited.length === 0) {
            dropdownEl.innerHTML = '<div class="checklist-dropdown-empty">Niciun voluntar găsit</div>';
            return;
        }

        dropdownEl.innerHTML = limited.map(v => `
            <div class="checklist-dropdown-item" data-email="${escapeHtml(v.email)}" data-name="${escapeHtml(v.name)}">
                <div style="font-weight:600;">${escapeHtml(v.name || v.email)}</div>
                <div style="font-size:0.8rem;color:var(--gray);">${escapeHtml(v.email)}${v.rank ? ` · ${escapeHtml(v.rank)}` : ''}</div>
            </div>
        `).join('');

        dropdownEl.querySelectorAll('.checklist-dropdown-item').forEach(el => {
            el.addEventListener('click', () => {
                const email = normalizeEmail(el.getAttribute('data-email'));
                const name = (el.getAttribute('data-name') || '').trim();
                onPick({ email, name });
                dropdownEl.classList.remove('open');
            });
        });
    }

    function syncSelectedParticipantsUI() {
        const unique = Array.from(new Set(activitySelectedParticipantEmails.map(normalizeEmail))).filter(Boolean);
        activitySelectedParticipantEmails = unique;
        participantsEmailsInput.value = unique.join(',');
        if (unique.length === 0) {
            selectedBox.innerHTML = '<div class="checklist-dropdown-empty">Niciun participant adăugat</div>';
            return;
        }
        selectedBox.innerHTML = unique.map(email => `
            <div class="hours-item" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                <span class="hours-item-name" style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(email)}</span>
                <button type="button" class="volunteer-rank-add-btn" style="padding:6px 10px; background: rgba(244,67,54,0.12); border: 2px solid rgba(244,67,54,0.25);" data-remove="${escapeHtml(email)}">Scoate</button>
            </div>
        `).join('');
        selectedBox.querySelectorAll('button[data-remove]').forEach(btn => {
            btn.addEventListener('click', () => {
                const email = normalizeEmail(btn.getAttribute('data-remove'));
                activitySelectedParticipantEmails = activitySelectedParticipantEmails.filter(x => normalizeEmail(x) !== email);
                syncSelectedParticipantsUI();
            });
        });
    }

    organiserInput.addEventListener('focus', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        renderVolunteerDropdown(organiserDropdown, organiserInput.value, ({ email, name }) => {
            activityOrganiserSelectedEmail = email;
            organiserEmailInput.value = email;
            organiserInput.value = name || email;
            if (!inchargeEmailInput.value && !inchargeInput.value) {
                activityInchargeSelectedEmail = email;
                inchargeEmailInput.value = email;
                inchargeInput.value = name || email;
            }
        });
        organiserDropdown.classList.add('open');
    });

    organiserInput.addEventListener('input', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        // If user manually types, clear selected email until they pick again
        activityOrganiserSelectedEmail = '';
        organiserEmailInput.value = '';
        renderVolunteerDropdown(organiserDropdown, organiserInput.value, ({ email, name }) => {
            activityOrganiserSelectedEmail = email;
            organiserEmailInput.value = email;
            organiserInput.value = name || email;
        });
        organiserDropdown.classList.add('open');
    });

    organiserInput.addEventListener('blur', () => {
        setTimeout(() => organiserDropdown.classList.remove('open'), 150);
    });

    inchargeInput.addEventListener('focus', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        renderVolunteerDropdown(inchargeDropdown, inchargeInput.value, ({ email, name }) => {
            activityInchargeSelectedEmail = email;
            inchargeEmailInput.value = email;
            inchargeInput.value = name || email;
        });
        inchargeDropdown.classList.add('open');
    });

    inchargeInput.addEventListener('input', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        activityInchargeSelectedEmail = '';
        inchargeEmailInput.value = '';
        renderVolunteerDropdown(inchargeDropdown, inchargeInput.value, ({ email, name }) => {
            activityInchargeSelectedEmail = email;
            inchargeEmailInput.value = email;
            inchargeInput.value = name || email;
        });
        inchargeDropdown.classList.add('open');
    });

    inchargeInput.addEventListener('blur', () => {
        setTimeout(() => inchargeDropdown.classList.remove('open'), 150);
    });

    participantSearch.addEventListener('focus', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        renderVolunteerDropdown(participantsDropdown, participantSearch.value, ({ email }) => {
            if (email) {
                activitySelectedParticipantEmails.push(email);
                syncSelectedParticipantsUI();
            }
            participantSearch.value = '';
        });
        participantsDropdown.classList.add('open');
    });

    participantSearch.addEventListener('input', async () => {
        if (!isOwner) return;
        if (!allVolunteers || allVolunteers.length === 0) {
            await loadAllVolunteersForOwner();
        }
        renderVolunteerDropdown(participantsDropdown, participantSearch.value, ({ email }) => {
            if (email) {
                activitySelectedParticipantEmails.push(email);
                syncSelectedParticipantsUI();
            }
            participantSearch.value = '';
        });
        participantsDropdown.classList.add('open');
    });

    participantSearch.addEventListener('blur', () => {
        setTimeout(() => participantsDropdown.classList.remove('open'), 150);
    });

    syncSelectedParticipantsUI();
}

// Sync activity to Supabase REST (table: Activitati)
async function syncActivityToSupabase(type, activity) {
    try {
        const payload = {
            // 'type' removed because the 'Activitati' table doesn't have this column
            Nume: activity.name,
            Descriere: activity.description,
            Data: activity.date,
            Ore: activity.hours,
            Locatie: activity.location || null,
            // Match Supabase column name exactly
            Organizatori: activity.organiser || activity.incharge || null,
            "Ora Organizarii": activity.timeInterval || null,
            Participanti: activity.participantsText || null,
            [ACTIVITY_DEPARTMENT_COLUMN]: activity.departmentsText != null ? activity.departmentsText : null,
            // Optional link to checklist task (create this column in Supabase)
            [ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN]: activity.specialChecklistName || null
        };
        if (activityInchargeColumnAvailable !== false) {
            payload[ACTIVITY_INCHARGE_COLUMN] = activity.incharge || activity.organiser || null;
        }
        // Cine conduce activitatea. La facilitatori, Supabase pune oricum emailul lor.
        const facilitatorEmail = isFacilitator
            ? (getCurrentUser()?.email || '').trim().toLowerCase()
            : (activity.organiserEmail || '').trim().toLowerCase();
        if (facilitatorEmail && activityFacilitatorColumnAvailable !== false) {
            payload[ACTIVITY_FACILITATOR_COLUMN] = facilitatorEmail;
        }

        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            // fallback if Responsabil column is not present yet
            const fallbackPayload = { ...payload };
            delete fallbackPayload[ACTIVITY_INCHARGE_COLUMN];
            if ((text || '').includes(ACTIVITY_FACILITATOR_COLUMN)) {
                activityFacilitatorColumnAvailable = false;
                delete fallbackPayload[ACTIVITY_FACILITATOR_COLUMN];
            }
            if ((text || '').includes(ACTIVITY_INCHARGE_COLUMN)) {
                activityInchargeColumnAvailable = false;
            }
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?select=*`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(fallbackPayload)
            });
            if (!res.ok) {
                const text2 = await res.text();
                console.error('Supabase insert failed', res.status, text, text2);
                return null;
            }
        } else if (activityInchargeColumnAvailable == null) {
            activityInchargeColumnAvailable = true;
        }

        const data = await res.json();
        return data[0] || null;
    } catch (err) {
        console.error('Error syncing to Supabase', err);
        return null;
    }
}

// Add current user as participant to an activity (table: Activitati, column: Participanti)
async function addParticipantToActivitySupabase(activity) {
    const user = getCurrentUser();
    if (!user || !activity || !activity.supabase_id) return;

    // Store participation as email so "My Activities" works across devices
    const participantKey = (user.email || '').trim().toLowerCase() || null;

    if (!participantKey) return;

    try {
        const existingText = activity.participantsText || '';
        const list = existingText
            ? existingText.split(',').map(p => p.trim()).filter(Boolean)
            : [];

        const lowerSet = new Set(list.map(x => x.toLowerCase()));
        if (!lowerSet.has(participantKey)) {
            list.push(participantKey);
        }

        const updatedText = list.join(', ');

        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${activity.supabase_id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ Participanti: updatedText })
        });

        if (!patchRes.ok) {
            const text = await patchRes.text();
            console.error('Failed to update Participanti', patchRes.status, text);
        }
    } catch (err) {
        console.error('Error updating Participanti in Supabase', err);
    }
}

// Remove current user from activity participants when they leave
async function removeParticipantFromActivitySupabase(activity) {
    const user = getCurrentUser();
    if (!user || !activity || !activity.supabase_id) return;

    const emailKey = (user.email || '').trim().toLowerCase() || null;
    const displayName =
        (user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name)) ||
        user.email ||
        null;

    if (!emailKey && !displayName) return;

    try {
        const existingText = activity.participantsText || '';
        const list = existingText
            ? existingText.split(',').map(p => p.trim()).filter(Boolean)
            : [];

        // Remove both the email-keyed entry (new) and any legacy displayName entry (old)
        const filtered = list.filter(name => {
            const lower = (name || '').trim().toLowerCase();
            if (emailKey && lower === emailKey) return false;
            if (displayName && (name || '').trim() === displayName) return false;
            return true;
        });
        const updatedText = filtered.join(', ');

        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${activity.supabase_id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ Participanti: updatedText })
        });

        if (!patchRes.ok) {
            const text = await patchRes.text();
            console.error('Failed to update Participanti after removal', patchRes.status, text);
        }
    } catch (err) {
        console.error('Error removing participant from Supabase', err);
    }
}

// Tab switching
function setupTabs() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabContents = document.querySelectorAll('.tab-content');

    function syncAria(activeBtn) {
        tabButtons.forEach(btn => {
            const isActive = btn === activeBtn;
            btn.setAttribute('aria-selected', isActive ? 'true' : 'false');
            btn.setAttribute('tabindex', isActive ? '0' : '-1');
        });
    }

    tabButtons.forEach(button => {
        button.setAttribute('role', 'tab');
        button.setAttribute('id', `tab-btn-${button.getAttribute('data-tab')}`);
        const panelId = button.getAttribute('data-tab');
        const panel = document.getElementById(panelId);
        if (panel) {
            panel.setAttribute('role', 'tabpanel');
            panel.setAttribute('aria-labelledby', button.id);
        }
        if (button.classList.contains('active')) {
            syncAria(button);
        }

        button.addEventListener('click', () => {
            const targetTab = button.getAttribute('data-tab');

            tabButtons.forEach(btn => btn.classList.remove('active'));
            tabContents.forEach(content => content.classList.remove('active'));

            button.classList.add('active');
            const targetEl = document.getElementById(targetTab);
            if (targetEl) targetEl.classList.add('active');
            syncAria(button);

            // On narrow screens, keep the active tab visible in the horizontal strip
            try {
                button.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
            } catch (e) {
                button.scrollIntoView();
            }
        });

        button.addEventListener('keydown', (e) => {
            const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
            if (!keys.includes(e.key)) return;
            const visible = Array.from(tabButtons).filter(
                b => b.offsetParent !== null && b.style.display !== 'none'
            );
            const i = visible.indexOf(button);
            if (i < 0) return;
            let target = null;
            if (e.key === 'ArrowRight') target = visible[Math.min(visible.length - 1, i + 1)];
            if (e.key === 'ArrowLeft') target = visible[Math.max(0, i - 1)];
            if (e.key === 'Home') target = visible[0];
            if (e.key === 'End') target = visible[visible.length - 1];
            if (target && target !== button) {
                e.preventDefault();
                target.click();
                target.focus();
            }
        });
    });

    const initiallyActive = document.querySelector('.tab-btn.active');
    if (initiallyActive) syncAria(initiallyActive);
}

function updateActivityDeptDropdownLabel() {
    const label = document.getElementById('activity-dept-dropdown-label');
    if (!label) return;
    const selected = Array.from(document.querySelectorAll('.activity-dept-checkbox:checked'))
        .map(cb => cb.value)
        .filter(d => DEPARTAMENT_OPTIONS.includes(d));
    label.textContent = selected.length ? selected.join(', ') : 'Alege departament(e)…';
}

function closeActivityDepartmentDropdown() {
    const panel = document.getElementById('activity-dept-dropdown-panel');
    const trigger = document.getElementById('activity-dept-dropdown-trigger');
    if (panel) panel.hidden = true;
    if (trigger) {
        trigger.setAttribute('aria-expanded', 'false');
        trigger.classList.remove('is-open');
    }
}

function setupActivityDepartmentDropdown() {
    if (window._activityDeptDropdownSetup) return;
    const wrap = document.getElementById('activity-dept-dropdown');
    const trigger = document.getElementById('activity-dept-dropdown-trigger');
    const panel = document.getElementById('activity-dept-dropdown-panel');
    if (!wrap || !trigger || !panel) return;
    window._activityDeptDropdownSetup = true;

    function setOpen(open) {
        panel.hidden = !open;
        trigger.setAttribute('aria-expanded', open ? 'true' : 'false');
        trigger.classList.toggle('is-open', !!open);
    }

    trigger.addEventListener('click', (e) => {
        e.stopPropagation();
        setOpen(panel.hidden);
    });

    panel.addEventListener('change', (e) => {
        if (e.target && e.target.classList && e.target.classList.contains('activity-dept-checkbox')) {
            updateActivityDeptDropdownLabel();
        }
    });

    document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) setOpen(false);
    });
}

function initActivityDepartmentCheckboxes() {
    const host = document.getElementById('activity-departments-checkboxes');
    if (!host || host.dataset.initialized) return;
    host.dataset.initialized = '1';
    host.innerHTML = DEPARTAMENT_OPTIONS.map(opt => {
        const safeVal = String(opt).replace(/"/g, '&quot;');
        return `
        <label class="activity-dept-checkbox-label">
            <input type="checkbox" class="activity-dept-checkbox" value="${safeVal}">
            <span>${escapeHtml(opt)}</span>
        </label>`;
    }).join('');
    updateActivityDeptDropdownLabel();
}

// Setup forms
function setupForms() {
    initActivityDepartmentCheckboxes();
    setupActivityDepartmentDropdown();

    // Owner-only: Add New Activity - hide if not Owner (Join Activity stays visible for all)
    const addCurrentBtn = document.getElementById('add-current-activity');
    const addCurrentBox = addCurrentBtn?.closest('.action-box');
    // Fondatorii și facilitatorii pot crea activități.
    if (!isOwner && !isFacilitator) {
        addCurrentBox?.style.setProperty('display', 'none');
    }
    addCurrentBtn?.addEventListener('click', () => {
        if (isOwner || isFacilitator) openActivityModal('current');
    });
    document.getElementById('add-my-activity')?.addEventListener('click', () => {
        openJoinActivityModal();
    });

    // Activity form submission
    document.getElementById('activity-form').addEventListener('submit', (e) => {
        e.preventDefault();
        const activityType = document.getElementById('modal-title').getAttribute('data-type');
        addActivity(activityType);
    });

    // Close modals
    document.querySelector('.close').addEventListener('click', closeModal);
    document.getElementById('close-join-modal').addEventListener('click', closeJoinModal);
    document.getElementById('activity-modal').addEventListener('click', (e) => {
        if (e.target.id === 'activity-modal') closeModal();
    });
    document.getElementById('join-activity-modal').addEventListener('click', (e) => {
        if (e.target.id === 'join-activity-modal') closeJoinModal();
    });

    // Participants modal
    const closeParticipantsBtn = document.getElementById('close-participants-modal');
    if (closeParticipantsBtn) {
        closeParticipantsBtn.addEventListener('click', closeParticipantsModal);
    }
    const participantsModal = document.getElementById('participants-modal');
    if (participantsModal) {
        participantsModal.addEventListener('click', (e) => {
            if (e.target.id === 'participants-modal') closeParticipantsModal();
        });
    }

    // Owner-only: force-add participant to currently open activity
    const forceAddBtn = document.getElementById('participants-force-add-btn');
    const forceAddInput = document.getElementById('participants-force-add-input');
    if (forceAddBtn && forceAddInput) {
        const handler = async () => {
            if (!isOwner) return;
            const raw = (forceAddInput.value || '').trim();
            if (!raw) return;
            if (!activeParticipantsActivity) {
                alert('Deschide întâi lista de participanți a unei activități.');
                return;
            }
            await forceAddParticipantToActivitySupabase(activeParticipantsActivity, raw);
            forceAddInput.value = '';
        };
        forceAddBtn.addEventListener('click', handler);
        forceAddInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handler();
            }
        });
    }

    // Confirm join button
    document.getElementById('confirm-join-btn').addEventListener('click', confirmJoinActivity);

    const joinQuickConfirm = document.getElementById('join-quick-confirm-btn');
    const joinQuickCancel = document.getElementById('join-quick-cancel-btn');
    const joinQuickClose = document.getElementById('close-join-quick-modal');
    const joinQuickModal = document.getElementById('join-activity-quick-modal');
    if (joinQuickConfirm) joinQuickConfirm.addEventListener('click', confirmQuickJoinActivity);
    if (joinQuickCancel) joinQuickCancel.addEventListener('click', closeQuickJoinModal);
    if (joinQuickClose) joinQuickClose.addEventListener('click', closeQuickJoinModal);
    if (joinQuickModal) {
        joinQuickModal.addEventListener('click', (e) => {
            if (e.target.id === 'join-activity-quick-modal') closeQuickJoinModal();
        });
    }

    // Checklist owner form (add new checklist activity)
    const checklistForm = document.getElementById('checklist-form');
    if (checklistForm) {
        checklistForm.addEventListener('submit', (e) => {
            e.preventDefault();
            addChecklistActivity();
        });
    }

    // Controls for linking an activity to a checklist task (searchable combobox)
    const activitySpecialCheckbox = document.getElementById('activity-is-checklist-special');
    const activityChecklistSearch = document.getElementById('activity-checklist-search');
    if (activitySpecialCheckbox && activityChecklistSearch) {
        activityChecklistSearch.disabled = !activitySpecialCheckbox.checked;
        activitySpecialCheckbox.addEventListener('change', () => {
            const checked = activitySpecialCheckbox.checked;
            activityChecklistSearch.disabled = !checked;
            if (!checked) {
                activityChecklistSearch.value = '';
                const valueInput = document.getElementById('activity-checklist-value');
                if (valueInput) valueInput.value = '';
            }
        });
    }

    // Owner-only: activity modal organiser + participant picker (from Voluntari pool)
    setupActivityVolunteerPickers();
}

// Open activity modal
function openActivityModal(type) {
    const modal = document.getElementById('activity-modal');
    const title = document.getElementById('modal-title');
    const form = document.getElementById('activity-form');

    title.setAttribute('data-type', type);
    title.textContent = 'Adaugă activitate';
    form.reset();
    editingActivityId = null;
    const submitBtn = document.getElementById('activity-submit-btn');
    if (submitBtn) submitBtn.textContent = 'Adaugă activitatea';
    const participantsGroup = document.getElementById('activity-participants-group');
    if (participantsGroup) participantsGroup.hidden = false;
    setDefaultDate();

    activityOrganiserSelectedEmail = '';
    activityInchargeSelectedEmail = '';
    activitySelectedParticipantEmails = [];
    const organiserEmailInput = document.getElementById('activity-organiser-email');
    if (organiserEmailInput) organiserEmailInput.value = '';
    const organiserDropdown = document.getElementById('activity-organiser-dropdown');
    if (organiserDropdown) organiserDropdown.innerHTML = '';
    const inchargeEmailInput = document.getElementById('activity-incharge-email');
    if (inchargeEmailInput) inchargeEmailInput.value = '';
    const inchargeDropdown = document.getElementById('activity-incharge-dropdown');
    if (inchargeDropdown) inchargeDropdown.innerHTML = '';
    const participantsEmailsInput = document.getElementById('activity-participants-emails');
    if (participantsEmailsInput) participantsEmailsInput.value = '';
    const participantsDropdown = document.getElementById('activity-participants-dropdown');
    if (participantsDropdown) participantsDropdown.innerHTML = '';
    const selectedBox = document.getElementById('activity-participants-selected');
    if (selectedBox) selectedBox.innerHTML = '';

    // Reset checklist link controls
    const activitySpecialCheckbox = document.getElementById('activity-is-checklist-special');
    const activityChecklistSearch = document.getElementById('activity-checklist-search');
    const activityChecklistValue = document.getElementById('activity-checklist-value');
    if (activitySpecialCheckbox && activityChecklistSearch) {
        activitySpecialCheckbox.checked = false;
        activityChecklistSearch.disabled = true;
        activityChecklistSearch.value = '';
        if (activityChecklistValue) activityChecklistValue.value = '';
    }

    document.querySelectorAll('.activity-dept-checkbox').forEach(cb => {
        cb.checked = false;
    });
    closeActivityDepartmentDropdown();
    updateActivityDeptDropdownLabel();

    // Facilitatorul își creează propria activitate: el e organizatorul.
    if (isFacilitator) {
        const me = getCurrentUser();
        const myEmail = (me?.email || '').trim().toLowerCase();
        const orgInput = document.getElementById('activity-organiser');
        if (orgInput) orgInput.value = getUserDisplayName(me) || myEmail;
        if (organiserEmailInput) organiserEmailInput.value = myEmail;
        activityOrganiserSelectedEmail = myEmail;
    }

    modal.classList.add('active');
}

// Close modal
function closeModal() {
    document.getElementById('activity-modal').classList.remove('active');
    editingActivityId = null;
}

// Cine poate modifica / șterge o activitate: fondatorii (orice) și facilitatorul ei.
function canManageActivity(activity) {
    return !!activity && (isOwner || isMyFacilitatedActivity(activity));
}

// „Modifică”: același formular ca la creare, completat cu datele activității.
// Participanții nu se schimbă de aici (se înscriu singuri sau îi adaugă fondatorii).
function openEditActivityModal(id) {
    const activity = currentActivities.find(a => a.supabase_id === id || a.id === id);
    if (!canManageActivity(activity)) return;

    openActivityModal('current');
    editingActivityId = activity.supabase_id;

    document.getElementById('modal-title').textContent = 'Modifică activitatea';
    const submitBtn = document.getElementById('activity-submit-btn');
    if (submitBtn) submitBtn.textContent = 'Salvează modificările';
    const participantsGroup = document.getElementById('activity-participants-group');
    if (participantsGroup) participantsGroup.hidden = true;

    const setVal = (elId, v) => { const el = document.getElementById(elId); if (el) el.value = v == null ? '' : v; };
    setVal('activity-name', activity.name);
    setVal('activity-description', activity.description);
    setVal('activity-location', activity.location);
    setVal('activity-date', String(activity.date || '').slice(0, 10));
    setVal('activity-hours', activity.hours);
    setVal('activity-time-interval', activity.timeInterval);

    if (!isFacilitator) {
        setVal('activity-organiser', activity.organiser);
        setVal('activity-organiser-email', activity.facilitatorEmail);
        activityOrganiserSelectedEmail = activity.facilitatorEmail || '';
        if (activity.incharge && activity.incharge !== activity.organiser) setVal('activity-incharge', activity.incharge);
    }

    const depts = new Set(activity.departments || []);
    document.querySelectorAll('.activity-dept-checkbox').forEach(cb => { cb.checked = depts.has(cb.value); });
    updateActivityDeptDropdownLabel();

    const special = document.getElementById('activity-is-checklist-special');
    const search = document.getElementById('activity-checklist-search');
    if (special && search && activity.specialChecklistName) {
        special.checked = true;
        search.disabled = false;
        search.value = activity.specialChecklistName;
        setVal('activity-checklist-value', activity.specialChecklistName);
    }
}
window.openEditActivityModal = openEditActivityModal;

// Salvează modificările (PATCH). Supabase verifică dreptul: fondator sau facilitatorul activității.
async function updateActivityInSupabase(id, activity) {
    const payload = {
        Nume: activity.name,
        Descriere: activity.description,
        Data: activity.date,
        Ore: activity.hours,
        Locatie: activity.location || null,
        Organizatori: activity.organiser || activity.incharge || null,
        "Ora Organizarii": activity.timeInterval || null,
        [ACTIVITY_DEPARTMENT_COLUMN]: activity.departmentsText != null ? activity.departmentsText : null,
        [ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN]: activity.specialChecklistName || null
    };
    if (activityInchargeColumnAvailable) {
        payload[ACTIVITY_INCHARGE_COLUMN] = activity.incharge || activity.organiser || null;
    }
    if (isOwner && activity.organiserEmail && activityFacilitatorColumnAvailable !== false) {
        payload[ACTIVITY_FACILITATOR_COLUMN] = activity.organiserEmail;
    }
    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
            body: JSON.stringify(payload)
        });
        if (!res.ok && payload[ACTIVITY_FACILITATOR_COLUMN]) {
            const text = await res.text();
            if (text.includes(ACTIVITY_FACILITATOR_COLUMN)) {
                activityFacilitatorColumnAvailable = false;
                delete payload[ACTIVITY_FACILITATOR_COLUMN];
                res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${id}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
                    body: JSON.stringify(payload)
                });
            }
        }
        if (!res.ok) {
            console.error('Activity update failed', res.status, await res.text());
            return false;
        }
        const rows = await res.json().catch(() => []);
        return Array.isArray(rows) ? rows.length > 0 : true;
    } catch (err) {
        console.error('Activity update failed', err);
        return false;
    }
}

// Open join activity modal
function openJoinActivityModal() {
    const modal = document.getElementById('join-activity-modal');
    const listContainer = document.getElementById('join-activity-list');
    const confirmBtn = document.getElementById('confirm-join-btn');
    const availabilitySelect = document.getElementById('join-availability');
    
    selectedActivityForJoin = null;
    confirmBtn.style.display = 'none';
    if (availabilitySelect) availabilitySelect.value = '';
    
    if (currentActivities.length === 0) {
        listContainer.innerHTML = '<div class="empty-state"><p>Nu există activități deschise momentan.</p></div>';
        modal.classList.add('active');
        return;
    }
    
    listContainer.innerHTML = currentActivities.map(activity => `
        <div class="${getActivityCardClassName(activity)} join-activity-pick-card" style="cursor: pointer; margin-bottom: 10px;" role="button" tabindex="0" data-activity-id="${activity.supabase_id}" onclick="selectActivityForJoin(${activity.supabase_id}, this)">
            ${renderActivityDepartmentBadgesHtml(activity)}
            <h3>${escapeHtml(activity.name)}</h3>
            ${activity.isChecklistSpecial && activity.specialChecklistName ? `<div class="activity-special-badge">Checklist: ${escapeHtml(activity.specialChecklistName)}</div>` : ''}
            ${activity.description ? `<p>${escapeHtml(activity.description)}</p>` : ''}
            ${activity.location ? `<div class="activity-location">📍 ${escapeHtml(activity.location)}</div>` : ''}
            ${activity.organiser ? `<div class="activity-organiser">👤 ${escapeHtml(activity.organiser)}</div>` : ''}
            <div class="activity-date">📅 ${formatDate(activity.date)}</div>
            ${activity.timeInterval ? `<div class="activity-time">🕐 ${escapeHtml(activity.timeInterval)}</div>` : ''}
            <div class="activity-hours">⏱️ ${activity.hours || 0} ore</div>
            <div class="activity-participants">
                👥 ${activity.participantsCount || 0} ${(activity.participantsCount || 0) === 1 ? 'participant' : 'participanți'}
            </div>
        </div>
    `).join('');
    
    modal.classList.add('active');
}

// Select activity for joining
function selectActivityForJoin(activityId, cardElement) {
    selectedActivityForJoin = currentActivities.find(a => a.supabase_id === activityId);
    const confirmBtn = document.getElementById('confirm-join-btn');
    const listContainer = document.getElementById('join-activity-list');
    
    listContainer.querySelectorAll('.join-activity-pick-card').forEach(card => {
        card.classList.remove('join-activity-card-selected');
    });

    if (cardElement) {
        cardElement.classList.add('join-activity-card-selected');
    }
    
    confirmBtn.style.display = 'block';
}

// Shared join flow (from "My Activities" join modal or quick join on Current Activities)
async function performJoinActivity(activity, availability) {
    if (!activity) return false;

    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    const existingList = (activity.participantsText || '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
        .map(x => x.toLowerCase());
    if (email && existingList.includes(email)) {
        alert('Ești deja înscris la această activitate.');
        return false;
    }

    const availTrimmed = availability != null ? String(availability).trim() : '';
    if (availTrimmed) {
        await upsertVolunteerFieldsForCurrentUser({ Disponibilitate: availTrimmed });
    }
    await addParticipantToActivitySupabase(activity);
    await createPendingParticipationForCurrentUser(activity);
    await markChecklistDoneForActivity(activity);
    await loadActivitiesFromSupabase();
    await loadCurrentVolunteerHoursFromSupabase();
    await loadPendingPresenceApprovalsForCurrentUser();
    renderAll();
    return true;
}

// Confirm joining activity
async function confirmJoinActivity() {
    if (!selectedActivityForJoin) {
        alert('Alege o activitate.');
        return;
    }

    const availability = (document.getElementById('join-availability')?.value || '').trim();
    if (!availability) {
        alert('Alege disponibilitatea (Dimineața sau Seara).');
        return;
    }

    showLoading('Te înscriem...');
    try {
        const ok = await performJoinActivity(selectedActivityForJoin, availability);
        if (ok) closeJoinModal();
    } finally {
        hideLoading();
    }
}

function openQuickJoinModal(activityId) {
    const activity = currentActivities.find(a => a.supabase_id === activityId);
    if (!activity) return;
    quickJoinActivityRef = activity;
    const nameEl = document.getElementById('join-quick-activity-name');
    if (nameEl) nameEl.textContent = activity.name || '';
    const modal = document.getElementById('join-activity-quick-modal');
    if (modal) modal.classList.add('active');
}

function closeQuickJoinModal() {
    const modal = document.getElementById('join-activity-quick-modal');
    if (modal) modal.classList.remove('active');
    quickJoinActivityRef = null;
}

async function confirmQuickJoinActivity() {
    const activity = quickJoinActivityRef;
    if (!activity) return;

    showLoading('Te înscriem...');
    try {
        // No disponibilitate prompt here — optional update only when availability string is passed (My Activities join flow)
        const ok = await performJoinActivity(activity, null);
        if (ok) closeQuickJoinModal();
    } finally {
        hideLoading();
    }
}

// Close join modal
function closeJoinModal() {
    document.getElementById('join-activity-modal').classList.remove('active');
    selectedActivityForJoin = null;
}

// Participants modal helpers
async function openParticipantsModal(activity) {
    const modal = document.getElementById('participants-modal');
    const listEl = document.getElementById('participants-list');
    if (!modal || !listEl) return;

    activeParticipantsActivity = activity || null;

    const names = ((activity && activity.participantsText) || '')
        .split(',')
        .map(name => name.trim())
        .filter(Boolean);

    if (names.length === 0) {
        listEl.innerHTML = '<div class="empty-state"><p>Nu s-a înscris nimeni încă.</p></div>';
    } else {
        listEl.innerHTML = '<div class="empty-state"><p>Se încarcă participanții...</p></div>';
        const infoMap = await fetchVolunteerInfoForParticipants(names);
        // Facilitatorul vede telefoanele participanților la activitățile lui (din Supabase, ausf_participantii_mei).
        if (isFacilitator && typeof telefonParticipantulMeu === 'function' && isMyFacilitatedActivity(activity)) {
            names.forEach(raw => {
                const key = (raw || '').trim().toLowerCase();
                const f = telefonParticipantulMeu(activity.supabase_id, raw);
                if (!f) return;
                infoMap[key] = Object.assign({}, infoMap[key], { displayName: f.nume || raw, phone: f.telefon || null });
            });
        }
        listEl.innerHTML = names.map(raw => {
            const key = (raw || '').trim().toLowerCase();
            const info = infoMap[key] || null;
            const rank = info && info.rank ? info.rank : '—';
            const phone = info && info.phone ? info.phone : '—';
            const showDept = rank && rank !== 'Voluntar' && info && info.department;
            const deptLine = showDept
                ? `<div style="font-size:0.8rem; color: var(--dark-gray); margin-top:2px;">Departament: <strong>${escapeHtml(info.department)}</strong></div>`
                : '';
            return `
                <div class="hours-item" style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                    <span class="hours-item-name" style="min-width:0;">
                        <div style="font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(info?.displayName || raw)}</div>
                        <div style="font-size:0.8rem; color: var(--gray); margin-top:2px;">Telefon: ${escapeHtml(phone)}</div>
                        ${deptLine}
                    </span>
                    <span class="activity-special-badge" style="margin:0; background: rgba(76, 175, 80, 0.12);">${escapeHtml(rank)}</span>
                </div>
            `;
        }).join('');
    }

    modal.classList.add('active');
}

function closeParticipantsModal() {
    const modal = document.getElementById('participants-modal');
    if (modal) {
        modal.classList.remove('active');
    }
    activeParticipantsActivity = null;
}

async function showParticipants(activityId) {
    const activity =
        currentActivities.find(a => a.supabase_id === activityId || a.id === activityId) ||
        myActivities.find(a => a.supabase_id === activityId || a.my_activity_id === activityId || a.id === activityId);

    if (!activity) return;
    await openParticipantsModal(activity);
}

// Set default date to today
function setDefaultDate() {
    const today = new Date().toISOString().split('T')[0];
    const dateInputs = document.querySelectorAll('input[type="date"]');
    dateInputs.forEach(input => {
        if (!input.value) {
            input.value = today;
        }
    });
}

// Add activity (only for hosting - syncs to Supabase)
async function addActivity(type) {
    // Only allow adding current activities (hosted activities)
    if (type !== 'current') {
        console.warn('Use join activity modal to join activities');
        return;
    }
    
    const name = document.getElementById('activity-name').value;
    const description = document.getElementById('activity-description').value;
    const date = document.getElementById('activity-date').value;
    const hours = parseFloat(document.getElementById('activity-hours').value);
    const organiser = (document.getElementById('activity-organiser').value || '').trim();
    const organiserEmail = (document.getElementById('activity-organiser-email')?.value || '').trim().toLowerCase();
    const incharge = (document.getElementById('activity-incharge').value || '').trim();
    const inchargeEmail = (document.getElementById('activity-incharge-email')?.value || '').trim().toLowerCase();
    const location = document.getElementById('activity-location').value;
    const timeInterval = document.getElementById('activity-time-interval').value;

    const rawParticipants = (document.getElementById('activity-participants-emails')?.value || '').trim();
    const pickedParticipants = rawParticipants
        ? rawParticipants.split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
        : [];
    const initialParticipantSet = new Set(pickedParticipants);
    if (organiserEmail) initialParticipantSet.add(organiserEmail);
    const participantsText = Array.from(initialParticipantSet).join(', ');

    const specialCheckbox = document.getElementById('activity-is-checklist-special');
    const checklistValueInput = document.getElementById('activity-checklist-value');
    const isChecklistSpecial = specialCheckbox ? !!specialCheckbox.checked : false;
    const selectedChecklistName =
        isChecklistSpecial && checklistValueInput && checklistValueInput.value
            ? checklistValueInput.value.trim()
            : '';

    const selectedDepts = Array.from(document.querySelectorAll('.activity-dept-checkbox:checked'))
        .map(cb => cb.value)
        .filter(d => DEPARTAMENT_OPTIONS.includes(d));
    const departmentsText = departmentsToStorageString(selectedDepts);

    const finalOrganiser = organiser || incharge;
    if (!finalOrganiser) {
        alert('Alege un organizator (sau un responsabil).');
        return;
    }

    const activity = {
        name,
        description,
        date,
        hours,
        organiser: finalOrganiser,
        incharge: incharge || finalOrganiser,
        inchargeEmail: inchargeEmail || organiserEmail || '',
        organiserEmail: organiserEmail || '',
        location: location || '',
        timeInterval: timeInterval || '',
        isChecklistSpecial,
        specialChecklistName: selectedChecklistName || null,
        participantsText: participantsText || null,
        departments: selectedDepts,
        departmentsText
    };

    if (editingActivityId) {
        const id = editingActivityId;
        showLoading('Salvăm modificările...');
        try {
            const ok = await updateActivityInSupabase(id, activity);
            if (!ok) {
                alert('Modificările nu au putut fi salvate. Verifică datele (de ex. orele) și încearcă din nou.');
                return;
            }
            await loadActivitiesFromSupabase();
            if (isFacilitator && typeof incarcaParticipantiiMei === 'function') {
                await incarcaParticipantiiMei();
                renderActivitatileMele();
            }
            renderAll();
            closeModal();
        } finally {
            hideLoading();
        }
        return;
    }

    showLoading('Adăugăm activitatea...');
    try {
        // Sync to Supabase
        const supaResult = await syncActivityToSupabase(type, activity);
        if (supaResult && supaResult.id) {
            // Reload activities from Supabase to get the latest
            await loadActivitiesFromSupabase();
            if (isFacilitator && typeof incarcaParticipantiiMei === 'function') {
                await incarcaParticipantiiMei();
                renderActivitatileMele();
            }
            renderAll();
            closeModal();
        } else {
            alert('Activitatea nu a putut fi adăugată. Încearcă din nou.');
        }
    } finally {
        hideLoading();
    }
}

// Add a new checklist activity (owner only) to ChecklistACTIVITYS table
async function addChecklistActivity() {
    if (!isOwner) {
        console.warn('Only owners can add checklist activities');
        return;
    }

    const nameInput = document.getElementById('checklist-name');
    if (!nameInput || !nameInput.value.trim()) return;

    const name = nameInput.value.trim();

    const payload = {};
    payload[CHECKLIST_NAME_COLUMN] = name;
    payload[CHECKLIST_FINISHED_COLUMN] = '';
    payload[CHECKLIST_IN_PROGRESS_COLUMN] = '';
    payload[CHECKLIST_REQUIRED_2_COLUMN] = false;

    showLoading('Adăugăm sarcina...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist insert failed', res.status, text);
            alert('Sarcina nu a putut fi adăugată. Încearcă din nou.');
            return;
        }

        await loadChecklistFromSupabase();
        renderChecklist();

        // Reset form fields
        nameInput.value = '';
    } finally {
        hideLoading();
    }
}

// When a user joins a special activity, mark the linked checklist task as done for them
async function markChecklistDoneForActivity(activity) {
    const user = getCurrentUser();
    if (!user || !user.email || !activity || !activity.specialChecklistName) return;

    const email = user.email.trim();
    if (!email) return;

    const item = checklistActivities.find(
        a => (a.name || '').toLowerCase() === activity.specialChecklistName.toLowerCase()
    );
    if (!item) return;

    const finishedList = (item.finishedRaw || '')
        ? item.finishedRaw.split(',').map(x => x.trim()).filter(Boolean)
        : [];
    const inProgressList = (item.inProgressRaw || '')
        ? item.inProgressRaw.split(',').map(x => x.trim()).filter(Boolean)
        : [];

    const emailLower = email.toLowerCase();
    const alreadyFinished = finishedList.some(x => x.toLowerCase() === emailLower);
    if (alreadyFinished) return;

    const inProgressIndex = inProgressList.findIndex(x => x.toLowerCase() === emailLower);

    let newFinished = [...finishedList];
    let newInProgress = [...inProgressList];

    if (item.required2) {
        // Requires 2 participations: first goes to In progress, second moves to Finisshed list
        if (inProgressIndex >= 0) {
            // Already in progress -> move to finished
            newInProgress.splice(inProgressIndex, 1);
            newFinished.push(email);
        } else {
            // First participation -> add to in progress
            newInProgress.push(email);
        }
    } else {
        // Single participation -> add directly to finished
        newFinished.push(email);
    }

    const payload = {};
    payload[CHECKLIST_FINISHED_COLUMN] = newFinished.join(', ');
    payload[CHECKLIST_IN_PROGRESS_COLUMN] = newInProgress.join(', ');

    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${item.supabase_id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist update failed', res.status, text);
            return;
        }

        await loadChecklistFromSupabase();
        renderChecklist();

        if (isOwner) {
            renderVolunteerStats();
        }
    } catch (err) {
        console.error('Error updating checklist when joining activity', err);
    }
}

// Delete activity from Supabase
async function deleteActivityFromSupabase(supabaseId) {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${supabaseId}`, {
            method: 'DELETE',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase delete failed', res.status, text);
            return false;
        }

        return true;
    } catch (err) {
        console.error('Error deleting from Supabase', err);
        return false;
    }
}

// Delete activity
async function deleteActivity(type, id) {
    if (type === 'current') {
        const act = currentActivities.find(a => a.id === id || a.supabase_id === id);
        if (!canManageActivity(act)) return;
        if (!confirm(`Ștergi activitatea „${act.name || ''}”? Elevii nu o vor mai vedea.`)) return;
    }
    showLoading('Ștergem...');
    try {
        if (type === 'current') {
            // Delete hosted activity from Supabase
            const activity = currentActivities.find(a => a.id === id || a.supabase_id === id);
            if (activity && activity.supabase_id) {
                const sters = await deleteActivityFromSupabase(activity.supabase_id);
                if (!sters) alert('Activitatea nu a putut fi ștearsă.');
                // Also remove from joined list if it was joined
                joinedActivityIds = joinedActivityIds.filter(joinedId => joinedId !== activity.supabase_id);
                saveData();
                await loadActivitiesFromSupabase();
            }
        } else {
            // Remove from joined list (don't delete from Supabase, just unjoin)
            const activity = myActivities.find(a => a.id === id || a.my_activity_id === id);
            if (activity && activity.supabase_id) {
                // Also remove user from participants pool for this activity
                await removeParticipantFromActivitySupabase(activity);
                await loadActivitiesFromSupabase();
                await loadCurrentVolunteerHoursFromSupabase();
            }
        }

        renderAll();
    } finally {
        hideLoading();
    }
}

// La Owner nu contează orele proprii: ascundem formularul de ore și cardurile „Orele mele”.
// Parcursul spre certificat e înlocuit, în același loc, de situația asociației (numere, fără nume).
// Se reaplică la fiecare render, ca să rămână ascuns și după reîncărcarea datelor.
// Tab-ul Voluntari, aprobările și orele celorlalți rămân vizibile.
function applyPersonalProgressVisibility() {
    document.querySelectorAll('.personal-progress').forEach(el => {
        el.style.display = isOwner ? 'none' : '';
    });
}

// Render all sections
function renderAll() {
    renderJourney();
    if (typeof renderSituatie === 'function') renderSituatie();
    renderQuickVolunteerHours();
    renderCurrentActivities();
    renderMyActivities();
    renderMyActivitys();
    renderTotalHours();
    renderChecklist();
    applyPersonalProgressVisibility();
}

// Locurile unde se poate face voluntariat (se pot adăuga altele aici).
const VOLUNTEER_PLACES = [
    'Concordia Casa Alexandra',
    'Concordia Casa Austria',
    'Filarmonica Ploiești',
    'Republic Fest'
];
const VOLUNTEER_PLACE_OTHER = '__altele__';

// Cererile de voluntariat au ActivityName de forma „Voluntariat Extern · Loc”.
function isVolunteeringEntry(row) {
    const noActivity = !row.ActivityId || String(row.ActivityId).trim() === '';
    return noActivity && /^Voluntariat (Intern|Extern)\b/.test(String(row.ActivityName || '').trim());
}

function renderQuickVolunteerHours() {
    const host = document.getElementById('quick-volunteer-hours');
    if (!host) return;

    // Fondatorul nu își trimite propriile ore de voluntariat
    if (isOwner) {
        host.innerHTML = '';
        host.style.display = 'none';
        return;
    }
    host.style.display = '';

    host.innerHTML = `
        <div class="history-box volunteer-box">
            <div class="box-header">
                <h3>Am făcut voluntariat</h3>
                <p class="box-subtitle">Alege unde ai fost și câte ore ai făcut. Fondatorii aprobă orele. Poți trimite de mai multe ori.</p>
            </div>
            <form id="quick-vol-form" novalidate>
                <div class="form-group">
                    <label>Locul</label>
                    <div class="place-options" role="radiogroup" aria-label="Locul de voluntariat">
                        ${VOLUNTEER_PLACES.map((place, i) => `
                            <label class="place-option">
                                <input type="radio" name="quick-vol-place" value="${escapeHtml(place)}" ${i === 0 ? 'checked' : ''}>
                                <span>${escapeHtml(place)}</span>
                            </label>
                        `).join('')}
                        <label class="place-option">
                            <input type="radio" name="quick-vol-place" value="${VOLUNTEER_PLACE_OTHER}">
                            <span>Altele…</span>
                        </label>
                    </div>
                </div>
                <div class="form-group" id="quick-vol-other-wrap" hidden>
                    <label for="quick-vol-other">Unde ai făcut voluntariat?</label>
                    <input id="quick-vol-other" type="text" maxlength="80" placeholder="ex.: Crucea Roșie Prahova" autocomplete="off">
                </div>
                <div class="form-row">
                    <div class="form-group">
                        <label for="quick-vol-date">Data voluntariatului</label>
                        <input id="quick-vol-date" type="date" required>
                    </div>
                    <div class="form-group">
                        <label for="quick-vol-type">Tip</label>
                        <select id="quick-vol-type">
                            <option value="Voluntariat Extern">Extern (în oraș)</option>
                            <option value="Voluntariat Intern">Intern (în asociație)</option>
                        </select>
                    </div>
                    <div class="form-group">
                        <label for="quick-vol-hours">Ore</label>
                        <input id="quick-vol-hours" type="number" step="0.5" min="0.5" max="24" placeholder="ex.: 2" inputmode="decimal">
                    </div>
                </div>
                <button type="submit" class="submit-btn" id="quick-vol-submit" style="max-width: 280px;">
                    <span>Trimite spre aprobare</span>
                    <span class="btn-arrow">→</span>
                </button>
                <div id="quick-vol-hint" class="form-hint" role="status"></div>
            </form>
            <div class="vol-history">
                <h4 class="vol-history-title">Voluntariatul meu</h4>
                <div id="vol-history-list" class="vol-history-list">
                    <div class="vol-history-empty">Se încarcă…</div>
                </div>
            </div>
        </div>
    `;

    const dateInput = document.getElementById('quick-vol-date');
    if (dateInput) {
        const today = new Date();
        const iso = new Date(today.getTime() - today.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
        dateInput.max = iso;
        dateInput.value = iso;
    }
    loadMyVolunteeringHistory();

    const form = document.getElementById('quick-vol-form');
    const otherWrap = document.getElementById('quick-vol-other-wrap');
    const otherInput = document.getElementById('quick-vol-other');
    const hint = document.getElementById('quick-vol-hint');
    if (!form) return;

    const selectedPlace = () => (form.querySelector('input[name="quick-vol-place"]:checked') || {}).value || '';

    form.addEventListener('change', (e) => {
        if (e.target.name !== 'quick-vol-place') return;
        const isOther = selectedPlace() === VOLUNTEER_PLACE_OTHER;
        otherWrap.hidden = !isOther;
        if (isOther) otherInput.focus();
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const type = (document.getElementById('quick-vol-type')?.value || '').trim();
        const hours = Number(document.getElementById('quick-vol-hours')?.value || 0);
        const dateIso = (dateInput?.value || '').trim();
        let place = selectedPlace();
        hint.classList.remove('form-hint--error', 'form-hint--ok');

        if (place === VOLUNTEER_PLACE_OTHER) {
            place = otherInput.value.replace(/\s+/g, ' ').trim();
            if (place.length < 3) {
                hint.textContent = 'Scrie unde ai făcut voluntariat.';
                hint.classList.add('form-hint--error');
                otherInput.focus();
                return;
            }
        }
        if (!type || !place) return;
        if (!dateIso) {
            hint.textContent = 'Alege data la care ai făcut voluntariat.';
            hint.classList.add('form-hint--error');
            return;
        }
        if (dateInput.max && dateIso > dateInput.max) {
            hint.textContent = 'Data nu poate fi în viitor.';
            hint.classList.add('form-hint--error');
            return;
        }
        if (!hours || hours <= 0 || hours > 24) {
            hint.textContent = 'Scrie un număr de ore între 0,5 și 24.';
            hint.classList.add('form-hint--error');
            return;
        }
        hint.textContent = '';
        showLoading('Trimitem spre aprobare...');
        try {
            await createCustomPendingParticipation(`${type} · ${place}`, hours, dateIso);
            await loadCurrentVolunteerHoursFromSupabase();
            if (isOwner) await loadPendingParticipationsForOwner();
            renderAll();
            const newHint = document.getElementById('quick-vol-hint');
            if (newHint) {
                newHint.textContent = `Trimis! ${formatHours(hours)} ore la ${place} (${formatShortDate(dateIso)}) așteaptă aprobarea fondatorilor.`;
                newHint.classList.add('form-hint--ok');
            }
        } finally {
            hideLoading();
        }
    });
}

// Lista cu voluntariatul trimis de utilizator: dată, loc, ore, stare.
const PARTICIPATION_STATUS_LABELS = {
    Pending: { text: 'În așteptare', cls: 'pending' },
    Approved: { text: 'Aprobat', cls: 'approved' },
    Declined: { text: 'Respins', cls: 'declined' }
};

async function loadMyVolunteeringHistory() {
    const list = document.getElementById('vol-history-list');
    if (!list) return;
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    if (!email) return;

    let rows = [];
    try {
        const res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*&VolunteerEmail=eq.${encodeURIComponent(email)}&ActivityId=is.null&order=id.desc&limit=50`,
            { method: 'GET', headers: { 'Content-Type': 'application/json' } }
        );
        if (res.ok) rows = (await res.json()).filter(isVolunteeringEntry);
    } catch (err) {
        console.error('Error loading volunteering history', err);
    }

    const target = document.getElementById('vol-history-list');
    if (!target) return;
    if (!rows.length) {
        target.innerHTML = '<div class="vol-history-empty">Nu ai trimis încă ore de voluntariat.</div>';
        return;
    }

    target.innerHTML = rows.map(row => {
        // „Voluntariat Extern · Loc · 12 dec. 2026” → tip, loc, (dată veche din nume)
        const parts = String(row.ActivityName || '').split(' · ');
        const type = (parts[0] || '').replace('Voluntariat ', '');
        const place = parts[1] || 'Loc nespecificat';
        const dateText = row[PARTICIPATION_DATE_COLUMN]
            ? formatShortDate(row[PARTICIPATION_DATE_COLUMN])
            : (parts[2] || (row.created_at ? formatShortDate(row.created_at) : '—'));
        const st = PARTICIPATION_STATUS_LABELS[row.Status] || { text: row.Status || '—', cls: 'pending' };
        return `
            <div class="vol-history-item">
                <div class="vol-history-date">${escapeHtml(dateText)}</div>
                <div class="vol-history-main">
                    <div class="vol-history-place">${escapeHtml(place)}</div>
                    <div class="vol-history-meta">${escapeHtml(type)} · ${formatHours(row.Hours)} ore</div>
                </div>
                <span class="vol-status vol-status--${st.cls}">${escapeHtml(st.text)}</span>
            </div>
        `;
    }).join('');
}

// Este utilizatorul înscris la această activitate?
function isJoinedActivity(activity) {
    return (myActivities || []).some(m => m.supabase_id === activity.supabase_id);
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

// Render current activities
function renderCurrentActivities() {
    const container = document.getElementById('current-activities-list');
    
    if (currentActivities.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Nu există activități încă.</p></div>';
        return;
    }

    container.innerHTML = currentActivities.map(activity => `
        <div class="${getActivityCardClassName(activity)}">
            ${canManageActivity(activity) ? `<button type="button" class="delete-btn" onclick="event.stopPropagation(); deleteActivity('current', ${activity.supabase_id || activity.id})" title="Șterge">×</button>` : ''}
            ${isMyFacilitatedActivity(activity) ? '<span class="activity-mine-badge">Activitatea ta</span>' : ''}
            <div class="activity-card-body-clickable" role="button" tabindex="0" onclick="openQuickJoinModal(${activity.supabase_id})" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openQuickJoinModal(${activity.supabase_id});}" title="Apasă ca să te înscrii">
            ${renderActivityDepartmentBadgesHtml(activity)}
            <h3>${escapeHtml(activity.name)}</h3>
            ${activity.isChecklistSpecial && activity.specialChecklistName ? `<div class="activity-special-badge">Checklist: ${escapeHtml(activity.specialChecklistName)}</div>` : ''}
            ${activity.description ? `<p>${escapeHtml(activity.description)}</p>` : ''}
            ${activity.location ? `<div class="activity-location">📍 ${escapeHtml(activity.location)}</div>` : ''}
            ${activity.organiser ? `<div class="activity-organiser">👤 ${escapeHtml(activity.organiser)}</div>` : ''}
            <div class="activity-date">📅 ${formatDate(activity.date)}</div>
            ${activity.timeInterval ? `<div class="activity-time">🕐 ${escapeHtml(activity.timeInterval)}</div>` : ''}
            ${activity.hours ? `<div class="activity-hours">⏱️ ${activity.hours} ore</div>` : ''}
            ${isJoinedActivity(activity)
                ? '<span class="activity-join-cta activity-join-cta--joined">✓ Ești înscris</span>'
                : '<span class="activity-join-cta">Înscrie-te →</span>'}
            </div>
            <div class="activity-participants clickable" onclick="event.stopPropagation(); showParticipants(${activity.supabase_id || activity.id})" title="Vezi participanții">
                👥 ${activity.participantsCount || 0} ${(activity.participantsCount || 0) === 1 ? 'participant' : 'participanți'}
            </div>
            ${canManageActivity(activity) ? `<button type="button" class="activity-edit-btn" onclick="event.stopPropagation(); openEditActivityModal(${activity.supabase_id || activity.id})">✎ Modifică</button>` : ''}
        </div>
    `).join('');
}

// Render my activities
function renderMyActivities() {
    const container = document.getElementById('my-activities-list');
    
    if (myActivities.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Nu te-ai înscris încă la nicio activitate.</p></div>';
        return;
    }

    container.innerHTML = myActivities.map(activity => `
        <div class="${getActivityCardClassName(activity)}">
            <button class="delete-btn" onclick="deleteActivity('my', ${activity.my_activity_id || activity.id})" title="Renunță la activitate">×</button>
            ${renderActivityDepartmentBadgesHtml(activity)}
            <h3>${escapeHtml(activity.name)}</h3>
            ${activity.isChecklistSpecial && activity.specialChecklistName ? `<div class="activity-special-badge">Checklist: ${escapeHtml(activity.specialChecklistName)}</div>` : ''}
            ${activity.description ? `<p>${escapeHtml(activity.description)}</p>` : ''}
            ${activity.location ? `<div class="activity-location">📍 ${escapeHtml(activity.location)}</div>` : ''}
            ${activity.organiser ? `<div class="activity-organiser">👤 ${escapeHtml(activity.organiser)}</div>` : ''}
            <div class="activity-date">📅 ${formatDate(activity.date)}</div>
            ${activity.timeInterval ? `<div class="activity-time">🕐 ${escapeHtml(activity.timeInterval)}</div>` : ''}
            <div class="activity-hours">${activity.hours || 0} ore</div>
            <div class="activity-participants clickable" onclick="showParticipants(${activity.supabase_id || activity.my_activity_id || activity.id})" title="Vezi participanții">
                👥 ${activity.participantsCount || 0} ${(activity.participantsCount || 0) === 1 ? 'participant' : 'participanți'}
            </div>
        </div>
    `).join('');
}

async function loadPendingPresenceApprovalsForCurrentUser() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    const displayName =
        (user && user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name))
            ? String(user.user_metadata.name || user.user_metadata.full_name).trim().toLowerCase()
            : '';
    if (!email && !displayName) {
        pendingPresenceApprovalsForIncharge = [];
        return;
    }

    try {
        const encodedStatusCol = encodeURIComponent(PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY);
        const who = encodeURIComponent(email || displayName);

        let res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityName,Hours,Status,${encodedStatusCol},${PARTICIPATION_ORGANISER_COLUMN}&${PARTICIPATION_ORGANISER_COLUMN}=eq.${who}&${encodedStatusCol}=eq.Pending&Status=eq.Pending`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            }
        );

        if (!res.ok) {
            res = await supaFetch(
                `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityName,Hours,Status,${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK},${PARTICIPATION_ORGANISER_COLUMN}&${PARTICIPATION_ORGANISER_COLUMN}=eq.${who}&${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK}=eq.Pending&Status=eq.Pending`,
                {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                }
            );
        }

        if (!res.ok && displayName && displayName !== email) {
            const whoByName = encodeURIComponent(displayName);
            res = await supaFetch(
                `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityName,Hours,Status,${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK},${PARTICIPATION_ORGANISER_COLUMN}&${PARTICIPATION_ORGANISER_COLUMN}=eq.${whoByName}&${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK}=eq.Pending&Status=eq.Pending`,
                {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                }
            );
        }

        if (!res.ok) {
            pendingPresenceApprovalsForIncharge = [];
            return;
        }
        pendingPresenceApprovalsForIncharge = await res.json();
    } catch (err) {
        console.error('Error loading presence approvals for organiser', err);
        pendingPresenceApprovalsForIncharge = [];
    }
}

function renderMyActivitys() {
    const host = document.getElementById('my-activitys-list');
    if (!host) return;
    if (!pendingPresenceApprovalsForIncharge.length) {
        host.innerHTML = '<div class="empty-state"><p>Nu ai prezențe de confirmat.</p></div>';
        return;
    }

    host.innerHTML = pendingPresenceApprovalsForIncharge.map(item => `
        <div class="hours-item" style="padding: 10px 12px; margin: 6px 0;">
            <div style="display:flex; align-items:center; justify-content:space-between; gap:12px;">
                <div style="min-width:0;">
                    <div style="font-weight: 600; color: var(--dark-gray);">${escapeHtml(item.ActivityName || 'Activitate')}</div>
                    <div style="font-size:0.8rem; color: var(--gray); margin-top:2px;">
                        Voluntar: <strong>${escapeHtml(item.VolunteerEmail || '—')}</strong> · ${Number(item.Hours || 0).toFixed(1)}h
                    </div>
                </div>
                <div style="display:flex; gap:8px; flex-shrink:0;">
                    <button class="volunteer-rank-add-btn" style="padding: 6px 10px;" onclick="setOrganiserApproval(${item.id}, 'Acepted')">Confirmă</button>
                    <button class="volunteer-rank-add-btn" style="padding: 6px 10px; background: rgba(244,67,54,0.12); border: 2px solid rgba(244,67,54,0.25);" onclick="setOrganiserApproval(${item.id}, 'Declined')">Respinge</button>
                </div>
            </div>
        </div>
    `).join('');
}

async function setOrganiserApproval(participationId, nextStatus) {
    if (!participationId) return;
    showLoading('Salvăm prezența...');
    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: nextStatus })
        });
        if (!res.ok) {
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ [PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK]: nextStatus })
            });
        }
        if (!res.ok) {
            const txt = await res.text();
            console.error('Failed to set organiser approval', res.status, txt);
            alert('Prezența nu a putut fi salvată.');
            return;
        }
        await loadPendingPresenceApprovalsForCurrentUser();
        if (isOwner) await loadPendingParticipationsForOwner();
        renderAll();
    } finally {
        hideLoading();
    }
}

// Cererile de ore ale elevului (activități + voluntariat), pentru „Detalii ore”.
// Orele din contoare se calculează în Supabase din aceleași cereri, deci lista și totalurile bat.
let myHourRequests = null;       // null = încă neîncărcate
let myHourRequestsLoading = false;

async function loadMyHourRequests() {
    const email = (getCurrentUser()?.email || '').trim().toLowerCase();
    if (!email || myHourRequestsLoading) return;
    myHourRequestsLoading = true;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*&VolunteerEmail=eq.${encodeURIComponent(email)}&Status=in.(Approved,Pending)&order=id.desc&limit=500`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
        });
        myHourRequests = res.ok ? await res.json() : [];
    } catch (e) {
        console.error('Detalii ore: încărcare eșuată', e);
        myHourRequests = [];
    } finally {
        myHourRequestsLoading = false;
    }
    renderTotalHours();
}

function hourRequestDate(row) {
    if (row.DataActivitate) return formatShortDate(row.DataActivitate);
    const act = (typeof currentActivities !== 'undefined' ? currentActivities : [])
        .find(a => String(a.id) === String(row.ActivityId));
    return act?.date ? formatShortDate(act.date) : '';
}

function renderHourRequestGroup(title, rows) {
    const approved = rows.filter(r => r.Status === 'Approved').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const pending = rows.filter(r => r.Status === 'Pending').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const items = rows.length
        ? rows.map(r => {
            const isVol = isVolunteeringEntry(r);
            const name = isVol
                ? (String(r.ActivityName || '').replace(/^Voluntariat (Intern|Extern)\s*·?\s*/, '').trim()
                    || (/^Voluntariat Intern/.test(r.ActivityName || '') ? 'Voluntariat intern' : 'Voluntariat extern'))
                : (r.ActivityName || 'Activitate');
            const kind = isVol ? (/^Voluntariat Intern/.test(r.ActivityName || '') ? 'Intern' : 'Extern') : '';
            const date = hourRequestDate(r);
            const meta = [kind, date].filter(Boolean).join(' · ');
            const status = r.Status === 'Approved'
                ? '<span class="vol-status vol-status--approved">Aprobat</span>'
                : '<span class="vol-status vol-status--pending">În așteptare</span>';
            return `
                <div class="hours-item">
                    <span class="hours-item-name">${escapeHtml(name)}${meta ? `<small class="hours-item-meta">${escapeHtml(meta)}</small>` : ''}</span>
                    <span class="hours-item-value">${formatHours(Number(r.Hours || 0))} ore ${status}</span>
                </div>`;
        }).join('')
        : '<div class="hours-item hours-item--empty"><span class="hours-item-name">Nimic încă.</span></div>';
    return `
        <div class="hours-group">
            <div class="hours-group-head">
                <strong>${escapeHtml(title)}</strong>
                <span>${formatHours(approved)} aprobate${pending ? ` · ${formatHours(pending)} în așteptare` : ''}</span>
            </div>
            ${items}
        </div>`;
}

// Render total hours (doar pentru voluntari; Owner nu își urmărește orele proprii)
function renderTotalHours() {
    if (isOwner) return;

    const approved = Number(currentVolunteerHoursApproved || 0);
    const pending = Number(currentVolunteerHoursPending || 0);
    const approvedV2 = Number(currentVolunteerHoursApprovedV2 || 0);
    const pendingV2 = Number(currentVolunteerHoursPendingV2 || 0);

    // Totalurile includ și voluntariatul (activități + voluntariat).
    const totalEl = document.getElementById('total-hours-display');
    if (totalEl) totalEl.textContent = formatHours(approved + approvedV2);
    const pendingEl = document.getElementById('pending-hours-display');
    if (pendingEl) pendingEl.textContent = formatHours(pending + pendingV2);

    renderHoursCircles({
        normalApproved: approved,
        v2Approved: approvedV2,
        pendingTotal: pending + pendingV2
    });

    const breakdown = document.getElementById('hours-breakdown');
    if (!breakdown) return;

    if (myHourRequests === null) {
        breakdown.innerHTML = '<div class="empty-state"><p>Se încarcă orele…</p></div>';
        loadMyHourRequests();
        return;
    }
    if (myHourRequests.length === 0) {
        breakdown.innerHTML = '<div class="empty-state"><p>Nu ai încă ore trimise. Înscrie-te la activități sau adaugă ore de voluntariat.</p></div>';
        return;
    }

    const vol = myHourRequests.filter(isVolunteeringEntry);
    const act = myHourRequests.filter(r => !isVolunteeringEntry(r));
    breakdown.innerHTML = renderHourRequestGroup('Activități', act) + renderHourRequestGroup('Voluntariat', vol);
}

function renderHoursCircles({ normalApproved, v2Approved, pendingTotal }) {
    const host = document.getElementById('hours-circles');
    if (!host) return;

    const normalMax = JOURNEY_GOAL_ACTIVITIES; // 100
    const v2Max = 20;
    const pendingMax = 100;

    const safeNormal = Math.max(0, Number(normalApproved || 0));
    const safeV2 = Math.max(0, Number(v2Approved || 0));
    const safePending = Math.max(0, Number(pendingTotal || 0));

    if (!host.dataset.initialized) {
        host.dataset.initialized = '1';
        host.innerHTML = `
            <div class="hours-circles">
                <div class="hours-circles-visual" style="position: relative;">
                    <svg class="hours-circles-svg" viewBox="0 0 120 120" aria-label="Rezumat ore">
                        <!-- Tracks -->
                        <circle class="hours-circles-ring-track" cx="60" cy="60" r="46" stroke-width="10"></circle>
                        <circle class="hours-circles-ring-track" cx="60" cy="60" r="36" stroke-width="10"></circle>
                        <circle class="hours-circles-ring-track" cx="60" cy="60" r="26" stroke-width="10"></circle>

                        <!-- Rings -->
                        <circle id="ring-normal" class="hours-circles-ring" cx="60" cy="60" r="46" stroke-width="10" stroke="#22c55e"></circle>
                        <circle id="ring-v2" class="hours-circles-ring" cx="60" cy="60" r="36" stroke-width="10" stroke="#3b82f6"></circle>
                        <circle id="ring-pending" class="hours-circles-ring" cx="60" cy="60" r="26" stroke-width="10" stroke="#f59e0b"></circle>
                    </svg>
                    <div class="hours-circles-center">
                        <div class="hours-circles-center-value" id="circle-center-total">0.0h</div>
                        <div class="hours-circles-center-sub">
                            în așteptare: <span id="circle-center-pending" style="color: var(--dark-gray);">0.0h</span>
                        </div>
                    </div>
                </div>
                <div class="hours-circles-legend">
                    <div class="hours-circles-legend-item">
                        <div class="hours-circles-legend-left">
                            <span class="hours-circles-dot" style="background:#22c55e;"></span>
                            <div class="hours-circles-legend-title">Activități (aprobate)</div>
                        </div>
                        <div class="hours-circles-legend-meta" id="legend-normal">0 / 100</div>
                    </div>
                    <div class="hours-circles-legend-item">
                        <div class="hours-circles-legend-left">
                            <span class="hours-circles-dot" style="background:#3b82f6;"></span>
                            <div class="hours-circles-legend-title">Voluntariat (aprobat)</div>
                        </div>
                        <div class="hours-circles-legend-meta" id="legend-v2">0 / 20</div>
                    </div>
                    <div class="hours-circles-legend-item">
                        <div class="hours-circles-legend-left">
                            <span class="hours-circles-dot" style="background:#f59e0b;"></span>
                            <div class="hours-circles-legend-title">În așteptare</div>
                        </div>
                        <div class="hours-circles-legend-meta" id="legend-pending">0</div>
                    </div>
                </div>
            </div>
        `;
    }

    const setRing = (elId, r, value, max) => {
        const el = document.getElementById(elId);
        if (!el) return;
        const circumference = 2 * Math.PI * r;
        const pct = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0;
        el.style.strokeDasharray = `${circumference.toFixed(2)} ${circumference.toFixed(2)}`;
        el.style.strokeDashoffset = `${(circumference * (1 - pct)).toFixed(2)}`;
    };

    setRing('ring-normal', 46, Math.min(safeNormal, normalMax), normalMax);
    setRing('ring-v2', 36, Math.min(safeV2, v2Max), v2Max);
    setRing('ring-pending', 26, Math.min(safePending, pendingMax), pendingMax);

    const center = document.getElementById('circle-center-total');
    if (center) center.textContent = `${safeNormal.toFixed(1)}h`;
    const centerPending = document.getElementById('circle-center-pending');
    if (centerPending) centerPending.textContent = `${safePending.toFixed(1)}h`;
    const ln = document.getElementById('legend-normal');
    const lv2 = document.getElementById('legend-v2');
    const lp = document.getElementById('legend-pending');
    if (ln) ln.textContent = `${safeNormal.toFixed(1)} / ${normalMax}`;
    if (lv2) lv2.textContent = `${safeV2.toFixed(1)} / ${v2Max}`;
    if (lp) lp.textContent = `${safePending.toFixed(1)} h`;
}

// Render checklist activities
function renderChecklist() {
    const container = document.getElementById('checklist-list');
    if (!container) return;

    if (!checklistActivities || checklistActivities.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Checklistul este gol.</p></div>';
        return;
    }

    container.innerHTML = checklistActivities.map(item => {
        const classes = [
            'checklist-item',
            !isOwner && item.isCompletedByCurrentUser ? 'checklist-item-completed' : '',
            !isOwner && item.isInProgressByCurrentUser && item.required2 ? 'checklist-item-in-progress' : ''
        ].filter(Boolean).join(' ');

        let checkIcon = isOwner ? '📋' : '⬜';
        if (isFacilitator) {
            // Facilitatorii au terminat deja programul: totul apare bifat.
            return `
            <div class="checklist-item checklist-item-completed">
                <div class="checklist-main">
                    <span class="checklist-check">✅</span>
                    <span class="checklist-name">${escapeHtml(item.name || '')}</span>
                </div>
            </div>`;
        }
        if (isOwner) {
            // fondatorii doar supraveghează; nu au checklist personal
        } else if (item.isCompletedByCurrentUser) {
            checkIcon = '✅';
        } else if (item.isInProgressByCurrentUser && item.required2) {
            checkIcon = '🔄'; // In progress (1/2)
        }

        const metaText = isOwner
            ? (item.required2
                ? `${item.finishedCount || 0} au terminat · ${item.inProgressCount || 0} în lucru`
                : `${item.finishedCount || 0} au terminat`)
            : (item.required2
                ? (item.isInProgressByCurrentUser && !item.isCompletedByCurrentUser
                    ? `1 din 2 · mai bifează o dată după a doua participare`
                    : `Necesită 2 participări`)
                : ``);

        // Elevul își bifează singur sarcinile (situatie.js → comutaBifaChecklist).
        const bifaLabel = item.isCompletedByCurrentUser ? 'Debifează' : 'Bifează';
        const checkEl = isOwner
            ? `<span class="checklist-check">${checkIcon}</span>`
            : `<button type="button" class="checklist-check checklist-toggle" data-bifa="${item.supabase_id}" aria-pressed="${!!item.isCompletedByCurrentUser}" aria-label="${bifaLabel}: ${escapeHtml(item.name || '')}" title="${bifaLabel}">${checkIcon}</button>`;

        return `
            <div class="${classes}">
                <div class="checklist-main">
                    ${checkEl}
                    <span class="checklist-name">${escapeHtml(item.name || '')}</span>
                    ${item.required2 ? '<span class="checklist-badge">2×</span>' : ''}
                </div>
                ${metaText ? `<div class="checklist-meta">${metaText}</div>` : ``}
            </div>
        `;
    }).join('');
}

// Fetch volunteer info (rank + canonical name) for participant identifiers (email or name).
// Returns a map keyed by lowercase identifier.
async function fetchVolunteerInfoForParticipants(participants) {
    const list = (participants || []).map(x => (x || '').trim()).filter(Boolean);
    const map = {};
    list.forEach(x => {
        map[x.toLowerCase()] = { displayName: x, rank: null, phone: null, department: null };
    });
    if (list.length === 0) return map;

    // Build an OR filter for exact match on Email or NumeComplet (case-sensitive in PostgREST)
    const orParts = [];
    list.forEach(val => {
        const safe = val.replace(/,/g, ''); // avoid breaking or=()
        orParts.push(`Email.eq.${encodeURIComponent(safe)}`);
        orParts.push(`NumeComplet.eq.${encodeURIComponent(safe)}`);
    });
    const orFilter = `or=(${orParts.join(',')})`;

    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=Email,NumeComplet,Privilegii,Telefon,Departament&${orFilter}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) {
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=Email,NumeComplet,Privilegii,Telefon&${orFilter}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
        }
        if (!res.ok) {
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=Email,NumeComplet,Privilegii,Departament&${orFilter}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
        }
        if (!res.ok) {
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=Email,NumeComplet,Privilegii&${orFilter}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
        }
        if (!res.ok) return map;
        const rows = await res.json();
        rows.forEach(v => {
            const email = (v.Email || '').trim();
            const name = (v.NumeComplet || '').trim();
            const rank = (v.Privilegii || '').trim() || null;
            const phone = (v.Telefon || '').trim() || null;
            const department = normalizeDepartament(v.Departament) || null;
            const display = name || email || 'Necunoscut';

            if (email) {
                map[email.toLowerCase()] = { displayName: display, rank, phone, department };
            }
            if (name) {
                map[name.toLowerCase()] = { displayName: display, rank, phone, department };
            }
        });
        return map;
    } catch (err) {
        console.error('Error fetching volunteer info for participants', err);
        return map;
    }
}

// Owner-only: add an arbitrary participant identifier to an activity in Supabase.
async function forceAddParticipantToActivitySupabase(activity, rawIdentifier) {
    if (!isOwner || !activity || !activity.supabase_id) return;
    const identifier = (rawIdentifier || '').trim();
    if (!identifier) return;

    showLoading('Adăugăm participantul...');
    try {
        const existingText = activity.participantsText || '';
        const list = existingText
            ? existingText.split(',').map(p => p.trim()).filter(Boolean)
            : [];

        const lowerSet = new Set(list.map(x => x.toLowerCase()));
        if (!lowerSet.has(identifier.toLowerCase())) {
            list.push(identifier);
        }

        const updatedText = list.join(', ');
        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_ACTIVITY_TABLE}?id=eq.${activity.supabase_id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ Participanti: updatedText })
        });

        if (!patchRes.ok) {
            const text = await patchRes.text();
            console.error('Failed to force add participant', patchRes.status, text);
            alert('Participantul nu a putut fi adăugat. Încearcă din nou.');
            return;
        }

        // Also create a pending participation row so it appears in "My activitys" approvals.
        try {
            const volunteerEmail = await resolveVolunteerEmail(identifier);

            if (volunteerEmail) {
                // Avoid duplicate pending records for same volunteer + same activity
                const dupRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id&VolunteerEmail=eq.${encodeURIComponent(volunteerEmail)}&ActivityId=eq.${activity.supabase_id}&Status=eq.Pending`, {
                    method: 'GET',
                    headers: {
                        'Content-Type': 'application/json',
                    },
                });
                let hasDuplicate = false;
                if (dupRes.ok) {
                    const dupRows = await dupRes.json();
                    hasDuplicate = Array.isArray(dupRows) && dupRows.length > 0;
                }

                if (!hasDuplicate) {
                    const organiserEmail = await resolveVolunteerEmail(activity.inchargeEmail || activity.incharge || activity.organiser);
                    let participationPayload = {
                        VolunteerEmail: volunteerEmail,
                        ActivityId: activity.supabase_id,
                        ActivityName: activity.name || '',
                        Hours: Number(activity.hours || 0),
                        Status: 'Pending',
                        [PARTICIPATION_ORGANISER_COLUMN]: organiserEmail || null,
                        [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: 'Pending'
                    };

                    let pRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Prefer': 'return=representation'
                        },
                        body: JSON.stringify(participationPayload)
                    });

                    if (!pRes.ok) {
                        participationPayload = {
                            ...participationPayload,
                            [PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK]: 'Pending'
                        };
                        delete participationPayload[PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY];
                        pRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Prefer': 'return=representation'
                            },
                            body: JSON.stringify(participationPayload)
                        });
                    }

                    if (!pRes.ok) {
                        const pText = await pRes.text();
                        console.error('Failed to create pending participation for force-added user', pRes.status, pText);
                    }
                }
            } else {
                console.warn('Force-added participant could not be mapped to email, skipped Participari insert:', identifier);
            }
        } catch (e) {
            console.error('Error creating participation for force-added participant', e);
        }

        await loadActivitiesFromSupabase();
        await loadPendingPresenceApprovalsForCurrentUser();
        renderAll();

        // Re-open participants modal with updated activity data
        const updated =
            currentActivities.find(a => a.supabase_id === activity.supabase_id) ||
            myActivities.find(a => a.supabase_id === activity.supabase_id);
        if (updated) {
            await openParticipantsModal(updated);
        }
    } catch (err) {
        console.error('Error force adding participant', err);
        alert('Participantul nu a putut fi adăugat. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

// Owner-only: load all volunteers from Supabase (for stats tab)
async function loadAllVolunteersForOwner() {
    if (!isOwner) return;
    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=id,NumeComplet,Email,Telefon,Disponibilitate,Departament,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2,Privilegii`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to load volunteers for stats (extended columns)', res.status, text);
            // Backwards-compatible retry if new columns don't exist yet
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=id,NumeComplet,Email,OreVoluntariat,OreNeaprobate,Privilegii`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
            if (!res.ok) {
                const text2 = await res.text();
                console.error('Failed to load volunteers for stats (fallback)', res.status, text2);
                ownerVolunteersFailed = true;
                renderJourney();
                return;
            }
        }

        allVolunteers = await res.json();
        ownerVolunteersReady = true;
        ownerVolunteersFailed = false;
        await loadPendingParticipationsForOwner();
        initializeAvailableVolunteerRanks();
        setupVolunteerRankFilterOptions();
        setupVolunteerFilterListeners();
        renderVolunteerStats();
        renderJourney();
    } catch (err) {
        console.error('Error loading volunteers for stats', err);
        ownerVolunteersFailed = true;
        renderJourney();
    }
}

// Rangurile care apar mereu în listă (Owner rămâne doar la cei care îl au deja).
const DEFAULT_VOLUNTEER_RANKS = ['Voluntar', 'Facilitator'];

// Initialize available rank list from loaded volunteers
function initializeAvailableVolunteerRanks() {
    availableVolunteerRanks = Array.from(new Set(
        DEFAULT_VOLUNTEER_RANKS
            .concat((allVolunteers || []).map(v => (v.Privilegii || '').trim()).filter(Boolean))
    ));
}

// Build rank filter options from loaded volunteers and custom ranks
function setupVolunteerRankFilterOptions() {
    const select = document.getElementById('volunteer-rank-filter');
    if (!select || !allVolunteers) return;

    const currentValue = select.value;
    const ranks = Array.from(new Set(availableVolunteerRanks)).sort();

    select.innerHTML = '<option value="">Toate rangurile</option>' +
        ranks.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');

    // Try to preserve previous selection if still valid
    if (currentValue && ranks.includes(currentValue)) {
        select.value = currentValue;
    }
}

// Attach listeners for search + rank filter once
let volunteerFiltersInitialized = false;
function setupVolunteerFilterListeners() {
    if (volunteerFiltersInitialized) return;
    const searchInput = document.getElementById('volunteer-search');
    const rankSelect = document.getElementById('volunteer-rank-filter');
    const addRankInput = document.getElementById('volunteer-rank-add-input');
    const addRankBtn = document.getElementById('volunteer-rank-add-btn');
    if (searchInput) {
        searchInput.addEventListener('input', () => {
            renderVolunteerStats();
        });
    }
    if (rankSelect) {
        rankSelect.addEventListener('change', () => {
            renderVolunteerStats();
        });
    }
    if (addRankBtn && addRankInput) {
        const handler = () => {
            addNewVolunteerRank(addRankInput.value);
        };
        addRankBtn.addEventListener('click', handler);
        addRankInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                handler();
            }
        });
    }
    volunteerFiltersInitialized = true;
}

// Add a new rank value to the available list (owner only)
function addNewVolunteerRank(rawValue) {
    if (!isOwner) return;
    const value = (rawValue || '').trim();
    if (!value) return;
    if (!availableVolunteerRanks.includes(value)) {
        availableVolunteerRanks.push(value);
    }
    setupVolunteerRankFilterOptions();
    renderVolunteerStats();
    const input = document.getElementById('volunteer-rank-add-input');
    if (input) input.value = '';
}

// Build HTML options for rank selects, marking current value as selected
function buildRankOptionsHtml(currentValue) {
    const normalizedCurrent = (currentValue || '').trim() || 'Voluntar';

    const rankSet = new Set(availableVolunteerRanks || []);
    DEFAULT_VOLUNTEER_RANKS.forEach(r => rankSet.add(r));

    const ranks = Array.from(rankSet).sort((a, b) => a.localeCompare(b));

    // Keep "Voluntar" as the first option
    const ordered = ['Voluntar'].concat(ranks.filter(r => r !== 'Voluntar'));

    let html = '';
    ordered.forEach(r => {
        const selected = r === normalizedCurrent ? ' selected' : '';
        const safe = escapeHtml(r);
        html += `<option value="${safe}"${selected}>${safe}</option>`;
    });
    return html;
}

// Change a volunteer's rank from the stats tab (Owner only)
async function changeVolunteerRank(volunteerId, newRank) {
    if (!isOwner || !volunteerId) return;
    showLoading('Schimbăm rangul...');
    try {
        const normalizedRank = (newRank || '').trim() || 'Voluntar';
        const payload = {
            Privilegii: normalizedRank
        };
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to update volunteer rank', res.status, text);
            alert('Rangul nu a putut fi schimbat. Încearcă din nou.');
            return;
        }

        // Update local cache
        allVolunteers = allVolunteers.map(v =>
            v.id === volunteerId ? { ...v, Privilegii: normalizedRank } : v
        );

        if (normalizedRank && !availableVolunteerRanks.includes(normalizedRank)) {
            availableVolunteerRanks.push(normalizedRank);
            setupVolunteerRankFilterOptions();
        }

        renderVolunteerStats();
        renderJourney();
    } catch (err) {
        console.error('Error updating volunteer rank', err);
        alert('Rangul nu a putut fi schimbat. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

// Change a volunteer's departament (Owner only)
async function changeVolunteerDepartament(volunteerId, newDepartament) {
    if (!isOwner || !volunteerId) return;
    showLoading('Schimbăm departamentul...');
    try {
        const dep = (newDepartament || '').trim() || null;
        const payload = { Departament: dep };
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to update departament', res.status, text);
            alert('Departamentul nu a putut fi schimbat. Încearcă din nou.');
            return;
        }
        allVolunteers = allVolunteers.map(v =>
            v.id === volunteerId ? { ...v, Departament: dep } : v
        );
        renderVolunteerStats();
        renderJourney();
    } catch (err) {
        console.error('Error updating departament', err);
        alert('Departamentul nu a putut fi schimbat. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

// Render owner-only volunteer stats tab
function renderVolunteerStats() {
    const container = document.getElementById('volunteer-stats-content');
    if (!container) return;

    if (!allVolunteers || allVolunteers.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Nu există voluntari încă.</p></div>';
        return;
    }

    const searchInput = document.getElementById('volunteer-search');
    const rankSelect = document.getElementById('volunteer-rank-filter');
    const searchTerm = (searchInput?.value || '').toLowerCase().trim();
    const selectedRank = (rankSelect?.value || '').trim();

    const filtered = allVolunteers.filter(v => {
        const name = (v.NumeComplet || '').toLowerCase();
        const email = (v.Email || '').toLowerCase();
        const rank = (v.Privilegii || '').trim();

        const matchesSearch = !searchTerm ||
            name.includes(searchTerm) ||
            email.includes(searchTerm);

        const matchesRank = !selectedRank || rank === selectedRank;

        return matchesSearch && matchesRank;
    });

    // Cei cu ore de confirmat apar primii (cei cu cele mai multe ore în așteptare sus).
    const orePending = v => getOwnerPendingItems((v.Email || '').toLowerCase())
        .reduce((sum, p) => sum + Number(p.Hours || 0), 0);
    filtered.sort((a, b) => {
        const pa = orePending(a), pb = orePending(b);
        if ((pa > 0) !== (pb > 0)) return pb > 0 ? 1 : -1;
        if (pa !== pb) return pb - pa;
        return String(a.NumeComplet || a.Email || '').localeCompare(String(b.NumeComplet || b.Email || ''), 'ro');
    });

    renderApproveAllBanner();

    if (filtered.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Niciun voluntar nu corespunde căutării.</p></div>';
        return;
    }

    container.innerHTML = filtered.map(v => {
        const email = (v.Email || '').toLowerCase();
        const checklistDone = email && checklistCompletionCounts[email] ? checklistCompletionCounts[email] : 0;
        const pending = Number(v.OreNeaprobate || 0);
        const pendingItems = (pendingParticipationsForOwner || [])
            .filter(p => (p.VolunteerEmail || '').toLowerCase() === email && (p.Status || '').toLowerCase() === 'pending');

        const pendingHtml = pendingItems.length === 0
            ? `<div style="margin-top: 6px; font-size: 0.8rem; color: var(--gray);">Nicio activitate în așteptare</div>`
            : `
                <div style="margin-top: 8px;">
                    <div class="vol-pending-head">
                        <span>Ore de confirmat</span>
                        ${pendingItems.length > 1 ? `<button class="volunteer-rank-add-btn vol-approve-all-btn" onclick="approveAllPendingHours('${escapeHtml(email)}')">✓ Aprobă tot (${formatHours(pendingItems.reduce((s, p) => s + Number(p.Hours || 0), 0))} ore)</button>` : ''}
                    </div>
                    ${pendingItems.map(item => `
                        <div class="hours-item" style="padding: 10px 12px; margin: 6px 0; border: 1px solid rgba(255,193,7,0.35); border-radius: 10px; background: rgba(255,193,7,0.08);">
                            <div style="display:flex; align-items:center; justify-content:space-between; gap: 12px;">
                                <div style="min-width:0;">
                                    <div style="font-weight: 600; color: var(--dark-gray); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                        ${escapeHtml(item.ActivityName || 'Activitate')}
                                    </div>
                                    <div style="font-size: 0.8rem; color: var(--gray); margin-top: 2px;">
                                        ${formatHours(Number(item.Hours || 0))} ore
                                    </div>
                                </div>
                                <div style="display:flex; gap: 8px; flex-shrink:0;">
                                    <button class="volunteer-rank-add-btn" style="padding: 6px 10px;" onclick="approveParticipation(${item.id})">Aprobă</button>
                                    <button class="volunteer-rank-add-btn" style="padding: 6px 10px; background: rgba(244,67,54,0.12); border: 2px solid rgba(244,67,54,0.25);" onclick="declineParticipation(${item.id})">Respinge</button>
                                </div>
                            </div>
                        </div>
                    `).join('')}
                </div>
            `;
        return `
        <div class="payment-item${pendingItems.length ? ' payment-item--has-pending' : ''}">
            <div class="payment-item-info">
                <div class="payment-item-description">${escapeHtml(v.NumeComplet || v.Email || 'Necunoscut')}${pendingItems.length ? ` <span class="vol-pending-badge">${pendingItems.length} de confirmat</span>` : ''}</div>
                <div class="payment-item-date">${escapeHtml(v.Email || '')}</div>
                <div style="margin-top: 4px; font-size: 0.8rem; color: var(--gray);">
                    Telefon: <strong>${escapeHtml(v.Telefon || '—')}</strong>
                </div>
                <div style="margin-top: 4px; font-size: 0.8rem; color: var(--gray);">
                    Disponibilitate: <strong>${escapeHtml(v.Disponibilitate || '—')}</strong>
                </div>
                <div style="margin-top: 4px; font-size: 0.8rem; color: var(--gray);">
                    Sarcini din checklist terminate: <strong>${checklistDone}</strong>
                </div>
                <div style="margin-top: 4px; font-size: 0.8rem; color: var(--gray);">
                    Ore în așteptare: <strong>${pending.toFixed(1)}</strong>
                </div>
                <div style="margin-top: 4px; font-size: 0.8rem; color: var(--gray);">
                    Voluntariat Intern/Extern: <strong>${Number(v.OreAprobateV2 || 0).toFixed(1)}</strong> aprobate · <strong>${Number(v.OreNeaprobateV2 || 0).toFixed(1)}</strong> în așteptare
                </div>
                ${pendingHtml}
                <div style="margin-top: 6px; display: flex; align-items: center; gap: 8px;">
                    <span style="font-size: 0.85rem; color: var(--gray);">Rang:</span>
                    <select class="volunteer-rank-select" onchange="changeVolunteerRank(${v.id}, this.value)">
                        ${buildRankOptionsHtml(v.Privilegii || '')}
                    </select>
                </div>
                ${(String(v.Privilegii || '').trim() && String(v.Privilegii || '').trim() !== 'Voluntar') ? `
                    <div style="margin-top: 6px; display: flex; align-items: center; gap: 8px;">
                        <span style="font-size: 0.85rem; color: var(--gray);">Departament:</span>
                        <select class="volunteer-rank-select" onchange="changeVolunteerDepartament(${v.id}, this.value)">
                            <option value="">—</option>
                            ${DEPARTAMENT_OPTIONS.map(opt => {
                                const sel = (normalizeDepartament(v.Departament) === opt) ? ' selected' : '';
                                const safe = escapeHtml(opt);
                                return `<option value="${safe}"${sel}>${safe}</option>`;
                            }).join('')}
                        </select>
                    </div>
                ` : ``}
            </div>
            <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
                <span class="payment-item-amount">${Number(v.OreVoluntariat || 0).toFixed(1)} h</span>
                <span style="font-size: 0.8rem; color: var(--gray);">Ultima plată: —</span>
            </div>
        </div>
    `;
    }).join('');
}

// Bannerul de sus din lista de voluntari: câte cereri sunt de confirmat + „Aprobă tot”.
function renderApproveAllBanner() {
    const host = document.getElementById('volunteer-approve-all');
    if (!host) return;
    const items = getOwnerPendingItems('');
    if (items.length === 0) {
        host.innerHTML = '';
        return;
    }
    const oameni = new Set(items.map(p => (p.VolunteerEmail || '').toLowerCase())).size;
    const ore = items.reduce((sum, p) => sum + Number(p.Hours || 0), 0);
    host.innerHTML = `
        <div class="vol-approve-banner">
            <div>
                <strong>${items.length} ${items.length === 1 ? 'cerere' : 'cereri'} de ore de confirmat</strong>
                <div class="vol-approve-banner-sub">${oameni} ${oameni === 1 ? 'voluntar' : 'voluntari'} · ${formatHours(ore)} ore în total</div>
            </div>
            <button type="button" class="submit-btn vol-approve-banner-btn" onclick="approveAllPendingHours('')">✓ Aprobă toate orele</button>
        </div>`;
}

async function loadCurrentVolunteerHoursFromSupabase() {
    myHourRequests = null; // „Detalii ore” se reîncarcă la următoarea afișare
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;
    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) {
            // Backwards-compatible retry if V2 columns don't exist yet
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreVoluntariat,OreNeaprobate`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
        }
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        currentVolunteerHoursApproved = Number(row?.OreVoluntariat || 0);
        currentVolunteerHoursPending = Number(row?.OreNeaprobate || 0);
        currentVolunteerHoursPendingV2 = Number(row?.OreNeaprobateV2 || 0);
        currentVolunteerHoursApprovedV2 = Number(row?.OreAprobateV2 || 0);
    } catch (err) {
        console.error('Error loading current volunteer hours', err);
    }
}

async function ensureVolunteerRowExistsForCurrentUser() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return null;

    const name = (user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name)) || email;

    try {
        const checkRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!checkRes.ok) return null;
        const rows = await checkRes.json();
        if (rows.length > 0) return rows[0];

        const insertPayload = {
            NumeComplet: name,
            Email: email,
            OreVoluntariat: 0,
            OreNeaprobate: 0,
            Privilegii: 'Voluntar'
        };
        const insertRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(insertPayload)
        });
        if (!insertRes.ok) return null;
        const inserted = await insertRes.json();
        return inserted && inserted[0] ? inserted[0] : null;
    } catch (err) {
        console.error('Error ensuring volunteer row exists', err);
        return null;
    }
}

// Upsert extra fields into Voluntari row for current user (Telefon, Disponibilitate, Departament, etc.)
async function upsertVolunteerFieldsForCurrentUser(fields) {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    const cleaned = {};
    Object.keys(fields || {}).forEach(k => {
        const v = fields[k];
        if (v === undefined) return;
        cleaned[k] = v === null ? null : String(v).trim();
    });
    if (Object.keys(cleaned).length === 0) return;

    const existing = await ensureVolunteerRowExistsForCurrentUser();
    const volunteerId = existing?.id;

    // PATCH by email if id is missing (shouldn't happen, but safe)
    const filter = volunteerId ? `id=eq.${volunteerId}` : `Email=eq.${encodeURIComponent(email)}`;

    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?${filter}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(cleaned)
        });
        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to update Voluntari fields', res.status, text);
        }
    } catch (err) {
        console.error('Error updating Voluntari fields', err);
    }
}

async function addPendingHoursForCurrentVolunteer(hoursToAdd) {
    const hours = Number(hoursToAdd || 0);
    if (!hours) return;

    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    await ensureVolunteerRowExistsForCurrentUser();

    // Read current pending hours, then PATCH with new value (avoids requiring SQL RPC)
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreNeaprobate`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        if (!row?.id) return;
        const currentPending = Number(row.OreNeaprobate || 0);
        const nextPending = currentPending + hours;

        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${row.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ OreNeaprobate: nextPending })
        });
        if (!patchRes.ok) return;
        currentVolunteerHoursPending = nextPending;
    } catch (err) {
        console.error('Error adding pending hours', err);
    }
}

async function addPendingHoursV2ForCurrentVolunteer(hoursToAdd) {
    const hours = Number(hoursToAdd || 0);
    if (!hours) return;

    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    await ensureVolunteerRowExistsForCurrentUser();

    try {
        // Read current pending hours, then PATCH with new value
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreNeaprobateV2`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to read OreNeaprobateV2', res.status, text);
            return;
        }

        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        if (!row?.id) return;
        const currentPending = Number(row.OreNeaprobateV2 || 0);
        const nextPending = currentPending + hours;

        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${row.id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ OreNeaprobateV2: nextPending })
        });
        if (!patchRes.ok) {
            const text = await patchRes.text();
            console.error('Failed to update OreNeaprobateV2', patchRes.status, text);
            return;
        }
        currentVolunteerHoursPendingV2 = nextPending;
    } catch (err) {
        console.error('Error adding pending hours V2', err);
    }
}

async function approveVolunteerPendingHours(volunteerId) {
    if (!isOwner || !volunteerId) return;
    showLoading('Aprobăm orele...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}&select=id,OreVoluntariat,OreNeaprobate`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        if (!row) return;

        const approved = Number(row.OreVoluntariat || 0);
        const pending = Number(row.OreNeaprobate || 0);
        if (pending <= 0) return;

        const patchRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({
                OreVoluntariat: approved + pending,
                OreNeaprobate: 0
            })
        });
        if (!patchRes.ok) {
            const text = await patchRes.text();
            console.error('Failed to approve hours', patchRes.status, text);
            alert('Orele nu au putut fi aprobate. Încearcă din nou.');
            return;
        }

        await loadAllVolunteersForOwner();
        await loadCurrentVolunteerHoursFromSupabase();
        renderAll();
    } catch (err) {
        console.error('Error approving pending hours', err);
        alert('Orele nu au putut fi aprobate. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

async function loadPendingParticipationsForOwner() {
    if (!isOwner) return;
    try {
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityId,ActivityName,Hours,Status,${encodeURIComponent(PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY)}&Status=eq.Pending&or=${encodeURIComponent(`("${PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY}".eq.Acepted,ActivityId.is.null)`)}`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) {
            // fallback to alternative no-space column name
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityId,ActivityName,Hours,Status,${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK}&Status=eq.Pending&or=${encodeURIComponent(`(${PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK}.eq.Acepted,ActivityId.is.null)`)}`, {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            });
            if (!res.ok) {
                pendingParticipationsForOwner = [];
                return;
            }
        }
        pendingParticipationsForOwner = await res.json();
    } catch (err) {
        console.error('Error loading pending participations', err);
        pendingParticipationsForOwner = [];
    }
}

async function createPendingParticipationForCurrentUser(activity) {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    if (!email || !activity?.supabase_id) return;

    const hours = Number(activity.hours || 0);
    if (!hours) return;

    try {
        const organiserEmail = await resolveVolunteerEmail(activity.inchargeEmail || activity.incharge || activity.organiser);
        let payload = {
            VolunteerEmail: email,
            ActivityId: activity.supabase_id,
            ActivityName: activity.name || '',
            Hours: hours,
            Status: 'Pending',
            [PARTICIPATION_ORGANISER_COLUMN]: organiserEmail || null,
            [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: 'Pending'
        };
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            const text = await res.text();
            // fallback to OrganiserApproved if column with space does not exist
            payload = {
                ...payload,
                [PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK]: 'Pending'
            };
            delete payload[PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY];
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Prefer': 'return=representation'
                },
                body: JSON.stringify(payload)
            });
            if (!res.ok) {
                const text2 = await res.text();
                console.error('Failed to create participation record', res.status, text, text2);
                return;
            }
        }
    } catch (err) {
        console.error('Error creating participation record', err);
        return;
    }

    // Keep aggregate pending hours in Voluntari for fast display
    await addPendingHoursForCurrentVolunteer(hours);
}

// Custom pending participation (no ActivityId), used for Voluntariat Intern/Extern.
// Coloana Participari.DataActivitate (supabase/participari-data.sql). Dacă nu există încă,
// data se pune în numele cererii, ca fondatorii să o vadă oricum.
const PARTICIPATION_DATE_COLUMN = 'DataActivitate';

function formatShortDate(iso) {
    if (!iso) return '';
    const d = new Date(`${String(iso).slice(0, 10)}T12:00:00`);
    if (isNaN(d)) return '';
    return d.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' });
}

async function createCustomPendingParticipation(activityName, hoursValue, dateIso) {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    if (!email) return;

    const name = (activityName || '').trim();
    const hours = Number(hoursValue || 0);
    if (!name || !hours) return;

    await ensureVolunteerRowExistsForCurrentUser();

    try {
        const payload = {
            VolunteerEmail: email,
            ActivityId: null,
            ActivityName: name,
            Hours: hours,
            Status: 'Pending'
        };
        if (dateIso) payload[PARTICIPATION_DATE_COLUMN] = dateIso;
        const post = (body) => supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(body)
        });
        let res = await post(payload);
        if (!res.ok && dateIso) {
            const text = await res.clone().text();
            if (text.includes(PARTICIPATION_DATE_COLUMN)) {
                // Coloana nu există încă: data merge în nume.
                const fallback = { ...payload, ActivityName: `${name} · ${formatShortDate(dateIso)}` };
                delete fallback[PARTICIPATION_DATE_COLUMN];
                res = await post(fallback);
            }
        }
        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to create custom participation record', res.status, text);
            alert('Nu s-a putut trimite spre aprobare. Încearcă din nou.');
            return;
        }
    } catch (err) {
        console.error('Error creating custom participation record', err);
        alert('Nu s-a putut trimite spre aprobare. Încearcă din nou.');
        return;
    }

    await addPendingHoursV2ForCurrentVolunteer(hours);
}

// Aprobă o singură cerere de ore (fără reîncărcare). Întoarce true dacă a reușit.
// Recitește de fiecare dată rândul din Voluntari, deci se poate apela de mai multe ori la rând.
async function approveParticipationCore(participationId) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}&select=*`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return false;
    const rows = await res.json();
    const row = rows && rows[0] ? rows[0] : null;
    if (!row || (row.Status || '').toLowerCase() !== 'pending') return false;

    const email = (row.VolunteerEmail || '').trim().toLowerCase();
    const hours = Number(row.Hours || 0);
    if (!email || !hours) return false;

    const isV2 = isVolunteeringEntry(row);

    const vRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
    });
    if (!vRes.ok) return false;
    const vRows = await vRes.json();
    const vRow = vRows && vRows[0] ? vRows[0] : null;
    if (!vRow?.id) return false;

    const approved = Number(vRow.OreVoluntariat || 0);
    const pending = Number(vRow.OreNeaprobate || 0);
    const pendingV2 = Number(vRow.OreNeaprobateV2 || 0);
    const approvedV2 = Number(vRow.OreAprobateV2 || 0);

    const volunteerPayload = isV2
        ? { OreNeaprobateV2: Math.max(0, pendingV2 - hours), OreAprobateV2: approvedV2 + hours }
        : { OreVoluntariat: approved + hours, OreNeaprobate: Math.max(0, pending - hours) };

    // Întâi marcăm cererea ca aprobată, ca să nu poată fi numărată de două ori.
    const pRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}&Status=eq.Pending`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
        body: JSON.stringify({ Status: 'Approved' })
    });
    if (!pRes.ok) return false;
    const changed = await pRes.json().catch(() => []);
    if (Array.isArray(changed) && changed.length === 0) return false;

    const uRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${vRow.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(volunteerPayload)
    });
    return uRes.ok;
}

async function approveParticipation(participationId) {
    if (!isOwner || !participationId) return;
    showLoading('Aprobăm...');
    try {
        const ok = await approveParticipationCore(participationId);
        if (!ok) alert('Nu s-a putut aproba. Încearcă din nou.');
        await loadAllVolunteersForOwner();
        await loadCurrentVolunteerHoursFromSupabase();
        renderAll();
    } catch (err) {
        console.error('Error approving participation', err);
        alert('Nu s-a putut aproba. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

// Cererile de ore în așteptare (doar cele confirmate deja de organizator).
function getOwnerPendingItems(email) {
    return (pendingParticipationsForOwner || []).filter(p =>
        (p.Status || '').toLowerCase() === 'pending' &&
        (!email || (p.VolunteerEmail || '').toLowerCase() === email)
    );
}

// Aprobă toate orele în așteptare: ale unui voluntar (email) sau ale tuturor (fără email).
// Cere dublă confirmare.
async function approveAllPendingHours(email) {
    if (!isOwner) return;
    const target = (email || '').toLowerCase();
    const items = getOwnerPendingItems(target);
    if (items.length === 0) return;
    const totalOre = items.reduce((sum, p) => sum + Number(p.Hours || 0), 0);
    const volunteer = target ? (allVolunteers || []).find(v => (v.Email || '').toLowerCase() === target) : null;
    const cui = target ? (volunteer?.NumeComplet || target) : `${new Set(items.map(p => (p.VolunteerEmail || '').toLowerCase())).size} voluntari`;

    if (!confirm(`Aprobi toate cele ${items.length} cereri (${formatHours(totalOre)} ore) pentru ${cui}?`)) return;
    if (!confirm(`Ești sigur? Orele se adaugă imediat la voluntari și nu se pot anula din aplicație.\n\nApasă OK ca să aprobi ${formatHours(totalOre)} ore.`)) return;

    showLoading(`Aprobăm ${items.length} cereri...`);
    let reusite = 0;
    try {
        for (const item of items) {
            try {
                if (await approveParticipationCore(item.id)) reusite++;
            } catch (e) {
                console.error('Aprobare eșuată pentru', item.id, e);
            }
        }
        await loadAllVolunteersForOwner();
        await loadCurrentVolunteerHoursFromSupabase();
        renderAll();
    } finally {
        hideLoading();
    }
    if (reusite < items.length) {
        alert(`Am aprobat ${reusite} din ${items.length} cereri. Celelalte nu au mers; încearcă din nou pentru ele.`);
    }
}

async function declineParticipation(participationId) {
    if (!isOwner || !participationId) return;
    showLoading('Respingem...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}&select=*`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        if (!row || (row.Status || '').toLowerCase() !== 'pending') return;

        const email = (row.VolunteerEmail || '').trim().toLowerCase();
        const hours = Number(row.Hours || 0);
        if (!email || !hours) return;

        const isV2 = isVolunteeringEntry(row);

        let vRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreNeaprobate,OreNeaprobateV2`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!vRes.ok) return;
        const vRows = await vRes.json();
        const vRow = vRows && vRows[0] ? vRows[0] : null;
        if (!vRow?.id) return;

        const pending = Number(vRow.OreNeaprobate || 0);
        const pendingV2 = Number(vRow.OreNeaprobateV2 || 0);
        const nextPending = Math.max(0, pending - hours);
        const nextPendingV2 = Math.max(0, pendingV2 - hours);

        const volunteerPayload = isV2
            ? { OreNeaprobateV2: nextPendingV2 }
            : { OreNeaprobate: nextPending };

        await Promise.all([
            supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${vRow.id}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(volunteerPayload)
            }),
            supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify({ Status: 'Declined' })
            })
        ]);

        await loadAllVolunteersForOwner();
        await loadCurrentVolunteerHoursFromSupabase();
        renderAll();
    } catch (err) {
        console.error('Error declining participation', err);
        alert('Nu s-a putut respinge. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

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

// Make functions available globally for onclick handlers
window.deleteActivity = deleteActivity;
window.selectActivityForJoin = selectActivityForJoin;
window.showParticipants = showParticipants;
window.changeVolunteerRank = changeVolunteerRank;
window.changeVolunteerDepartament = changeVolunteerDepartament;
window.approveAllPendingHours = approveAllPendingHours;
window.approveVolunteerPendingHours = approveVolunteerPendingHours;
window.approveParticipation = approveParticipation;
window.declineParticipation = declineParticipation;
window.setOrganiserApproval = setOrganiserApproval;
window.openQuickJoinModal = openQuickJoinModal;

