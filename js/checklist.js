// =====================================================================
//  Checklistul: sarcinile din ChecklistACTIVITYS, legătura cu activitățile și bifarea automată.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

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
