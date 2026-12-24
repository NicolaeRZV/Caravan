document.addEventListener('DOMContentLoaded', async () => {
    const user = requireAuth();
    if (!user) return;

    const profil = await setupAuthUI(user);

    // Cererile care nu depind una de alta pleacă în paralel.
    const porneste = (nume) => (typeof window[nume] === 'function' ? window[nume]() : null);
    const pasi = [
        porneste('initCotizatie'),
        porneste('initAnunturi'),
        (async () => {
            await Promise.all([loadData(profil), loadPendingPresenceApprovalsForCurrentUser()]);
            setupTabs();
            initAcasa();
            setupForms();
            renderAll();
            setDefaultDate();
            // Acestea folosesc orele și activitățile încărcate mai sus.
            await Promise.all([porneste('initSituatie'), porneste('initHackathon'), porneste('initFeedback')]);
        })()
    ];
    const rezultate = await Promise.allSettled(pasi);
    document.dispatchEvent(new Event('caravan-pornit'));
    rezultate.filter(r => r.status === 'rejected').forEach(r => console.error(r.reason));
});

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

            actualizeazaNavigarea();
            actualizeazaRezumat();
            window.scrollTo({ top: 0, behavior: 'instant' });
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

function setupForms() {
    initActivityDepartmentCheckboxes();


    const addCurrentBtn = document.getElementById('add-current-activity');
    addCurrentBtn?.addEventListener('click', () => {
        if (canCreateActivities()) openActivityModal('current');
    });
    document.getElementById('add-my-activity')?.addEventListener('click', () => {
        openJoinActivityModal();
    });

    const modal = document.getElementById('activity-modal');
    const submit = document.getElementById('activity-submit-btn');
    document.getElementById('activity-form').addEventListener('submit', async e => {
        e.preventDefault();
        if (submit.disabled) return;
        submit.disabled = true;
        const label = submit.textContent;
        submit.textContent = 'Se salvează…';
        try {
            await addActivity('current');
        } finally {
            submit.disabled = false;
            submit.textContent = label;
        }
    });
    modal.querySelector('.close').addEventListener('click', closeModal);
    document.getElementById('activity-cancel').addEventListener('click', closeModal);
    modal.addEventListener('cancel', e => {
        e.preventDefault();
        closeModal();
    });
    document.getElementById('close-join-modal').addEventListener('click', closeJoinModal);
    document.getElementById('join-activity-modal').addEventListener('click', (e) => {
        if (e.target.id === 'join-activity-modal') closeJoinModal();
    });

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

    setupActivityVolunteerPickers();
}

function renderAll() {
    renderJourney();
    renderQuickVolunteerHours();
    renderCurrentActivities();
    renderMyActivities();
    renderMyActivitys();
    renderTotalHours();
    renderChecklist();
    applyPersonalProgressVisibility();
}

window.deleteActivity = deleteActivity;
window.selectActivityForJoin = selectActivityForJoin;
window.showParticipants = showParticipants;
window.changeVolunteerRank = changeVolunteerRank;
window.changeVolunteerDeptRole = changeVolunteerDeptRole;
window.approveAllPendingHours = approveAllPendingHours;
window.approveParticipation = approveParticipation;
window.declineParticipation = declineParticipation;
window.toggleVolunteerSelected = toggleVolunteerSelected;
window.toggleAllVisibleVolunteers = toggleAllVisibleVolunteers;
window.bulkAddVolunteerHours = bulkAddVolunteerHours;
window.bulkRemoveVolunteerHours = bulkRemoveVolunteerHours;
window.bulkApproveVolunteerHours = bulkApproveVolunteerHours;
window.bulkUnapproveVolunteerHours = bulkUnapproveVolunteerHours;
window.setOrganiserApproval = setOrganiserApproval;
window.markVolunteerNoShow = markVolunteerNoShow;
window.openQuickJoinModal = openQuickJoinModal;
