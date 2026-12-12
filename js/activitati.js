// =====================================================================
//  Activitățile, partea de date: încărcarea din Supabase, crearea, modificarea, ștergerea,
//  înscrierea / retragerea și informațiile despre participanți.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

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

// Este utilizatorul înscris la această activitate?
function isJoinedActivity(activity) {
    return (myActivities || []).some(m => m.supabase_id === activity.supabase_id);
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
