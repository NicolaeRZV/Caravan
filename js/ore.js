// =====================================================================
//  Orele elevului: voluntariatul trimis, cererile de ore, confirmarea prezenței de către
//  responsabilul activității, totalurile și cercurile de progres.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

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
    // Centrul arată totalul aprobat: activități + voluntariat (ca și cardul de sus).
    if (center) center.textContent = `${(safeNormal + safeV2).toFixed(1)}h`;
    const centerPending = document.getElementById('circle-center-pending');
    if (centerPending) centerPending.textContent = `${safePending.toFixed(1)}h`;
    const ln = document.getElementById('legend-normal');
    const lv2 = document.getElementById('legend-v2');
    const lp = document.getElementById('legend-pending');
    if (ln) ln.textContent = `${safeNormal.toFixed(1)} / ${normalMax}`;
    if (lv2) lv2.textContent = `${safeV2.toFixed(1)} / ${v2Max}`;
    if (lp) lp.textContent = `${safePending.toFixed(1)} h`;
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
