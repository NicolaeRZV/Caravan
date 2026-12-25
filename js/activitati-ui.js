let activityVolunteerPickersInitialized = false;
function eticheteChecklist(activity) {
    if (!activity || !activity.isChecklistSpecial || !activity.specialChecklistName) return '';
    const nume = String(activity.specialChecklistName).toLowerCase();
    const item = (typeof checklistActivities !== 'undefined' ? checklistActivities : [])
        .find(a => String(a.name || '').toLowerCase() === nume);
    if (item && item.isCompletedByCurrentUser && !isOwner) return '';
    return '<span class="agenda-checklist">Pentru checklist</span>';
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
        const simplu = text => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        const term = simplu(filter || '');
        const filtered = term
            ? items.filter(v =>
                simplu(v.name).includes(term) ||
                (v.email || '').toLowerCase().includes(term)
            )
            : items.slice(0, 40);

        const limited = filtered.slice(0, 40);
        if (limited.length === 0) {
            dropdownEl.innerHTML = '<div class="checklist-dropdown-empty">Niciun voluntar găsit</div>';
            return;
        }

        dropdownEl.innerHTML = limited.map((v, i) => `
            <div class="checklist-dropdown-item" role="option" id="${dropdownEl.id}-${i}" aria-selected="false" data-email="${escapeHtml(v.email)}" data-name="${escapeHtml(v.name)}">
                <div style="font-weight:600;">${escapeHtml(v.name || v.email)}</div>
                <div style="font-size:0.8rem;color:var(--gray);">${escapeHtml(v.email)}${v.rank ? ` · ${escapeHtml(etichetaRang(v.rank))}` : ''}</div>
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
        const nume = new Map(getVolunteerItems().map(v => [v.email, v.name]));
        selectedBox.innerHTML = unique.map(email => {
            const label = escapeHtml(nume.get(email) || email);
            return `<button type="button" data-remove="${escapeHtml(email)}" aria-label="Scoate ${label}">${label} <span aria-hidden="true">×</span></button>`;
        }).join('');
        selectedBox.querySelectorAll('button[data-remove]').forEach(btn => {
            btn.addEventListener('click', () => {
                const email = normalizeEmail(btn.getAttribute('data-remove'));
                activitySelectedParticipantEmails = activitySelectedParticipantEmails.filter(x => normalizeEmail(x) !== email);
                syncSelectedParticipantsUI();
            });
        });
    }

    if (!isOwner) return;

    function conecteaza(input, lista, emailInput) {
        input.setAttribute('role', 'combobox');
        input.setAttribute('aria-controls', lista.id);
        input.setAttribute('aria-autocomplete', 'list');
        let index = -1;
        function inchide() {
            lista.classList.remove('open');
            input.setAttribute('aria-expanded', 'false');
            input.removeAttribute('aria-activedescendant');
            index = -1;
        }
        inchide();
        function alege({email, name}) {
            if (emailInput) {
                emailInput.value = email;
                input.value = name || email;
            } else {
                if (email) activitySelectedParticipantEmails.push(email);
                syncSelectedParticipantsUI();
                input.value = '';
            }
            inchide();
        }
        async function afiseaza() {
            if (!allVolunteers.length) await (incarcareVoluntariLaPornire || loadAllVolunteersForOwner());
            if (document.activeElement !== input) return;
            inchide();
            renderVolunteerDropdown(lista, input.value, alege);
            lista.classList.add('open');
            input.setAttribute('aria-expanded', 'true');
            pozitioneaza();
        }
        function pozitioneaza() {
            if (!lista.classList.contains('open')) return;
            const zona = input.closest('.editor-campuri').getBoundingClientRect();
            const pozitie = input.getBoundingClientRect();
            lista.classList.toggle('deasupra', zona.bottom - pozitie.bottom < lista.offsetHeight &&
                pozitie.top - zona.top > zona.bottom - pozitie.bottom);
        }
        lista.addEventListener('mousedown', e => e.preventDefault());
        input.addEventListener('focus', afiseaza);
        input.addEventListener('pozitioneaza', pozitioneaza);
        input.addEventListener('click', () => { if (!lista.classList.contains('open')) afiseaza(); });
        input.addEventListener('input', () => {
            if (emailInput) emailInput.value = '';
            afiseaza();
        });
        input.addEventListener('blur', inchide);
        input.addEventListener('keydown', e => {
            if (!lista.classList.contains('open')) {
                if (e.key === 'ArrowDown') afiseaza();
                return;
            }
            if (!['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(e.key)) return;
            e.preventDefault();
            if (e.key === 'Escape') return inchide();
            const optiuni = lista.querySelectorAll('[role=option]');
            if (!optiuni.length) return;
            if (e.key === 'Enter') {
                if (index >= 0 || optiuni.length === 1) optiuni[Math.max(index, 0)].click();
                return;
            }
            optiuni[index]?.setAttribute('aria-selected', 'false');
            index = e.key === 'ArrowDown' ? (index + 1) % optiuni.length : (index <= 0 ? optiuni.length : index) - 1;
            const opt = optiuni[index];
            opt.setAttribute('aria-selected', 'true');
            input.setAttribute('aria-activedescendant', opt.id);
            opt.scrollIntoView({block:'nearest'});
        });
    }
    conecteaza(organiserInput, organiserDropdown, organiserEmailInput);
    conecteaza(inchargeInput, inchargeDropdown, inchargeEmailInput);
    conecteaza(participantSearch, participantsDropdown);

    syncSelectedParticipantsUI();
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
    if (participantsGroup) participantsGroup.hidden = !isOwner;
    setDefaultDate();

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

    document.getElementById('activity-time-interval').value = '';
    modal.querySelectorAll('.checklist-dropdown').forEach(el => el.classList.remove('open'));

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

    if (isFacilitator) {
        const me = getCurrentUser();
        const myEmail = (me?.email || '').trim().toLowerCase();
        const orgInput = document.getElementById('activity-organiser');
        if (orgInput) orgInput.value = getUserDisplayName(me) || myEmail;
        if (organiserEmailInput) organiserEmailInput.value = myEmail;
    }

    if (typeof pregatesteFormularulActivitatii === 'function') pregatesteFormularulActivitatii();
    modal.showModal();
    modal.querySelector('.editor-campuri').scrollTop = 0;
}

function closeModal() {
    document.getElementById('activity-modal').close();
    editingActivityId = null;
}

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
    }
    if (activity.incharge) {
        const cine = activity.incharge.trim().toLowerCase();
        const persoana = allVolunteers.find(v => [v.Email, v.NumeComplet].some(x => String(x || '').trim().toLowerCase() === cine));
        setVal('activity-incharge', persoana?.NumeComplet || activity.incharge);
        setVal('activity-incharge-email', persoana?.Email || (cine.includes('@') ? cine : ''));
    }

    const depts = new Set(activity.departments || []);
    document.querySelectorAll('.activity-dept-checkbox').forEach(cb => { cb.checked = depts.has(cb.value); });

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
    
    const disponibile = currentActivities.filter(a => !isJoinedActivity(a) && activitateViitoare(a)).sort(ordineActivitati);
    if (!disponibile.length) {
        listContainer.innerHTML = activitatiIndisponibile()
            ? '<div class="empty-state"><p>Lista de activități nu s-a putut încărca. Închide fereastra și încearcă din nou.</p></div>'
            : '<div class="empty-state"><p>Nu există activități deschise momentan.</p></div>';
        modal.classList.add('active');
        return;
    }
    
    listContainer.innerHTML = disponibile.map(activity => `
        <div class="${getActivityCardClassName(activity)} join-activity-pick-card" style="cursor: pointer; margin-bottom: 10px;" role="button" tabindex="0" data-activity-id="${activity.supabase_id}" onclick="selectActivityForJoin(${activity.supabase_id}, this)">
            ${renderActivityDepartmentBadgesHtml(activity)}
            <h3>${escapeHtml(activity.name)}</h3>
            ${eticheteChecklist(activity)}
            <div class="activity-date">${dataProgram(activity)} · ${escapeHtml(activity.timeInterval || 'Oră neprecizată')}</div>
            <div class="activity-location">${escapeHtml(activity.location || 'Loc neprecizat')} · ${durataActivitate(activity)}</div>
            <div class="activity-hours">${stareInscriere(activity)}</div>
            ${activity.description ? `<p>${escapeHtml(activity.description)}</p>` : ''}
            ${activity.organiser ? `<div class="activity-organiser">${iconita('persoana')}${escapeHtml(activity.organiser)}</div>` : ''}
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
    if (!activitateViitoare(activity)) {
        alert('Înscrierile s-au încheiat.');
        return false;
    }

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
        [formatDate(activity.date), activity.timeInterval || 'Oră neprecizată'].join(' · '),
        [activity.location || 'Loc neprecizat', durataActivitate(activity)].join(' · '),
        stareInscriere(activity),
        activity.organiser,
        activity.description
    ].filter(Boolean).join('\n');
    const nameEl = document.getElementById('join-quick-activity-name');
    if (nameEl) nameEl.textContent = activity.name || '';
    const modal = document.getElementById('join-activity-quick-modal');
    const inscris = isJoinedActivity(activity);
    const trecut = feedbackActivitateTrecuta(activity);
    const detalii = !activitateViitoare(activity) || inscris;
    modal.querySelector('h2').textContent = detalii ? 'Detalii activitate' : 'Înscriere';
    document.getElementById('join-quick-prompt').textContent = trecut ? 'Activitatea s-a încheiat.'
        : !activitateViitoare(activity) ? 'Activitatea a început.'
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
        alert('Nu am putut confirma înscrierea. Verifică secțiunea „Înscrierile mele”.');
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
            const rank = info?.rank ? etichetaRang(info.rank) : '—';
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
const perioadaProgram = document.getElementById('program-arhiva');
perioadaProgram.addEventListener('change', renderCurrentActivities);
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
    perioadaProgram.value = 'active';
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
    rezultat.parentElement.hidden = calendarProgram.hidden && !departament && perioadaProgram.value === 'active';
    const numar = lista.length === 1 ? '1 activitate' : `${lista.length} activități`;
    rezultat.textContent = perioadaProgram.value === 'active' ? numar
        : `${perioadaProgram.selectedOptions[0].textContent} · ${numar}`;
    return lista;
}

function dataCard(a) {
    const data = new Date(a.date.slice(0, 10) + 'T12:00:00');
    if (Number.isNaN(data.getTime())) return '';
    return `<time class="acasa-data" datetime="${escapeHtml(a.date.slice(0, 10))}">
        <b>${data.getDate()}</b>${RO_MONTHS[data.getMonth()].slice(0, 3)}
    </time>`;
}

function durataActivitate(a) {
    if (a.hours) return textOre(a.hours);
    const interval = intervalActivitate(a);
    if (interval?.start && /[-–—]/.test(a.timeInterval)) {
        return textOre((interval.final - interval.start) / 3600000);
    }
    return 'Durată neprecizată';
}

function stareInscriere(a, inscris = isJoinedActivity(a)) {
    if (inscris) return 'Înscris ✓';
    if (isMyFacilitatedActivity(a)) return 'Organizezi';
    return activitateViitoare(a) ? 'Neînscris' : 'Înscrieri închise';
}

async function afiseazaPrezenta(host) {
    const email = getCurrentUser()?.email?.trim().toLowerCase();
    if (!email) return;
    const echipa = host.dataset.echipa === 'true';
    const coloana = encodeURIComponent(PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY);
    let url = `${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=Status,${coloana}&ActivityId=eq.${host.dataset.prezenta}`;
    if (!isOwner) url += `&${echipa ? PARTICIPATION_ORGANISER_COLUMN : 'VolunteerEmail'}=eq.${encodeURIComponent(email)}`;
    host.textContent = 'Se încarcă prezența…';
    try {
        const res = await supaFetch(url);
        if (!res.ok) throw new Error(res.status);
        const rows = await res.json();
        const absenti = rows.filter(esteAbsenta).length;
        const prezenti = rows.filter(r => !esteAbsenta(r) &&
            (r.Status === 'Approved' || r[PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY] === 'Acepted')).length;
        if (!rows.length) host.textContent = 'Prezență neînregistrată.';
        else if (echipa) host.textContent = `Prezențe confirmate · ${prezenti} · Absențe · ${absenti} · Neconfirmate · ${rows.length - prezenti - absenti}`;
        else host.textContent = prezenti ? 'Prezență confirmată' : absenti ? 'Absență înregistrată' : 'Prezență neconfirmată';
    } catch {
        host.textContent = 'Prezența nu a putut fi încărcată.';
    }
}

document.addEventListener('toggle', e => {
    if (!e.target.open || !e.target.matches('.agenda details')) return;
    const host = e.target.querySelector('[data-prezenta]');
    if (host) afiseazaPrezenta(host);
}, true);

function tabelActivitati(lista, inscrieri = false) {
    const randuri = lista.map(a => {
        const id = a.supabase_id || a.id;
        const admin = !inscrieri && canManageActivity(a);
        const viitoare = activitateViitoare(a);
        const trecuta = feedbackActivitateTrecuta(a);
        const inscris = inscrieri || isJoinedActivity(a);
        const organizez = isMyFacilitatedActivity(a);
        const echipa = isOwner || organizez;
        const stare = trecuta ? 'Încheiată' : viitoare ? 'Viitoare' : 'În desfășurare';
        const checklist = eticheteChecklist(a);
        const departament = departmentToSlug(a.departments?.[0]);
        const nr = a.participantsCount || 0;
        const participanti = `${nr} ${nr === 1 ? 'participant' : 'participanți'}`;
        const feedback = trecuta && inscris && !echipa ? feedbackButonHtml(a) : feedbackRezumatHtml(a);
        const editare = admin && viitoare && !organizez;
        const listaPrincipala = echipa && !editare;
        const inscriere = viitoare && !inscris;
        let principal = '';
        if (editare) principal = `<button type="button" class="agenda-inscrie" aria-label="Modifică · ${escapeHtml(a.name)}" onclick="openEditActivityModal(${id})">Modifică</button>`;
        else if (listaPrincipala) principal = `<button type="button" class="agenda-inscrie" aria-label="${participanti} · ${escapeHtml(a.name)}" onclick="showParticipants(${id})">${participanti}</button>`;
        else if (inscriere) principal = `<button type="button" class="agenda-inscrie" aria-label="Înscrie-mă · ${escapeHtml(a.name)}" onclick="openQuickJoinModal(${id})">Înscrie-mă</button>`;
        return `<article class="agenda-item${checklist ? ' agenda-item--checklist' : ''}" data-dept="${departament}" aria-label="${escapeHtml(a.name)}">
            <details>
                <summary>
                    <span class="agenda-data">${dataProgram(a)}<small>${escapeHtml(a.timeInterval || 'Oră neprecizată')}</small></span>
                    <span class="agenda-nume"><strong>${escapeHtml(a.name)}</strong>
                        <small>${escapeHtml(a.location || 'Loc neprecizat')} · ${durataActivitate(a)}</small>
                        <span class="agenda-etichete">
                            <span class="agenda-stare">${stare} · ${stareInscriere(a, inscris)}</span>
                            ${checklist}
                        </span>
                    </span>
                    <svg class="agenda-chevron" aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none">
                        <path d="m3 5.5 5 5 5-5" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                </summary>
                <div class="agenda-continut">
                    ${!viitoare && (echipa || inscris) ? `<p data-prezenta="${id}" data-echipa="${echipa}"></p>` : ''}
                    ${feedback}
                    ${renderActivityDepartmentBadgesHtml(a)}
                    ${a.organiser ? `<p class="agenda-meta">${escapeHtml(a.organiser)}</p>` : ''}
                    ${a.description ? `<p>${escapeHtml(a.description)}</p>` : ''}
                    <div class="agenda-actiuni">
                        ${!listaPrincipala ? `<button type="button" onclick="showParticipants(${id})">${participanti}</button>` : ''}
                        ${inscriere && (editare || listaPrincipala) ? `<button type="button" onclick="openQuickJoinModal(${id})">Înscrie-mă</button>` : ''}
                        ${inscrieri && viitoare ? `<button type="button" onclick="deleteActivity('my', ${a.my_activity_id || a.id})">Renunță</button>` : ''}
                        ${admin && !editare ? `<button type="button" onclick="openEditActivityModal(${id})">Modifică</button>` : ''}
                        ${admin ? `<button type="button" onclick="deleteActivity('current', ${id})">Șterge</button>` : ''}
                    </div>
                </div>
            </details>
            ${principal}
        </article>`;
    });
    return `<div class="agenda" aria-label="${inscrieri ? 'Înscrierile mele' : 'Activități'}">${randuri.join('')}</div>`;
}

function ordineActivitati(a, b) {
    return a.date.localeCompare(b.date) ||
        String(a.timeInterval || '').localeCompare(String(b.timeInterval || ''), 'ro', { numeric: true });
}

let timerProgram;
function actualizeazaProgramul() {
    renderCurrentActivities();
    renderMyActivities();
    renderJourney();
    if (isFacilitator) renderActivitatileMele();
}

function renderCurrentActivities() {
    const container = document.getElementById('current-activities-list');
    const active = [], arhiva = [];
    const acum = Date.now();
    let schimbare = Infinity;
    for (const a of currentActivities) {
        const interval = intervalActivitate(a);
        if (!interval) continue;
        const {start, final} = interval;
        if (final <= acum) {
            arhiva.push(a);
            continue;
        }
        schimbare = Math.min(schimbare, final.getTime());
        if (start && start > acum) schimbare = Math.min(schimbare, start.getTime());
        active.push(a);
    }
    clearTimeout(timerProgram);
    if (Number.isFinite(schimbare)) {
        timerProgram = setTimeout(actualizeazaProgramul, Math.min(2147483647, schimbare - acum + 100));
    }
    active.sort(ordineActivitati);
    const urmatoarea = active.find(a => activitateViitoare(a) &&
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
        const viitoare = active.filter(a => a !== urmatoarea && activitateViitoare(a)).slice(0, 3);
        lista.replaceChildren();
        lista.hidden = !viitoare.length && !!urmatoarea;
        document.querySelector('.acasa-cap h2').textContent = lista.hidden ? 'Activități' : 'În curând';
        if (activitatiIndisponibile()) lista.innerHTML = eroareActivitatiHtml();
        else if (!viitoare.length && !urmatoarea) lista.textContent = 'Nu sunt activități programate.';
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

    let listaProgram = active;
    const perioada = perioadaProgram.value;
    if (perioada === 'incheiate' || perioada === 'toate') {
        arhiva.sort(ordineActivitati).reverse();
        listaProgram = perioada === 'toate' ? active.concat(arhiva) : arhiva;
    } else if (perioada === 'acum' || perioada === 'viitoare') {
        listaProgram = active.filter(a => activitateViitoare(a) === (perioada === 'viitoare'));
    }
    const vizibile = filtreazaProgram(listaProgram);
    if (activitatiIndisponibile()) {
        container.innerHTML = eroareActivitatiHtml();
        return;
    }
    if (!vizibile.length) {
        const mesaj = perioada !== 'active' || listaProgram.length ? 'Nicio activitate pentru filtrele alese.' : 'Nu sunt activități programate.';
        container.innerHTML = `<div class="empty-state"><p>${mesaj}</p></div>`;
        return;
    }

    container.innerHTML = tabelActivitati(vizibile);
}

const istoricActivitati = document.getElementById('istoric-activitati');
istoricActivitati.addEventListener('toggle', afiseazaIstoricPersonal);
let cerereIstoric = 0;

async function afiseazaIstoricPersonal() {
    const cerere = ++cerereIstoric;
    if (!istoricActivitati.open) return;
    const host = document.getElementById('istoric-activitati-lista');
    host.textContent = 'Se încarcă…';
    try {
        const email = getCurrentUser().email.trim().toLowerCase();
        const coloane = encodeURIComponent('ActivityId,Status,Organiser Aproved');
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_PARTICIPATION_TABLE}?select=${coloane}&VolunteerEmail=eq.${encodeURIComponent(email)}&order=id.desc`);
        if (!res.ok) throw new Error(String(res.status));
        const randuri = await res.json();
        if (cerere !== cerereIstoric) return;
        const confirmate = new Set(randuri.filter(r => r.ActivityId != null && !esteAbsenta(r) &&
            (r.Status === 'Approved' || (r.Status === 'Pending' && r['Organiser Aproved'] === 'Acepted')))
            .map(r => String(r.ActivityId)));
        const lista = currentActivities.filter(a => feedbackActivitateTrecuta(a) &&
            confirmate.has(String(a.supabase_id)) && (isOwner || isFacilitator || isJoinedActivity(a)))
            .sort(ordineActivitati).reverse();
        host.innerHTML = lista.length ? tabelActivitati(lista, true) : '<p>Nu ai încă participări confirmate.</p>';
    } catch (err) {
        if (cerere === cerereIstoric) host.textContent = 'Istoricul nu s-a încărcat. Redeschide secțiunea pentru a reîncerca.';
    }
}

function renderMyActivities() {
    const container = document.getElementById('my-activities-list');
    const inscrieri = myActivities.filter(a => !feedbackActivitateTrecuta(a)).sort(ordineActivitati);
    container.innerHTML = activitatiIndisponibile() ? eroareActivitatiHtml()
        : inscrieri.length ? tabelActivitati(inscrieri, true)
        : '<div class="empty-state"><p>Nu ai înscrieri active.</p></div>';
    afiseazaIstoricPersonal();
    if (typeof feedbackAmintire === 'function') feedbackAmintire();
}
