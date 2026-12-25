async function loadData(profil) {
    const incarcari = [loadActivitiesFromSupabase(), loadChecklistFromSupabase()];
    if (profil && Object.hasOwn(profil, 'OreVoluntariat')) aplicaOreProfil(profil);
    else incarcari.push(loadCurrentVolunteerHoursFromSupabase());
    await Promise.all(incarcari);

    if (isOwner) {
        renderVolunteerStats();
    }
}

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
            activitatiEroare = true;
            return;
        }

        const rows = await res.json();
        if (rows && rows.length > 0) {
            activityInchargeColumnAvailable = Object.prototype.hasOwnProperty.call(rows[0], ACTIVITY_INCHARGE_COLUMN);
        }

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
                date: row.Data || ziuaDeAzi(),
                hours: parseFloat(row.Ore) || 0,
                organiser: row.Organizatori || '',
                facilitatorEmail: String(row[ACTIVITY_FACILITATOR_COLUMN] || '').trim().toLowerCase(),
                incharge: row[ACTIVITY_INCHARGE_COLUMN] || '',
                inchargeEmail: row[ACTIVITY_INCHARGE_COLUMN] ? '' : String(row[ACTIVITY_FACILITATOR_COLUMN] || '').trim().toLowerCase(),
                location: row.Locatie || '',
                timeInterval: row["Ora Organizarii"] || '',
                specialChecklistName: row[ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN] || '',
                isChecklistSpecial: !!row[ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN],
                supabase_id: row.id,
                participantsText,
                participantsCount: new Set(participantList).size,
                departments,
                departmentsText: departmentsToStorageString(departments)
            };
        });
        
        activitatiEroare = false;
        buildMyActivities();
    } catch (err) {
        console.error('Error loading activities from Supabase', err);
        activitatiEroare = true;
    }
}

function activitatiIndisponibile() {
    return activitatiEroare && !currentActivities.length;
}

function eroareActivitatiHtml() {
    return `<div class="empty-state" role="alert">
        <p>Lista de activități nu s-a putut încărca. Verifică internetul.</p>
        <button type="button" class="hk-link-btn" onclick="reincarcaActivitatile(this)">Încearcă din nou</button>
    </div>`;
}

async function reincarcaActivitatile(buton) {
    buton.disabled = true;
    buton.textContent = 'Se încarcă…';
    await loadActivitiesFromSupabase();
    renderAll();
}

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

function isMyFacilitatedActivity(activity) {
    if (!isFacilitator || !activity) return false;
    const user = getCurrentUser();
    const email = (user?.email || '').trim().toLowerCase();
    const name = (getUserDisplayName(user) || '').trim().toLowerCase();
    return activitateFacilitataDe(activity, email, name);
}

function activitateFacilitataDe(activity, email, name) {
    if (activity.facilitatorEmail) return activity.facilitatorEmail === email;
    const org = String(activity.organiser || '').trim().toLowerCase();
    return (!!email && org === email)
        || (!!name && !name.includes('@') && org === name);
}
let activityInchargeColumnAvailable = null;
let activityFacilitatorColumnAvailable = null;
let editingActivityId = null;

async function resolveVolunteerEmail(identifier) {
    const raw = String(identifier || '').trim();
    if (!raw) return '';
    if (raw.includes('@')) return raw.toLowerCase();

    const cached = (allVolunteers || []).find(v =>
        String(v?.NumeComplet || '').trim().toLowerCase() === raw.toLowerCase()
    );
    if (cached?.Email) return String(cached.Email).trim().toLowerCase();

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

let ultimaEroareActivitate = '';
function explicaEroareaActivitatii() {
    const t = String(ultimaEroareActivitate || '');
    ultimaEroareActivitate = '';
    if (/row-level security|42501|permission denied/i.test(t)) {
        const m = t.match(/"message"\s*:\s*"([^"]+)"/);
        return m && !/row-level security/i.test(m[1]) ? m[1] : 'Nu ai voie să pui activități în departamentul ales.';
    }
    if (/JWT|401/i.test(t)) return 'Sesiunea a expirat. Ieși din cont și intră din nou.';
    if (/date|time|invalid input/i.test(t)) return 'Verifică data și orele.';
    const m = t.match(/"message"\s*:\s*"([^"]+)"/);
    return m ? 'Motiv: ' + m[1] : 'Verifică internetul și încearcă din nou.';
}

async function syncActivityToSupabase(type, activity) {
    try {
        const payload = {
            Nume: activity.name,
            Descriere: activity.description,
            Data: activity.date,
            Ore: activity.hours,
            Locatie: activity.location || null,
            Organizatori: activity.organiser || activity.incharge || null,
            "Ora Organizarii": activity.timeInterval || null,
            Participanti: activity.participantsText || null,
            [ACTIVITY_DEPARTMENT_COLUMN]: activity.departmentsText != null ? activity.departmentsText : null,
            [ACTIVITY_SPECIAL_CHECKLIST_NAME_COLUMN]: activity.specialChecklistName || null
        };
        if (activityInchargeColumnAvailable !== false) {
            payload[ACTIVITY_INCHARGE_COLUMN] = activity.incharge || null;
        }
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
                ultimaEroareActivitate = text2 || text;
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

async function addParticipantToActivitySupabase(activity) {
    const user = getCurrentUser();
    if (!user || !activity?.supabase_id) throw new Error('Lipsesc datele înscrierii.');

    const participantKey = (user.email || '').trim().toLowerCase() || null;

    if (!participantKey) throw new Error('Lipsește adresa de email.');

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
        throw new Error(`Înscriere respinsă (HTTP ${patchRes.status}).`);
    }
}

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
        payload[ACTIVITY_INCHARGE_COLUMN] = activity.incharge || null;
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
            ultimaEroareActivitate = await res.text();
            console.error('Activity update failed', res.status, ultimaEroareActivitate);
            return false;
        }
        const rows = await res.json().catch(() => []);
        return Array.isArray(rows) ? rows.length > 0 : true;
    } catch (err) {
        console.error('Activity update failed', err);
        return false;
    }
}

async function mutaPrezenteleNeconfirmate(id, veche, noua) {
    if (!isOwner || !veche) return true;
    const responsabil = a => resolveVolunteerEmail(a.inchargeEmail || a.incharge || a.organiser);
    const [inainte, acum] = await Promise.all([responsabil(veche), responsabil(noua)]);
    if (!acum || acum === inainte) return true;
    try {
        const aprobare = encodeURIComponent(PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY);
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?ActivityId=eq.${id}&Status=eq.Pending&${aprobare}=eq.Pending&VolunteerEmail=neq.${encodeURIComponent(acum)}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ [PARTICIPATION_ORGANISER_COLUMN]: acum })
        });
        return res.ok;
    } catch (err) {
        console.error('Mutarea prezențelor', err);
        return false;
    }
}

async function addActivity(type) {
    if (type !== 'current') {
        console.warn('Use join activity modal to join activities');
        return;
    }
    
    const greseala = typeof valideazaFormularulActivitatii === 'function' ? valideazaFormularulActivitatii() : '';
    if (greseala) { arataEroareaActivitatii(greseala); return; }
    if (typeof arataEroareaActivitatii === 'function') arataEroareaActivitatii('');

    const name = document.getElementById('activity-name').value.trim();
    const description = document.getElementById('activity-description').value;
    const date = document.getElementById('activity-date').value;
    const hours = parseFloat(document.getElementById('activity-hours').value);
    const organiser = (document.getElementById('activity-organiser').value || '').trim();
    const organiserEmail = (document.getElementById('activity-organiser-email')?.value || '').trim().toLowerCase();
    const incharge = (document.getElementById('activity-incharge').value || '').trim();
    const inchargeEmail = (document.getElementById('activity-incharge-email')?.value || '').trim().toLowerCase()
        || await resolveVolunteerEmail(incharge);
    if (incharge && !inchargeEmail) {
        arataEroareaActivitatii('Alege din listă cine confirmă prezența sau lasă câmpul gol.');
        return;
    }
    const location = document.getElementById('activity-location').value;
    const timeInterval = document.getElementById('activity-time-interval').value;

    const rawParticipants = (document.getElementById('activity-participants-emails')?.value || '').trim();
    const pickedParticipants = rawParticipants
        ? rawParticipants.split(',').map(x => x.trim().toLowerCase()).filter(Boolean)
        : [];
    const initialParticipantSet = new Set(pickedParticipants);
    if (organiserEmail) initialParticipantSet.add(organiserEmail);
    const participantsText = Array.from(initialParticipantSet).join(', ');

    const checklistValueInput = document.getElementById('activity-checklist-value');
    const selectedChecklistName = (checklistValueInput?.value || '').trim();
    const isChecklistSpecial = !!selectedChecklistName;

    const selectedDepts = Array.from(document.querySelectorAll('.activity-dept-checkbox:checked'))
        .map(cb => cb.value)
        .filter(d => DEPARTAMENT_OPTIONS.includes(d));
    const departmentsText = departmentsToStorageString(selectedDepts);
    if (!isOwner) {
        const allowed = departmentsICanOrganize();
        if (!selectedDepts.some(d => allowed.includes(d))) {
            arataEroareaActivitatii(allowed.length
                ? `Alege departamentul. Poți pune activități doar unde ești șef: ${allowed.join(', ')}.`
                : 'Poți pune activități doar dacă ești șef de departament. Roagă fondatoarele să te treacă la un departament.');
            return;
        }
    }

    const finalOrganiser = organiser || incharge;
    if (!finalOrganiser) {
        arataEroareaActivitatii('Alege un organizator din listă (scrie numele și apasă pe el).');
        return;
    }

    const activity = {
        name,
        description,
        date,
        hours,
        organiser: finalOrganiser,
        incharge: inchargeEmail,
        inchargeEmail: inchargeEmail || organiserEmail,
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
            const veche = currentActivities.find(a => a.supabase_id === id);
            const ok = await updateActivityInSupabase(id, activity);
            if (!ok) {
                arataEroareaActivitatii('Modificările nu au putut fi salvate. ' + explicaEroareaActivitatii());
                return;
            }
            if (!await mutaPrezenteleNeconfirmate(id, veche, activity)) {
                alert('Activitatea a fost salvată, dar prezențele neconfirmate au rămas la responsabilul de dinainte.');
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
        const supaResult = await syncActivityToSupabase(type, activity);
        if (supaResult && supaResult.id) {
            await loadActivitiesFromSupabase();
            if (isFacilitator && typeof incarcaParticipantiiMei === 'function') {
                await incarcaParticipantiiMei();
                renderActivitatileMele();
            }
            renderAll();
            closeModal();
        } else {
            arataEroareaActivitatii('Activitatea nu a putut fi adăugată. ' + explicaEroareaActivitatii());
        }
    } finally {
        hideLoading();
    }
}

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

async function deleteActivity(type, id) {
    if (type === 'current') {
        const act = currentActivities.find(a => a.id === id || a.supabase_id === id);
        if (!canManageActivity(act)) return;
        if (!confirm(`Ștergi activitatea „${act.name || ''}”? Elevii nu o vor mai vedea.`)) return;
    }
    showLoading('Ștergem...');
    try {
        if (type === 'current') {
            const activity = currentActivities.find(a => a.id === id || a.supabase_id === id);
            if (activity && activity.supabase_id) {
                const sters = await deleteActivityFromSupabase(activity.supabase_id);
                if (!sters) alert('Activitatea nu a putut fi ștearsă.');
                await loadActivitiesFromSupabase();
            }
        } else {
            const activity = myActivities.find(a => a.id === id || a.my_activity_id === id);
            if (activity && activity.supabase_id) {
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

function isJoinedActivity(activity) {
    return (myActivities || []).some(m => m.supabase_id === activity.supabase_id);
}

async function fetchVolunteerInfoForParticipants(participants) {
    const list = (participants || []).map(x => (x || '').trim()).filter(Boolean);
    const map = {};
    list.forEach(x => {
        map[x.toLowerCase()] = { displayName: x, rank: null, phone: null, department: null };
    });
    if (list.length === 0) return map;

    const orParts = [];
    list.forEach(val => {
        const safe = val.replace(/,/g, '');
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

        try {
            const volunteerEmail = await resolveVolunteerEmail(identifier);

            if (volunteerEmail) {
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
                    const participationPayload = {
                        VolunteerEmail: volunteerEmail,
                        ActivityId: activity.supabase_id,
                        ActivityName: activity.name || '',
                        Hours: Number(activity.hours || 0),
                        Status: 'Pending',
                        [PARTICIPATION_ORGANISER_COLUMN]: organiserEmail || null,
                        [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: 'Pending'
                    };

                    const pRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*`, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Prefer': 'return=representation'
                        },
                        body: JSON.stringify(participationPayload)
                    });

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
