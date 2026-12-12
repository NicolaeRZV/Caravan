// =====================================================================
//  Doar pentru fondatori (Owner): lista voluntarilor, rangurile, departamentele
//  și aprobarea / respingerea orelor.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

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
