let volunteerChiefColumnAvailable = false;

async function loadAllVolunteersForOwner() {
    if (!isOwner) return;
    try {
        const cols = 'id,NumeComplet,Email,Telefon,Disponibilitate,Departament,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2,Privilegii';
        let res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=${cols},DepartamenteSef`, { method: 'GET' });
        volunteerChiefColumnAvailable = res.ok;
        // Până se rulează pasul 22 din ghid, coloana DepartamenteSef nu există.
        if (!res.ok) {
            res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=${cols}`, { method: 'GET' });
        }

        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to load volunteers for stats (extended columns)', res.status, text);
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
        if (typeof stRender === 'function' && stIncarcat) stRender();
    } catch (err) {
        console.error('Error loading volunteers for stats', err);
        ownerVolunteersFailed = true;
        renderJourney();
    }
}

const DEFAULT_VOLUNTEER_RANKS = ['Voluntar', 'Facilitator'];

function initializeAvailableVolunteerRanks() {
    availableVolunteerRanks = Array.from(new Set(
        DEFAULT_VOLUNTEER_RANKS
            .concat((allVolunteers || []).map(v => (v.Privilegii || '').trim()).filter(Boolean))
    ));
}

function setupVolunteerRankFilterOptions() {
    const select = document.getElementById('volunteer-rank-filter');
    if (!select || !allVolunteers) return;

    const currentValue = select.value;
    const ranks = Array.from(new Set(availableVolunteerRanks)).sort();

    select.innerHTML = '<option value="">Toate rangurile</option>' +
        ranks.map(r => `<option value="${escapeHtml(r)}">${escapeHtml(r)}</option>`).join('');

    if (currentValue && ranks.includes(currentValue)) {
        select.value = currentValue;
    }
}

let volunteerFiltersInitialized = false;
let selectedVolunteerIds = new Set();
let lastFilteredVolunteers = [];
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

function buildRankOptionsHtml(currentValue) {
    const normalizedCurrent = (currentValue || '').trim() || 'Voluntar';

    const rankSet = new Set(availableVolunteerRanks || []);
    DEFAULT_VOLUNTEER_RANKS.forEach(r => rankSet.add(r));

    const ranks = Array.from(rankSet).sort((a, b) => a.localeCompare(b));

    const ordered = ['Voluntar'].concat(ranks.filter(r => r !== 'Voluntar'));

    let html = '';
    ordered.forEach(r => {
        const selected = r === normalizedCurrent ? ' selected' : '';
        const safe = escapeHtml(r);
        html += `<option value="${safe}"${selected}>${safe}</option>`;
    });
    return html;
}

async function changeVolunteerRank(volunteerId, newRank) {
    if (!isOwner || !volunteerId) return;
    showLoading('Schimbăm rangul...');
    try {
        const normalizedRank = (newRank || '').trim() || 'Voluntar';
        const payload = {
            Privilegii: normalizedRank
        };
        if (!persoanaAreDepartament(normalizedRank)) {
            payload.Departament = null;
            if (volunteerChiefColumnAvailable) payload.DepartamenteSef = null;
        }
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

        allVolunteers = allVolunteers.map(v =>
            v.id === volunteerId ? { ...v, ...payload } : v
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

// Rolul unui facilitator într-un departament: '' (nu e), 'membru' sau 'sef'.
async function changeVolunteerDeptRole(volunteerId, dep, role) {
    if (!isOwner || !volunteerId || !DEPARTAMENT_OPTIONS.includes(dep)) return;
    const v = allVolunteers.find(x => x.id === volunteerId);
    if (!v || !persoanaAreDepartament(v.Privilegii)) return;
    const membri = new Set(parseDepartmentList(v.Departament));
    const sefi = new Set(parseDepartmentList(v.DepartamenteSef));
    membri.delete(dep);
    sefi.delete(dep);
    if (role === 'membru' || role === 'sef') membri.add(dep);
    if (role === 'sef') sefi.add(dep);
    if (role === 'sef' && !volunteerChiefColumnAvailable) {
        alert('Ca să poți numi șefi, rulează întâi pasul 22 din GHID-SUPABASE.md.');
        renderVolunteerStats();
        return;
    }
    const order = list => DEPARTAMENT_OPTIONS.filter(d => list.has(d));
    const payload = { Departament: departmentsToStorageString(order(membri)) };
    if (volunteerChiefColumnAvailable) payload.DepartamenteSef = departmentsToStorageString(order(sefi));

    showLoading('Salvăm departamentul...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        if (!res.ok) {
            console.error('Failed to update departament', res.status, await res.text());
            alert('Departamentul nu a putut fi schimbat. Încearcă din nou.');
            renderVolunteerStats();
            return;
        }
        allVolunteers = allVolunteers.map(x => x.id === volunteerId ? { ...x, ...payload } : x);
        renderVolunteerStats();
        renderJourney();
    } catch (err) {
        console.error('Error updating departament', err);
        alert('Departamentul nu a putut fi schimbat. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

// Căsuța cu departamentele unui facilitator, pe cardul din Voluntari.
function volunteerDeptBoxHtml(v) {
    const membri = parseDepartmentList(v.Departament);
    const sefi = parseDepartmentList(v.DepartamenteSef);
    const rows = DEPARTAMENT_OPTIONS.map(dep => {
        const role = sefi.includes(dep) && membri.includes(dep) ? 'sef' : (membri.includes(dep) ? 'membru' : '');
        const safe = escapeHtml(dep);
        const opt = (val, text) => `<option value="${val}"${role === val ? ' selected' : ''}>${text}</option>`;
        return `
            <label class="vol-dept-row${role ? ' vol-dept-row--on' : ''}">
                <span>${safe}</span>
                <select data-dep="${safe}" onchange="changeVolunteerDeptRole(${v.id}, this.dataset.dep, this.value)" aria-label="Rol în ${safe}">
                    ${opt('', '—')}${opt('membru', 'Facilitator')}${opt('sef', 'Șef')}
                </select>
            </label>`;
    }).join('');
    return `
        <div class="vol-dept-box">
            <div class="vol-dept-title">Departamente (șeful organizează activitățile departamentului în calendar)</div>
            <div class="vol-dept-grid">${rows}</div>
        </div>`;
}

function renderVolunteerStats() {
    const container = document.getElementById('volunteer-stats-content');
    if (!container) return;

    if (!allVolunteers || allVolunteers.length === 0) {
        lastFilteredVolunteers = [];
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
        lastFilteredVolunteers = [];
        container.innerHTML = '<div class="empty-state"><p>Niciun voluntar nu corespunde căutării.</p></div>';
        return;
    }

    lastFilteredVolunteers = filtered;
    const bulkBar = isOwner ? `
        <div class="vol-bulk-bar">
            <label class="vol-bulk-all">
                <input type="checkbox" id="vol-select-all" onchange="toggleAllVisibleVolunteers(this.checked)">
                <span><strong id="vol-selected-count">0</strong> selectați</span>
            </label>
            <div class="vol-bulk-actions">
                <button type="button" class="volunteer-rank-add-btn" onclick="bulkAddVolunteerHours()">Adaugă ore</button>
                <button type="button" class="volunteer-rank-add-btn vol-bulk-danger" onclick="bulkRemoveVolunteerHours()">Scoate ore</button>
                <button type="button" class="volunteer-rank-add-btn" onclick="bulkApproveVolunteerHours()">Aprobă ore</button>
                <button type="button" class="volunteer-rank-add-btn vol-bulk-danger" onclick="bulkUnapproveVolunteerHours()">Dezaprobă ore</button>
            </div>
            <p class="box-subtitle vol-bulk-hint">Bifezi mai mulți voluntari, apoi aceeași acțiune li se aplică tuturor. Adăugarea și scoaterea cer un număr de ore. Aprobarea și dezaprobarea folosesc orele deja înregistrate.</p>
        </div>
    ` : '';

    container.innerHTML = bulkBar + filtered.map(v => {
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
                        ${pendingItems.length > 1 ? `<button class="volunteer-rank-add-btn vol-approve-all-btn" data-email="${escapeHtml(email)}" onclick="approveAllPendingHours(this.dataset.email)">✓ Aprobă tot (${formatHours(pendingItems.reduce((s, p) => s + Number(p.Hours || 0), 0))} ore)</button>` : ''}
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
        const volKey = String(v.id);
        const checked = isOwner && selectedVolunteerIds.has(volKey) ? ' checked' : '';
        const checkHtml = isOwner ? `
            <label class="vol-bulk-check">
                <input type="checkbox" class="vol-row-check" data-vol-id="${escapeHtml(volKey)}"${checked} onchange="toggleVolunteerSelected(this.dataset.volId, this.checked)" aria-label="Selectează ${escapeHtml(v.NumeComplet || v.Email || 'voluntar')}">
            </label>
        ` : '';
        return `
        <div class="payment-item${pendingItems.length ? ' payment-item--has-pending' : ''}">
            ${checkHtml}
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
                ${persoanaAreDepartament(v.Privilegii) ? volunteerDeptBoxHtml(v) : ''}
            </div>
            <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 4px;">
                <span class="payment-item-amount">${Number(v.OreVoluntariat || 0).toFixed(1)} h</span>
                <span style="font-size: 0.8rem; color: var(--gray);">Ultima plată: —</span>
            </div>
        </div>
    `;
    }).join('');
    updateVolunteerBulkSelectionUi();
}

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

function getOwnerPendingItems(email) {
    return (pendingParticipationsForOwner || []).filter(p =>
        (p.Status || '').toLowerCase() === 'pending' &&
        (!email || (p.VolunteerEmail || '').toLowerCase() === email)
    );
}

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

const FOUNDER_HOURS_ACTIVITY = 'Ore adăugate de fondator';

function roundHours(n) {
    return Math.round(Number(n) * 10) / 10;
}

function hoursClose(a, b) {
    return Math.abs(Number(a || 0) - Number(b || 0)) < 0.05;
}

function selectedVisibleVolunteers() {
    return (lastFilteredVolunteers || []).filter(v => selectedVolunteerIds.has(String(v.id)));
}

function updateVolunteerBulkSelectionUi() {
    const visible = (lastFilteredVolunteers || []).map(v => String(v.id));
    const n = visible.filter(id => selectedVolunteerIds.has(id)).length;
    const countEl = document.getElementById('vol-selected-count');
    if (countEl) countEl.textContent = String(n);
    const box = document.getElementById('vol-select-all');
    if (!box) return;
    box.checked = visible.length > 0 && n === visible.length;
    box.indeterminate = n > 0 && n < visible.length;
}

function toggleVolunteerSelected(id, checked) {
    if (!isOwner) return;
    const key = String(id);
    if (checked) selectedVolunteerIds.add(key);
    else selectedVolunteerIds.delete(key);
    updateVolunteerBulkSelectionUi();
}

function toggleAllVisibleVolunteers(checked) {
    if (!isOwner) return;
    (lastFilteredVolunteers || []).forEach(v => {
        const id = String(v.id);
        if (checked) selectedVolunteerIds.add(id);
        else selectedVolunteerIds.delete(id);
    });
    document.querySelectorAll('#volunteer-stats-content .vol-row-check').forEach(el => {
        el.checked = !!checked;
    });
    updateVolunteerBulkSelectionUi();
}

function askVolunteerBulkHours(question) {
    const raw = prompt(question);
    if (raw == null) return null;
    const n = Number(String(raw).trim().replace(',', '.'));
    if (!Number.isFinite(n) || n <= 0) {
        alert('Scrie un număr de ore mai mare decât 0.');
        return null;
    }
    return roundHours(n);
}

function mesajBulkOre(actiune, reusite, esuate, nimic, total) {
    const cine = total === 1 ? 'voluntar' : 'voluntari';
    if (esuate === 0 && nimic === 0) return `${actiune} la ${reusite} ${cine}.`;
    if (esuate === 0 && reusite === 0) return `Niciunul din cei ${total} ${cine} nu avea ore de schimbat.`;
    const parti = [`${actiune} la ${reusite} din ${total} ${cine}`];
    if (nimic) parti.push(`${nimic} nu aveau ore de schimbat`);
    if (esuate === 1) parti.push('1 nu a mers');
    else if (esuate) parti.push(`${esuate} nu au mers`);
    return `${parti.join('. ')}.`;
}

async function runVolunteerBulk(actiune, worker) {
    if (!isOwner) return;
    const people = selectedVisibleVolunteers();
    if (!people.length) {
        alert('Selectează cel puțin un voluntar.');
        return;
    }
    showLoading('Actualizăm orele...');
    let reusite = 0;
    let esuate = 0;
    let nimic = 0;
    try {
        for (const volunteer of people) {
            try {
                const result = await worker(volunteer);
                if (result === false) esuate++;
                else if (result === 'nimic') nimic++;
                else reusite++;
            } catch (err) {
                console.error('Bulk hours action failed', volunteer && volunteer.Email, err);
                esuate++;
            }
        }
        try {
            await loadAllVolunteersForOwner();
            await loadCurrentVolunteerHoursFromSupabase();
            renderAll();
        } catch (err) {
            console.error('Reload after bulk hours action failed', err);
        }
    } finally {
        hideLoading();
    }
    alert(mesajBulkOre(actiune, reusite, esuate, nimic, people.length));
}

async function readVolunteerHoursRow(volunteerId) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}&select=id,Email,OreVoluntariat,OreNeaprobate,OreNeaprobateV2,OreAprobateV2`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' }
    });
    if (!res.ok) return null;
    const rows = await res.json();
    return rows && rows[0] ? rows[0] : null;
}

async function patchVolunteerHours(volunteerId, payload) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?id=eq.${volunteerId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!res.ok) {
        console.error('Failed to patch volunteer hours', res.status, await res.text());
        return false;
    }
    return true;
}

async function volunteerApprovedIs(volunteerId, expected) {
    const row = await readVolunteerHoursRow(volunteerId);
    return !!(row && hoursClose(row.OreVoluntariat, expected));
}

async function postParticipation(payload) {
    const send = (body) => supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
        },
        body: JSON.stringify(body)
    });
    let res = await send(payload);
    if (!res.ok) {
        const text = await res.text();
        const primary = PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY;
        if (payload[primary] != null && text.includes(primary)) {
            const fallback = { ...payload };
            fallback[PARTICIPATION_ORGANISER_APPROVED_COLUMN_FALLBACK] = payload[primary];
            delete fallback[primary];
            res = await send(fallback);
            if (!res.ok) {
                console.error('Failed to insert participation', res.status, await res.text());
                return null;
            }
        } else {
            console.error('Failed to insert participation', res.status, text);
            return null;
        }
    }
    const rows = await res.json().catch(() => []);
    return rows && rows[0] ? rows[0].id : null;
}

async function deleteParticipation(participationId) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
    });
    if (!res.ok) {
        console.error('Failed to delete participation', res.status, await res.text());
        return false;
    }
    return true;
}

async function patchParticipation(participationId, payload) {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?id=eq.${participationId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    });
    if (!res.ok) {
        console.error('Failed to patch participation', res.status, await res.text());
        return false;
    }
    return true;
}

async function fetchParticipationsForVolunteer(email, status) {
    const raw = (email || '').trim();
    const variants = [...new Set([raw, raw.toLowerCase()].filter(Boolean))];
    for (const variant of variants) {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=id,VolunteerEmail,ActivityId,ActivityName,Hours,Status&VolunteerEmail=eq.${encodeURIComponent(variant)}&Status=eq.${encodeURIComponent(status)}&order=id.desc`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });
        if (!res.ok) {
            console.error('Failed to load participations', res.status, await res.text());
            return null;
        }
        const rows = await res.json();
        if (Array.isArray(rows) && rows.length) return { email: variant, rows };
    }
    return { email: (variants[0] || '').toLowerCase(), rows: [] };
}

async function addApprovedHoursToVolunteer(volunteer, hours) {
    const before = await readVolunteerHoursRow(volunteer.id);
    if (!before) return false;
    const email = (before.Email || volunteer.Email || '').trim().toLowerCase();
    if (!email) return false;
    const user = typeof getCurrentUser === 'function' ? getCurrentUser() : null;
    const organiser = user && user.email ? user.email.trim().toLowerCase() : null;
    const insertedId = await postParticipation({
        VolunteerEmail: email,
        ActivityId: null,
        ActivityName: FOUNDER_HOURS_ACTIVITY,
        Hours: hours,
        Status: 'Approved',
        [PARTICIPATION_ORGANISER_COLUMN]: organiser,
        [PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY]: 'Acepted'
    });
    if (!insertedId) return false;
    const expected = roundHours(Number(before.OreVoluntariat || 0) + hours);
    if (await volunteerApprovedIs(before.id, expected)) return true;
    const patched = await patchVolunteerHours(before.id, { OreVoluntariat: expected });
    if (patched && await volunteerApprovedIs(before.id, expected)) return true;
    await deleteParticipation(insertedId);
    return false;
}

async function removeApprovedHoursFromVolunteer(volunteer, hours) {
    const before = await readVolunteerHoursRow(volunteer.id);
    if (!before) return false;
    const found = await fetchParticipationsForVolunteer(before.Email || volunteer.Email, 'Approved');
    if (!found) return false;
    const rows = found.rows
        .filter(row => !isVolunteeringEntry(row) && Number(row.Hours || 0) > 0)
        .sort((a, b) => {
            const af = String(a.ActivityName || '').trim() === FOUNDER_HOURS_ACTIVITY ? 0 : 1;
            const bf = String(b.ActivityName || '').trim() === FOUNDER_HOURS_ACTIVITY ? 0 : 1;
            if (af !== bf) return af - bf;
            return Number(b.id) - Number(a.id);
        });
    let left = hours;
    let removed = 0;
    for (const row of rows) {
        if (left <= 0.001) break;
        const current = Number(row.Hours || 0);
        const cut = Math.min(current, left);
        const next = roundHours(current - cut);
        const founderRow = String(row.ActivityName || '').trim() === FOUNDER_HOURS_ACTIVITY;
        const ok = next <= 0 && founderRow
            ? await deleteParticipation(row.id)
            : await patchParticipation(row.id, { Hours: next });
        if (!ok) return false;
        removed = roundHours(removed + cut);
        left = roundHours(left - cut);
    }
    if (removed <= 0) return false;
    const expected = roundHours(Math.max(0, Number(before.OreVoluntariat || 0) - removed));
    if (await volunteerApprovedIs(before.id, expected)) return true;
    const patched = await patchVolunteerHours(before.id, { OreVoluntariat: expected });
    if (patched && await volunteerApprovedIs(before.id, expected)) return true;
    const after = await readVolunteerHoursRow(before.id);
    return !!(after && Number(after.OreVoluntariat || 0) < Number(before.OreVoluntariat || 0) - 0.05);
}

async function approveStoredHoursForVolunteer(volunteer) {
    const email = (volunteer.Email || '').trim().toLowerCase();
    const items = getOwnerPendingItems(email);
    if (!items.length) return 'nimic';
    for (const item of items) {
        if (!await approveParticipationCore(item.id)) return false;
    }
    return true;
}

async function unapproveStoredHoursForVolunteer(volunteer) {
    const before = await readVolunteerHoursRow(volunteer.id);
    if (!before) return false;
    const found = await fetchParticipationsForVolunteer(before.Email || volunteer.Email, 'Approved');
    if (!found) return false;
    if (!found.rows.length) return 'nimic';

    let act = 0;
    let vol = 0;
    found.rows.forEach(row => {
        const h = Number(row.Hours || 0);
        if (isVolunteeringEntry(row)) vol += h;
        else act += h;
    });
    act = roundHours(act);
    vol = roundHours(vol);

    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?VolunteerEmail=eq.${encodeURIComponent(found.email)}&Status=eq.Approved`, {
        method: 'PATCH',
        headers: {
            'Content-Type': 'application/json',
            'Prefer': 'return=representation'
        },
        body: JSON.stringify({ Status: 'Pending' })
    });
    if (!res.ok) {
        console.error('Failed to unapprove participations', res.status, await res.text());
        return false;
    }
    const changed = await res.json().catch(() => []);
    if (!Array.isArray(changed) || changed.length === 0) return false;

    const expected = {
        OreVoluntariat: roundHours(Math.max(0, Number(before.OreVoluntariat || 0) - act)),
        OreNeaprobate: roundHours(Number(before.OreNeaprobate || 0) + act),
        OreAprobateV2: roundHours(Math.max(0, Number(before.OreAprobateV2 || 0) - vol)),
        OreNeaprobateV2: roundHours(Number(before.OreNeaprobateV2 || 0) + vol)
    };
    const after = await readVolunteerHoursRow(before.id);
    const moved = after && hoursClose(Number(before.OreVoluntariat || 0) - Number(after.OreVoluntariat || 0), act)
        && hoursClose(Number(after.OreNeaprobate || 0) - Number(before.OreNeaprobate || 0), act)
        && hoursClose(Number(before.OreAprobateV2 || 0) - Number(after.OreAprobateV2 || 0), vol)
        && hoursClose(Number(after.OreNeaprobateV2 || 0) - Number(before.OreNeaprobateV2 || 0), vol);
    if (moved) return true;
    return patchVolunteerHours(before.id, expected);
}

async function bulkAddVolunteerHours() {
    if (!isOwner) return;
    if (!selectedVisibleVolunteers().length) {
        alert('Selectează cel puțin un voluntar.');
        return;
    }
    const hours = askVolunteerBulkHours('Câte ore adaugi fiecărui voluntar selectat?');
    if (hours == null) return;
    await runVolunteerBulk('Am adăugat orele', volunteer => addApprovedHoursToVolunteer(volunteer, hours));
}

async function bulkRemoveVolunteerHours() {
    if (!isOwner) return;
    if (!selectedVisibleVolunteers().length) {
        alert('Selectează cel puțin un voluntar.');
        return;
    }
    const hours = askVolunteerBulkHours('Câte ore scoți de la fiecare voluntar selectat?');
    if (hours == null) return;
    await runVolunteerBulk('Am scos orele', volunteer => removeApprovedHoursFromVolunteer(volunteer, hours));
}

async function bulkApproveVolunteerHours() {
    if (!isOwner) return;
    const n = selectedVisibleVolunteers().length;
    if (!n) {
        alert('Selectează cel puțin un voluntar.');
        return;
    }
    const cine = n === 1 ? 'voluntarul selectat' : `cei ${n} voluntari selectați`;
    if (!confirm(`Aprobi orele în așteptare pentru ${cine}?`)) return;
    await runVolunteerBulk('Am aprobat orele', approveStoredHoursForVolunteer);
}

async function bulkUnapproveVolunteerHours() {
    if (!isOwner) return;
    const n = selectedVisibleVolunteers().length;
    if (!n) {
        alert('Selectează cel puțin un voluntar.');
        return;
    }
    const cine = n === 1 ? 'voluntarul selectat' : `cei ${n} voluntari selectați`;
    if (!confirm(`Dezaprobi orele aprobate pentru ${cine}? Orele se întorc în așteptare.`)) return;
    await runVolunteerBulk('Am dezaprobat orele', unapproveStoredHoursForVolunteer);
}
