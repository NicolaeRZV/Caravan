let activityVolunteerPickersInitialized = false;
// Eticheta „⭐ Contează pentru checklist” pe activitățile legate de o sarcină.
// Elevul nu o mai vede după ce a bifat sarcina; fondatorii o văd mereu.
function eticheteChecklist(activity) {
    if (!activity || !activity.isChecklistSpecial || !activity.specialChecklistName) return '';
    const nume = String(activity.specialChecklistName).toLowerCase();
    const item = (typeof checklistActivities !== 'undefined' ? checklistActivities : [])
        .find(a => String(a.name || '').toLowerCase() === nume);
    if (item && item.isCompletedByCurrentUser && !isOwner) return '';
    return `<div class="activity-special-badge" title="${escapeHtml(activity.specialChecklistName)}">Contează pentru checklist: ${escapeHtml(activity.specialChecklistName)}</div>`;
}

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

    const activitySpecialCheckbox = document.getElementById('activity-is-checklist-special');
    const activityChecklistSearch = document.getElementById('activity-checklist-search');
    const activityChecklistValue = document.getElementById('activity-checklist-value');
    if (activitySpecialCheckbox && activityChecklistSearch) {
        activitySpecialCheckbox.checked = false;
        activityChecklistSearch.disabled = true;
        activityChecklistSearch.value = '';
        if (activityChecklistValue) activityChecklistValue.value = '';
    }

    // Șeful pune activități doar în departamentele unde e șef.
    const allowedDepts = departmentsICanOrganize();
    document.querySelectorAll('.activity-dept-checkbox').forEach(cb => {
        cb.checked = false;
        const label = cb.closest('.activity-dept-checkbox-label');
        if (label) label.style.display = allowedDepts.includes(cb.value) ? '' : 'none';
    });
    if (!isOwner && allowedDepts.length === 1) {
        const only = document.querySelector(`.activity-dept-checkbox[value="${allowedDepts[0]}"]`);
        if (only) only.checked = true;
    }
    closeActivityDepartmentDropdown();
    updateActivityDeptDropdownLabel();

    if (isFacilitator) {
        const me = getCurrentUser();
        const myEmail = (me?.email || '').trim().toLowerCase();
        const orgInput = document.getElementById('activity-organiser');
        if (orgInput) orgInput.value = getUserDisplayName(me) || myEmail;
        if (organiserEmailInput) organiserEmailInput.value = myEmail;
        activityOrganiserSelectedEmail = myEmail;
    }

    if (typeof pregatesteFormularulActivitatii === 'function') pregatesteFormularulActivitatii();
    modal.classList.add('active');
}

function closeModal() {
    document.getElementById('activity-modal').classList.remove('active');
    editingActivityId = null;
}

// Modifică și șterge: fondatorii și șeful departamentului activității.
function canManageActivity(activity) {
    return !!activity && (isOwner || isChiefOfActivity(activity));
}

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

    if (typeof pregatesteFormularulActivitatii === 'function') pregatesteFormularulActivitatii(activity);
}
window.openEditActivityModal = openEditActivityModal;

function openJoinActivityModal() {
    const modal = document.getElementById('join-activity-modal');
    const listContainer = document.getElementById('join-activity-list');
    const confirmBtn = document.getElementById('confirm-join-btn');
    const availabilitySelect = document.getElementById('join-availability');
    
    selectedActivityForJoin = null;
    confirmBtn.style.display = 'none';
    if (availabilitySelect) availabilitySelect.value = '';
    
    const disponibile = currentActivities.filter(a => !isJoinedActivity(a) && !feedbackActivitateTrecuta(a));
    if (!disponibile.length) {
        listContainer.innerHTML = '<div class="empty-state"><p>Nu există activități deschise momentan.</p></div>';
        modal.classList.add('active');
        return;
    }
    
    listContainer.innerHTML = disponibile.map(activity => `
        <div class="${getActivityCardClassName(activity)} join-activity-pick-card" style="cursor: pointer; margin-bottom: 10px;" role="button" tabindex="0" data-activity-id="${activity.supabase_id}" onclick="selectActivityForJoin(${activity.supabase_id}, this)">
            ${renderActivityDepartmentBadgesHtml(activity)}
            <h3>${escapeHtml(activity.name)}</h3>
            ${eticheteChecklist(activity)}
            ${activity.description ? `<p>${escapeHtml(activity.description)}</p>` : ''}
            ${activity.location ? `<div class="activity-location">${iconita('loc')}${escapeHtml(activity.location)}</div>` : ''}
            ${activity.organiser ? `<div class="activity-organiser">${iconita('persoana')}${escapeHtml(activity.organiser)}</div>` : ''}
            <div class="activity-date">${iconita('data')}${formatDate(activity.date)}</div>
            ${activity.timeInterval ? `<div class="activity-time">${iconita('ora')}${escapeHtml(activity.timeInterval)}</div>` : ''}
            <div class="activity-hours">${activity.hours || 0} ore</div>
            <div class="activity-participants">
                ${iconita('grup')}${activity.participantsCount || 0} ${(activity.participantsCount || 0) === 1 ? 'participant' : 'participanți'}
            </div>
        </div>
    `).join('');
    
    modal.classList.add('active');
}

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

async function performJoinActivity(activity, availability) {
    if (!activity) return false;

    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim().toLowerCase() : '';
    const existingList = (activity.participantsText || '')
        .split(',')
        .map(x => x.trim())
        .filter(Boolean)
        .map(x => x.toLowerCase());
    if (isJoinedActivity(activity) || (email && existingList.includes(email))) {
        alert('Ești deja înscris la această activitate.');
        return false;
    }

    const availTrimmed = availability != null ? String(availability).trim() : '';
    if (availTrimmed) {
        await upsertVolunteerFieldsForCurrentUser({ Disponibilitate: availTrimmed });
    }
    await addParticipantToActivitySupabase(activity);
    const oreInregistrate = await createPendingParticipationForCurrentUser(activity);
    if (oreInregistrate === false) {
        alert('Ești înscris, dar cererea pentru ore nu a fost confirmată. Anunță facilitatorul.');
    }
    await markChecklistDoneForActivity(activity);
    await loadActivitiesFromSupabase();
    await loadCurrentVolunteerHoursFromSupabase();
    await loadPendingPresenceApprovalsForCurrentUser();
    renderAll();
    return true;
}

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

    await trimiteInscriere(selectedActivityForJoin, availability, closeJoinModal);
}

function openQuickJoinModal(activityId) {
    const activity = [...currentActivities, ...myActivities].find(a => (a.supabase_id || a.id) === activityId);
    if (!activity) return;
    quickJoinActivityRef = activity;
    document.getElementById('detalii-inscriere').textContent = [
        [formatDate(activity.date), activity.timeInterval, activity.location].filter(Boolean).join(' · '),
        [activity.organiser, activity.hours ? textOre(activity.hours) : ''].filter(Boolean).join(' · '),
        activity.description
    ].filter(Boolean).join('\n');
    const nameEl = document.getElementById('join-quick-activity-name');
    if (nameEl) nameEl.textContent = activity.name || '';
    const modal = document.getElementById('join-activity-quick-modal');
    const inscris = isJoinedActivity(activity);
    const trecut = feedbackActivitateTrecuta(activity);
    const detalii = trecut || inscris;
    modal.querySelector('h2').textContent = detalii ? 'Detalii activitate' : 'Înscriere';
    document.getElementById('join-quick-prompt').textContent = trecut ? 'Activitatea s-a încheiat.'
        : inscris ? 'Ești deja înscris la această activitate.' : 'Vrei să te înscrii la această activitate?';
    document.getElementById('join-quick-confirm-btn').hidden = detalii;
    document.getElementById('join-quick-cancel-btn').textContent = detalii ? 'Închide' : 'Renunță';
    modal.classList.add('active');
}

function closeQuickJoinModal() {
    const modal = document.getElementById('join-activity-quick-modal');
    if (modal) modal.classList.remove('active');
    quickJoinActivityRef = null;
}

async function confirmQuickJoinActivity() {
    const activity = quickJoinActivityRef;
    if (!activity) return;

    await trimiteInscriere(activity, null, closeQuickJoinModal);
}

let inscriereInCurs = false;

async function trimiteInscriere(activity, availability, inchide) {
    if (inscriereInCurs) return;
    inscriereInCurs = true;
    const butoane = [
        document.getElementById('confirm-join-btn'),
        document.getElementById('join-quick-confirm-btn')
    ];
    try {
        butoane.forEach(buton => { buton.disabled = true; });
        showLoading('Te înscriem...');
        if (await performJoinActivity(activity, availability)) inchide();
    } catch (eroare) {
        console.error('Înscriere', eroare);
        alert('Nu am putut confirma înscrierea. Verifică lista Înscrieri.');
    } finally {
        inscriereInCurs = false;
        butoane.forEach(buton => { buton.disabled = false; });
        hideLoading();
    }
}

function closeJoinModal() {
    document.getElementById('join-activity-modal').classList.remove('active');
    selectedActivityForJoin = null;
}

let participantiModalActivitate = null;

async function openParticipantsModal(activity) {
    const modal = document.getElementById('participants-modal');
    const listEl = document.getElementById('participants-list');
    if (!modal || !listEl) return;

    activeParticipantsActivity = activity || null;

    const names = ((activity && activity.participantsText) || '')
        .split(',')
        .map(name => name.trim())
        .filter(Boolean);

    participantiModalActivitate = null;
    if (names.length === 0) {
        listEl.innerHTML = '<div class="empty-state"><p>Nu s-a înscris nimeni încă.</p></div>';
    } else {
        listEl.innerHTML = '<div class="empty-state"><p>Se încarcă participanții...</p></div>';
        const infoMap = await fetchVolunteerInfoForParticipants(names);
        if (isFacilitator && typeof telefonParticipantulMeu === 'function' && isMyFacilitatedActivity(activity)) {
            names.forEach(raw => {
                const key = (raw || '').trim().toLowerCase();
                const f = telefonParticipantulMeu(activity.supabase_id, raw);
                if (!f) return;
                infoMap[key] = Object.assign({}, infoMap[key], { displayName: f.nume || raw, phone: f.telefon || null });
            });
        }
        participantiModalActivitate = {
            id: activity.supabase_id || activity.id,
            nume: activity.name || '',
            data: activity.date || '',
            ora: activity.timeInterval || '',
            locatie: activity.location || '',
            oameni: names.map(raw => {
                const info = infoMap[(raw || '').trim().toLowerCase()] || {};
                return { nume: info.displayName || raw, telefon: info.phone || '', email: raw.includes('@') ? raw : '' };
            })
        };
        const unelte = isOwner && typeof copiazaTelefoanele === 'function' ? `
            <div class="fac-act-unelte fac-act-unelte--modal">
                <button type="button" class="fac-unealta" data-modal-copiaza>Copiază telefoanele</button>
                <button type="button" class="fac-unealta" data-modal-tabel>Descarcă tabelul (Excel)</button>
            </div>` : '';
        if (!listEl.dataset.unelte) {
            listEl.dataset.unelte = '1';
            listEl.addEventListener('click', (e) => {
                if (!participantiModalActivitate) return;
                const copiaza = e.target.closest('[data-modal-copiaza]');
                if (copiaza) copiazaTelefoanele(copiaza, participantiModalActivitate);
                else if (e.target.closest('[data-modal-tabel]')) descarcaTabelulActivitatii(participantiModalActivitate);
            });
        }
        listEl.innerHTML = unelte + names.map(raw => {
            const key = (raw || '').trim().toLowerCase();
            const info = infoMap[key] || null;
            const rank = info && info.rank ? info.rank : '—';
            const phone = info && info.phone ? info.phone : '—';
            const showDept = persoanaAreDepartament(rank) && info && info.department;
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

function setDefaultDate() {
    const today = ziuaDeAzi();
    const dateInputs = document.querySelectorAll('input[type="date"]');
    dateInputs.forEach(input => {
        if (!input.value) {
            input.value = today;
        }
    });
}

function dataProgram(activity) {
    const data = new Date(activity.date.slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(data.getTime())) return escapeHtml(activity.date);
    const azi = new Date(ziuaDeAzi() + 'T12:00:00');
    const maine = new Date(azi);
    maine.setDate(azi.getDate() + 1);
    const zi = data.getTime() === azi.getTime() ? 'Astăzi'
        : data.getTime() === maine.getTime() ? 'Mâine'
        : data.toLocaleDateString('ro-RO', { weekday: 'long' });
    return zi[0].toUpperCase() + zi.slice(1) + ', ' + data.toLocaleDateString('ro-RO', {
        day: 'numeric', month: 'short', year: data.getFullYear() === azi.getFullYear() ? undefined : 'numeric'
    });
}

const calendarProgram = document.getElementById('calendar-program');
const butonCalendar = document.getElementById('arata-calendar');
const filtruDepartament = document.getElementById('filtru-departament');
const zileProgram = document.getElementById('zile-program');
const arhivaProgram = document.getElementById('program-arhiva');
arhivaProgram.addEventListener('change', renderCurrentActivities);
let luniProgram;
let ziSelectata = '';

for (const nume of DEPARTAMENT_OPTIONS) {
    filtruDepartament.add(new Option(nume, nume));
}
filtruDepartament.addEventListener('change', renderCurrentActivities);

function comutaCalendar(deschis) {
    calendarProgram.hidden = !deschis;
    butonCalendar.setAttribute('aria-expanded', String(deschis));
    ziSelectata = '';
    luniProgram = new Date(ziuaDeAzi() + 'T12:00:00');
    luniProgram.setDate(luniProgram.getDate() - (luniProgram.getDay() + 6) % 7);
    renderCurrentActivities();
}

butonCalendar.addEventListener('click', () => comutaCalendar(calendarProgram.hidden));
function reseteazaProgram() {
    filtruDepartament.value = '';
    arhivaProgram.checked = false;
    comutaCalendar(false);
}

document.getElementById('reseteaza-program').addEventListener('click', () => {
    reseteazaProgram();
    butonCalendar.focus();
});

calendarProgram.addEventListener('click', event => {
    const buton = event.target.closest('button');
    if (!buton) return;
    if (buton.dataset.pas) {
        luniProgram.setDate(luniProgram.getDate() + 7 * Number(buton.dataset.pas));
    }
    const zi = buton.dataset.zi || '';
    ziSelectata = ziSelectata === zi ? '' : zi;
    renderCurrentActivities();
    if (zi) zileProgram.querySelector(`[data-zi="${zi}"]`).focus({ preventScroll: true });
});

function filtreazaProgram(program) {
    const departament = filtruDepartament.value;
    let lista = departament ? program.filter(a => a.departments?.includes(departament)) : program;
    if (!calendarProgram.hidden) {
        const zile = Array.from({ length: 7 }, (_, i) => {
            const data = new Date(luniProgram);
            data.setDate(data.getDate() + i);
            return { data, cheie: data.toLocaleDateString('sv-SE') };
        });
        const interval = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' });
        document.getElementById('interval-program').textContent = interval.formatRange(zile[0].data, zile[6].data);
        const azi = ziuaDeAzi();
        zileProgram.innerHTML = zile.map(({data, cheie}) => {
            const numar = lista.filter(a => a.date.slice(0, 10) === cheie).length;
            const eticheta = data.toLocaleDateString('ro-RO', { weekday: 'long', month: 'long', day: 'numeric' });
            return `<button type="button" data-zi="${cheie}" aria-pressed="${ziSelectata === cheie}"
                ${azi === cheie ? 'aria-current="date"' : ''}
                aria-label="${eticheta}, ${numar} ${numar === 1 ? 'activitate' : 'activități'}">
                ${data.toLocaleDateString('ro-RO', { weekday: 'short' }).replace('.', '')}
                <strong>${data.getDate()}</strong><i class="${numar ? 'are-activitati' : ''}"></i>
            </button>`;
        }).join('');
        const incluse = new Set(ziSelectata ? [ziSelectata] : zile.map(zi => zi.cheie));
        lista = lista.filter(a => incluse.has(a.date.slice(0, 10)));
    }
    const rezultat = document.getElementById('numar-program');
    rezultat.parentElement.hidden = calendarProgram.hidden && !departament && !arhivaProgram.checked;
    rezultat.textContent = lista.length === 1 ? '1 activitate' : `${lista.length} activități`;
    return lista;
}

function dataCard(a) {
    const data = new Date(a.date.slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(data.getTime())) return '';
    return `<time class="acasa-data" datetime="${escapeHtml(a.date.slice(0, 10))}">
        <b>${data.getDate()}</b>${RO_MONTHS[data.getMonth()].slice(0, 3)}
    </time>`;
}

function tabelActivitati(lista, inscrieri = false) {
    const randuri = lista.map(a => {
        const id = a.supabase_id || a.id;
        const admin = !inscrieri && canManageActivity(a);
        const trecut = feedbackActivitateTrecuta(a);
        const inscris = inscrieri || isJoinedActivity(a);
        const actiune = inscris ? 'Înscris ✓' : 'Înscrie-mă';
        const info = [...(a.departments || []), a.organiser, isMyFacilitatedActivity(a) ? 'Organizezi' : '']
            .filter(Boolean).join(' · ');
        const nr = a.participantsCount || 0;
        const feedback = inscrieri ? feedbackButonHtml(a) : feedbackRezumatHtml(a);
        return `<article class="agenda-item">
            <details>
                <summary>
                    <span class="agenda-data">${dataProgram(a)}${a.timeInterval ? `<small>${escapeHtml(a.timeInterval)}</small>` : ''}</span>
                    <strong class="agenda-nume">${escapeHtml(a.name)} <span class="agenda-chevron" aria-hidden="true">⌄</span></strong>
                </summary>
                <div class="agenda-continut">
                    ${a.description ? `<p>${escapeHtml(a.description)}</p>` : ''}
                    ${a.location ? `<p>${escapeHtml(a.location)}${a.hours ? ` · ${textOre(a.hours)}` : ''}</p>` : a.hours ? `<p>${textOre(a.hours)}</p>` : ''}
                    ${info ? `<p class="agenda-meta">${escapeHtml(info)}</p>` : ''}
                    ${eticheteChecklist(a)}${feedback}
                    <div class="agenda-actiuni">
                        <button type="button" onclick="showParticipants(${id})">${nr} ${nr === 1 ? 'participant' : 'participanți'}</button>
                ${inscrieri ? `<button type="button" onclick="deleteActivity('my', ${a.my_activity_id || a.id})">Renunță</button>` : ''}
                ${admin ? `<button type="button" onclick="openEditActivityModal(${id})">Modifică</button>
                    <button type="button" onclick="deleteActivity('current', ${id})">Șterge</button>` : ''}
                    </div>
                </div>
            </details>
            ${!trecut ? `<button type="button" class="agenda-principal${!inscris ? ' agenda-inscrie' : ''}"
                aria-label="${escapeHtml(actiune + ' · ' + a.name)}" onclick="openQuickJoinModal(${id})">${actiune}</button>` : ''}
        </article>`;
    });
    return `<div class="agenda" aria-label="${inscrieri ? 'Înscrierile mele' : 'Activități'}">${randuri.join('')}</div>`;
}


let timerProgram;
function actualizeazaLaFinal(program) {
    clearTimeout(timerProgram);
    let urmatorulFinal = Infinity;
    for (const activitate of program) {
        const final = feedbackSfarsitActivitate(activitate);
        if (final) urmatorulFinal = Math.min(urmatorulFinal, final.getTime());
    }
    if (!Number.isFinite(urmatorulFinal)) return;
    timerProgram = setTimeout(() => {
        renderCurrentActivities();
        renderJourney();
    }, Math.min(2147483647, Math.max(0, urmatorulFinal - Date.now()) + 100));
}

function renderCurrentActivities() {
    const container = document.getElementById('current-activities-list');

    const trecute = new Set(currentActivities.filter(feedbackActivitateTrecuta));
    const program = [...currentActivities].sort((a, b) => {
        if (trecute.has(a) !== trecute.has(b)) return trecute.has(a) ? 1 : -1;
        const ordine = a.date.localeCompare(b.date)
            || String(a.timeInterval || '').localeCompare(String(b.timeInterval || ''), 'ro', { numeric: true });
        return trecute.has(a) ? -ordine : ordine;
    });
    const urmatoarea = program.find(a => !trecute.has(a) &&
        (isFacilitator ? isMyFacilitatedActivity(a) : isJoinedActivity(a)));
    const buton = document.getElementById('program-urmator');
    buton.hidden = !urmatoarea || isOwner;
    if (!buton.hidden) {
        const oraLoc = [urmatoarea.timeInterval, urmatoarea.location].filter(Boolean).join(' · ');
        buton.innerHTML = `${dataCard(urmatoarea)}<span><small>${isFacilitator ? 'Organizezi' : 'Participi'} · ${dataProgram(urmatoarea).split(',')[0]}</small>
            <strong>${escapeHtml(urmatoarea.name)}</strong>${escapeHtml(oraLoc)}</span><span aria-hidden="true">›</span>`;
        buton.onclick = () => goToTab(isFacilitator ? 'participanti' : 'my-activities');
    }
    if (!isOwner && !isFacilitator) {
        const lista = document.getElementById('acasa-lista');
        const viitoare = program.filter(a => !trecute.has(a) && a !== urmatoarea).slice(0, 3);
        lista.replaceChildren();
        lista.hidden = !viitoare.length && !!urmatoarea;
        document.querySelector('.acasa-cap h2').textContent = lista.hidden ? 'Activități' : 'În curând';
        if (!viitoare.length && !urmatoarea) lista.textContent = 'Nu sunt activități programate.';
        for (const a of viitoare) {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'acasa-eveniment';
            const detalii = [a.timeInterval, a.location, isJoinedActivity(a) ? 'Înscris' : ''].filter(Boolean);
            item.innerHTML = `
                ${dataCard(a)}
                <span><strong>${escapeHtml(a.name)}</strong>${escapeHtml(detalii.join(' · '))}</span>
                <span aria-hidden="true">›</span>`;
            item.onclick = () => openQuickJoinModal(a.supabase_id);
            lista.append(item);
        }
    }
    const organizez = document.querySelector('[data-tab="my-activitys"]');
    organizez.classList.toggle('fara-prezente', !isOwner && !isFacilitator && !pendingPresenceApprovalsForIncharge.length && !organizez.classList.contains('active'));

    const active = program.filter(a => !trecute.has(a));
    if (isOwner) actualizeazaLaFinal(active);
    const listaProgram = isOwner && !arhivaProgram.checked ? active : program;
    const vizibile = filtreazaProgram(listaProgram);
    if (!vizibile.length) {
        const mesaj = listaProgram.length ? 'Nicio activitate pentru filtrele alese.' : 'Nu sunt activități programate.';
        container.innerHTML = `<div class="empty-state"><p>${mesaj}</p></div>`;
        return;
    }

    container.innerHTML = tabelActivitati(vizibile);
}

function renderMyActivities() {
    const container = document.getElementById('my-activities-list');
    
    if (myActivities.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Nu te-ai înscris încă la nicio activitate.</p></div>';
        return;
    }

    container.innerHTML = tabelActivitati(myActivities, true);
    if (typeof feedbackAmintire === 'function') feedbackAmintire();
}
