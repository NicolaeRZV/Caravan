const VOLUNTEER_PLACES = [
    'Concordia Casa Alexandra',
    'Concordia Casa Austria',
    'Filarmonica Ploiești',
    'Republic Fest'
];
const VOLUNTEER_PLACE_OTHER = '__altele__';

function isVolunteeringEntry(row) {
    const noActivity = !row.ActivityId || String(row.ActivityId).trim() === '';
    return noActivity && /^Voluntariat (Intern|Extern)\b/.test(String(row.ActivityName || '').trim());
}

function renderQuickVolunteerHours() {
    const host = document.getElementById('quick-volunteer-hours');
    if (!host) return;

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

        const res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityName,Hours,Status,${encodedStatusCol},${PARTICIPATION_ORGANISER_COLUMN}&${PARTICIPATION_ORGANISER_COLUMN}=eq.${who}&${encodedStatusCol}=eq.Pending&Status=eq.Pending`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            }
        );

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

let noShowNotice = '';

function renderMyActivitys() {
    const host = document.getElementById('my-activitys-list');
    if (!host) return;
    const note = noShowNotice
        ? `<p class="form-hint form-hint--ok" role="status">${escapeHtml(noShowNotice)}</p>`
        : '';
    if (!pendingPresenceApprovalsForIncharge.length) {
        host.innerHTML = note + '<div class="empty-state"><p>Nu ai prezențe de confirmat.</p></div>';
        return;
    }

    host.innerHTML = note + pendingPresenceApprovalsForIncharge.map(item => `
        <div class="vol-ora">
            <div class="vol-ora-text">
                <div class="vol-ora-nume">${escapeHtml(item.ActivityName || 'Activitate')}</div>
                <div class="vol-ora-detalii">
                    Voluntar: <strong>${escapeHtml(item.VolunteerEmail || '—')}</strong> · ${Number(item.Hours || 0).toFixed(1)}h
                </div>
            </div>
            <div class="vol-ora-butoane">
                <button class="volunteer-rank-add-btn" onclick="setOrganiserApproval(${item.id}, 'Acepted')">Confirmă</button>
                <button class="volunteer-rank-add-btn vol-ora-respinge" onclick="markVolunteerNoShow(${item.id})" title="Scade 2 ore aprobate, o singură dată">Nu a venit (−2h)</button>
            </div>
        </div>
    `).join('');
}

async function setOrganiserApproval(participationId, nextStatus) {
    if (!participationId) return;
    showLoading('Salvăm prezența...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: nextStatus })
        });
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

async function markVolunteerNoShow(participationId) {
    if (!participationId) return;
    showLoading('Salvăm prezența...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_penalizare_absenta`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify({ p_id: participationId })
        });
        if (!res.ok) {
            const txt = await res.text();
            console.error('Failed to mark no-show', res.status, txt);
            alert('Nu s-a putut marca „nu a venit”. Încearcă din nou.');
            return;
        }
        const payload = await res.json();
        const ore = Number(payload && payload.ore);
        const total = formatHours(Number.isFinite(ore) ? ore : 0);
        noShowNotice = payload && payload.aplicat
            ? `Nu a venit. S-au scăzut 2 ore. Total aprobat: ${total} h.`
            : `Absența era deja marcată. Totalul rămâne ${total} h.`;
        await loadPendingPresenceApprovalsForCurrentUser();
        if (isOwner && typeof loadAllVolunteersForOwner === 'function') {
            await loadAllVolunteersForOwner();
        }
        renderAll();
    } catch (err) {
        console.error('Error marking no-show', err);
        alert('Nu s-a putut marca „nu a venit”. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

let myHourRequests = null;
let myHourRequestsLoading = false;

async function loadMyHourRequests() {
    const email = (getCurrentUser()?.email || '').trim().toLowerCase();
    if (!email || myHourRequestsLoading) return;
    myHourRequestsLoading = true;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=*&VolunteerEmail=eq.${encodeURIComponent(email)}&Status=in.(Approved,Pending,Declined)&order=id.desc&limit=500`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' },
        });
        myHourRequests = res.ok
            ? (await res.json()).filter(r => r.Status !== 'Declined' || esteAbsenta(r))
            : [];
    } catch (e) {
        console.error('Detalii ore: încărcare eșuată', e);
        myHourRequests = [];
    } finally {
        myHourRequestsLoading = false;
    }
    renderTotalHours();
}

function esteAbsenta(row) {
    return String(row['Organiser Aproved'] || row.OrganiserApproved || '') === 'Absent';
}

function hourRequestDate(row) {
    if (row.DataActivitate) return row.DataActivitate;
    const act = (typeof currentActivities !== 'undefined' ? currentActivities : [])
        .find(a => String(a.id) === String(row.ActivityId));
    return act?.date || '';
}

function renderHourRequestGroup(title, rows) {
    const approved = rows.filter(r => r.Status === 'Approved').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const pending = rows.filter(r => r.Status === 'Pending').reduce((s, r) => s + Number(r.Hours || 0), 0);
    const absente = rows.filter(esteAbsenta).length;
    const sorted = rows.map(row => {
        const iso = String(hourRequestDate(row)).slice(0, 10);
        return { row, iso: formatShortDate(iso) ? iso : '' };
    }).sort((a, b) => b.iso.localeCompare(a.iso));

    const items = sorted.length
        ? sorted.map(({row: r, iso}, index) => {
            const month = iso.slice(0, 7);
            let heading = '';
            if (!index || month !== sorted[index - 1].iso.slice(0, 7)) {
                const label = month ? new Date(iso + 'T12:00:00').toLocaleDateString('ro-RO', {
                    month: 'long', year: 'numeric'
                }) : 'Fără dată';
                heading = `<h4 class="ore-luna">${escapeHtml(label)}</h4>`;
            }
            const isVol = isVolunteeringEntry(r);
            const name = isVol
                ? (String(r.ActivityName || '').replace(/^Voluntariat (Intern|Extern)\s*·?\s*/, '').trim()
                    || (/^Voluntariat Intern/.test(r.ActivityName || '') ? 'Voluntariat intern' : 'Voluntariat extern'))
                : (r.ActivityName || 'Activitate');
            const kind = isVol ? (/^Voluntariat Intern/.test(r.ActivityName || '') ? 'Intern' : 'Extern') : '';
            const date = formatShortDate(iso);
            const meta = [kind, date].filter(Boolean).join(' · ');
            if (esteAbsenta(r)) {
                return `${heading}
                <div class="hours-item hours-item--absent">
                    <span class="hours-item-name">${escapeHtml(name)}<small class="hours-item-meta">${escapeHtml([date, 'organizatorul a marcat că nu ai venit'].filter(Boolean).join(' · '))}</small></span>
                    <span class="hours-item-value">−2 ore <span class="vol-status vol-status--absent">Nu ai venit</span></span>
                </div>`;
            }
            const status = r.Status === 'Approved'
                ? '<span class="vol-status vol-status--approved">Aprobat</span>'
                : '<span class="vol-status vol-status--pending">În așteptare</span>';
            return `${heading}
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
                <span>${formatHours(approved)} aprobate${pending ? ` · ${formatHours(pending)} în așteptare` : ''}${absente ? ` · −${absente * 2} pentru absențe` : ''}</span>
            </div>
            ${items}
        </div>`;
}

function renderTotalHours() {
    if (isOwner) return;

    const approved = Number(currentVolunteerHoursApproved || 0);
    const pending = Number(currentVolunteerHoursPending || 0);
    const approvedV2 = Number(currentVolunteerHoursApprovedV2 || 0);
    const pendingV2 = Number(currentVolunteerHoursPendingV2 || 0);

    const totalEl = document.getElementById('total-hours-display');
    if (totalEl) totalEl.textContent = formatHours(approved + approvedV2);
    const pendingEl = document.getElementById('pending-hours-display');
    if (pendingEl) pendingEl.textContent = formatHours(pending + pendingV2);

    renderHoursCircles({
        normalApproved: approved,
        v2Approved: approvedV2,
        pendingTotal: pending + pendingV2
    });
    if (typeof renderInsigne === 'function') renderInsigne();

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

    const activitati = Math.max(0, normalApproved);
    const voluntariat = Math.max(0, v2Approved);
    const total = activitati + voluntariat;
    const progres = Math.min(100, total / JOURNEY_GOAL_TOTAL * 100);

    function bara(titlu, ore, obiectiv, culoare) {
        return `<div>
            <div class="ore-rand">${titlu}<strong>${formatHours(ore)} / ${obiectiv} ore</strong></div>
            <div class="ore-bara" aria-hidden="true">
                <span style="width:${Math.min(100, ore / obiectiv * 100)}%;background:var(${culoare})"></span>
            </div>
        </div>`;
    }

    host.innerHTML = `
        <div class="hours-circles">
            <div class="hours-circles-visual">
                <svg class="hours-circles-svg" viewBox="0 0 120 120" aria-hidden="true">
                    <circle class="hours-circles-ring-track" cx="60" cy="60" r="52" stroke-width="8"></circle>
                    <circle class="hours-circles-ring" cx="60" cy="60" r="52" stroke-width="8"
                        stroke="var(--brand)" pathLength="100" stroke-dasharray="${progres} 100"
                        opacity="${progres ? 1 : 0}"></circle>
                </svg>
                <div class="hours-circles-center">
                    <strong>${formatHours(total)}</strong>
                    <span>ore aprobate</span>
                    <span>Obiectiv · ${JOURNEY_GOAL_TOTAL} ore</span>
                </div>
            </div>
            <div class="ore-categorii">
                ${bara('Activități', activitati, JOURNEY_GOAL_ACTIVITIES, '--c-activitati')}
                ${bara('Voluntariat', voluntariat, JOURNEY_GOAL_VOLUNTEERING, '--c-voluntariat')}
                <div class="ore-rand ore-asteptare">În așteptare<strong>${formatHours(pendingTotal)} ${pendingTotal === 1 ? 'oră' : 'ore'}</strong></div>
            </div>
        </div>`;
}

async function loadCurrentVolunteerHoursFromSupabase() {
    myHourRequests = null;
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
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

async function createPendingParticipationForCurrentUser(activity) {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    if (!email || !activity?.supabase_id) return;

    const hours = Number(activity.hours || 0);
    if (!hours) return;

    try {
        const organiserEmail = await resolveVolunteerEmail(activity.inchargeEmail || activity.incharge || activity.organiser);
        const payload = {
            VolunteerEmail: email,
            ActivityId: activity.supabase_id,
            ActivityName: activity.name || '',
            Hours: hours,
            Status: 'Pending',
            [PARTICIPATION_ORGANISER_COLUMN]: organiserEmail || null,
            [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: 'Pending'
        };
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            console.error('Failed to create participation record', res.status, await res.text());
        }
    } catch (err) {
        console.error('Error creating participation record', err);
    }
}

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
    }
}
