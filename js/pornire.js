// =====================================================================
//  Pornirea aplicației: ce se întâmplă la deschiderea paginii, tab-urile, formularele,
//  redesenarea ecranului și funcțiile chemate din butoanele din HTML.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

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
