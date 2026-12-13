async function loadChecklistFromSupabase() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?select=*&order=id.asc`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist fetch failed', res.status, text);
            checklistActivities = [];
            checklistCompletionCounts = {};
            return;
        }

        const rows = await res.json();
        const user = getCurrentUser();
        const userEmail = (user && user.email) ? user.email.toLowerCase() : null;

        checklistCompletionCounts = {};

        checklistActivities = rows.map(row => {
            const rawName = row[CHECKLIST_NAME_COLUMN] || '';
            const finishedRaw = row[CHECKLIST_FINISHED_COLUMN] || '';
            const inProgressRaw = row[CHECKLIST_IN_PROGRESS_COLUMN] || '';
            const required2 = row[CHECKLIST_REQUIRED_2_COLUMN] === true;

            const finishedList = finishedRaw
                ? finishedRaw.split(',').map(x => x.trim()).filter(Boolean)
                : [];
            const inProgressList = inProgressRaw
                ? inProgressRaw.split(',').map(x => x.trim()).filter(Boolean)
                : [];
            const finishedEmailsLower = finishedList.map(x => x.toLowerCase());
            const inProgressEmailsLower = inProgressList.map(x => x.toLowerCase());

            finishedEmailsLower.forEach(email => {
                if (!email) return;
                if (!checklistCompletionCounts[email]) {
                    checklistCompletionCounts[email] = 0;
                }
                checklistCompletionCounts[email] += 1;
            });

            return {
                id: row.id,
                supabase_id: row.id,
                name: rawName,
                required2,
                finishedRaw,
                finishedList,
                inProgressRaw,
                inProgressList,
                finishedCount: finishedList.length,
                inProgressCount: inProgressList.length,
                isCompletedByCurrentUser: userEmail ? finishedEmailsLower.includes(userEmail) : false,
                isInProgressByCurrentUser: userEmail ? inProgressEmailsLower.includes(userEmail) : false,
            };
        });

        setupChecklistSearchable();
    } catch (err) {
        console.error('Error loading checklist activities from Supabase', err);
        checklistActivities = [];
        checklistCompletionCounts = {};
        setupChecklistSearchable();
    }
}

let checklistSearchableInitialized = false;
function setupChecklistSearchable() {
    const searchInput = document.getElementById('activity-checklist-search');
    const valueInput = document.getElementById('activity-checklist-value');
    const dropdown = document.getElementById('activity-checklist-dropdown');
    const specialCheckbox = document.getElementById('activity-is-checklist-special');

    if (!searchInput || !valueInput || !dropdown) return;

    function renderDropdown(filter) {
        const items = checklistActivities || [];
        const term = (filter || '').toLowerCase().trim();
        const filtered = term
            ? items.filter(item => (item.name || '').toLowerCase().includes(term))
            : items;

        if (filtered.length === 0) {
            dropdown.innerHTML = '<div class="checklist-dropdown-empty">Nicio sarcină găsită</div>';
            return;
        }

        dropdown.innerHTML = filtered.map(item => `
            <div class="checklist-dropdown-item" data-value="${escapeHtml(item.name || '')}" data-id="${item.supabase_id || item.id}">
                ${escapeHtml(item.name || '')}${item.required2 ? ' <span style="font-size:0.75rem;color:var(--gray);">(necesită 2)</span>' : ''}
            </div>
        `).join('');

        dropdown.querySelectorAll('.checklist-dropdown-item').forEach(el => {
            el.addEventListener('click', () => {
                const val = el.getAttribute('data-value');
                searchInput.value = val;
                valueInput.value = val;
                dropdown.classList.remove('open');
                searchInput.blur();
            });
        });
    }

    if (!checklistSearchableInitialized) {
        checklistSearchableInitialized = true;
        searchInput.addEventListener('focus', () => {
            if (searchInput.disabled) return;
            renderDropdown(searchInput.value);
            dropdown.classList.add('open');
        });

        searchInput.addEventListener('input', () => {
            renderDropdown(searchInput.value);
            valueInput.value = searchInput.value;
            dropdown.classList.add('open');
        });

        searchInput.addEventListener('blur', () => {
            setTimeout(() => dropdown.classList.remove('open'), 150);
        });

        searchInput.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                dropdown.classList.remove('open');
                searchInput.blur();
            }
        });
    }

    if (specialCheckbox) {
        searchInput.disabled = !specialCheckbox.checked;
        if (!specialCheckbox.checked) {
            searchInput.value = '';
            valueInput.value = '';
        }
    }
}

async function addChecklistActivity() {
    if (!isOwner) {
        console.warn('Only owners can add checklist activities');
        return;
    }

    const nameInput = document.getElementById('checklist-name');
    if (!nameInput || !nameInput.value.trim()) return;

    const name = nameInput.value.trim();

    const payload = {};
    payload[CHECKLIST_NAME_COLUMN] = name;
    payload[CHECKLIST_FINISHED_COLUMN] = '';
    payload[CHECKLIST_IN_PROGRESS_COLUMN] = '';
    payload[CHECKLIST_REQUIRED_2_COLUMN] = false;

    showLoading('Adăugăm sarcina...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist insert failed', res.status, text);
            alert('Sarcina nu a putut fi adăugată. Încearcă din nou.');
            return;
        }

        nameInput.value = '';
        await loadChecklistFromSupabase();
        renderChecklist();
        if (typeof stRender === 'function' && stIncarcat) stRender();
    } finally {
        hideLoading();
    }
}

async function markChecklistDoneForActivity(activity) {
    const user = getCurrentUser();
    if (!user || !user.email || !activity || !activity.specialChecklistName) return;

    const email = user.email.trim();
    if (!email) return;

    const item = checklistActivities.find(
        a => (a.name || '').toLowerCase() === activity.specialChecklistName.toLowerCase()
    );
    if (!item) return;

    const finishedList = (item.finishedRaw || '')
        ? item.finishedRaw.split(',').map(x => x.trim()).filter(Boolean)
        : [];
    const inProgressList = (item.inProgressRaw || '')
        ? item.inProgressRaw.split(',').map(x => x.trim()).filter(Boolean)
        : [];

    const emailLower = email.toLowerCase();
    const alreadyFinished = finishedList.some(x => x.toLowerCase() === emailLower);
    if (alreadyFinished) return;

    const inProgressIndex = inProgressList.findIndex(x => x.toLowerCase() === emailLower);

    let newFinished = [...finishedList];
    let newInProgress = [...inProgressList];

    if (item.required2) {
        if (inProgressIndex >= 0) {
            newInProgress.splice(inProgressIndex, 1);
            newFinished.push(email);
        } else {
            newInProgress.push(email);
        }
    } else {
        newFinished.push(email);
    }

    const payload = {};
    payload[CHECKLIST_FINISHED_COLUMN] = newFinished.join(', ');
    payload[CHECKLIST_IN_PROGRESS_COLUMN] = newInProgress.join(', ');

    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_CHECKLIST_TABLE}?id=eq.${item.supabase_id}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(payload)
        });

        if (!res.ok) {
            const text = await res.text();
            console.error('Supabase checklist update failed', res.status, text);
            return;
        }

        await loadChecklistFromSupabase();
        renderChecklist();

        if (isOwner) {
            renderVolunteerStats();
        }
    } catch (err) {
        console.error('Error updating checklist when joining activity', err);
    }
}

let checklistFiltru = 'toate';

const CHECKLIST_BIFA_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5l4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';

function checklistMesaj(gata, total) {
    if (!total) return '';
    if (gata === 0) return 'Începe cu ce ai făcut deja: bifează prima sarcină.';
    if (gata === total) return 'Ai bifat tot checklistul. Felicitări! 🎉';
    const rest = total - gata;
    if (gata / total >= 0.5) return `Mai mult de jumătate! Mai ai ${rest} ${rest === 1 ? 'sarcină' : 'sarcini'}.`;
    return `Mai ai ${rest} ${rest === 1 ? 'sarcină' : 'sarcini'} de bifat.`;
}

function checklistHeroHtml(gata, total, eticheta, mesaj) {
    const pct = total ? Math.round(gata / total * 100) : 0;
    return `
        <div class="ck-hero">
            <div class="ck-hero-text">
                <div class="ck-hero-title"><span class="ck-marker">Checklist AUSF</span></div>
                <div class="ck-hero-sub">Școala pentru Viață</div>
                ${mesaj ? `<p class="ck-hero-msg">${mesaj}</p>` : ''}
            </div>
            <div class="ck-ring" style="--p:${pct}" role="img" aria-label="${gata} din ${total} ${eticheta}">
                <div class="ck-ring-in"><strong>${gata}</strong><span>din ${total}</span></div>
            </div>
        </div>
        <div class="ck-bar" aria-hidden="true"><span style="width:${pct}%"></span></div>`;
}

function renderChecklist() {
    const container = document.getElementById('checklist-list');
    if (!container) return;

    if (!container.dataset.filtruSetup) {
        container.dataset.filtruSetup = '1';
        container.addEventListener('click', (e) => {
            const b = e.target.closest('[data-ck-filtru]');
            if (!b) return;
            checklistFiltru = b.dataset.ckFiltru;
            renderChecklist();
        });
    }

    const items = checklistActivities || [];
    if (items.length === 0) {
        container.innerHTML = '<div class="empty-state"><p>Checklistul este gol.</p></div>';
        return;
    }

    // Fondatorii: câți elevi au terminat fiecare sarcină.
    if (isOwner) {
        const elevi = ownerVolunteersReady
            ? (allVolunteers || []).filter(v => !['owner', 'facilitator'].includes(String(v.Privilegii || '').trim().toLowerCase())).length
            : 0;
        container.innerHTML = `
            <div class="ck-owner-sum">${items.length} sarcini${elevi ? ` · ${elevi} elevi` : ''}</div>
            <ol class="ck-list">${items.map((item, i) => {
                const n = item.finishedCount || 0;
                const pct = elevi ? Math.min(100, Math.round(n / elevi * 100)) : 0;
                const extra = item.required2 && item.inProgressCount ? ` · ${item.inProgressCount} la 1 din 2` : '';
                return `
                <li class="ck-row ck-row--owner">
                    <span class="ck-nr">${i + 1}</span>
                    <div class="ck-body">
                        <div class="ck-name">${escapeHtml(item.name || '')}${item.required2 ? ' <span class="ck-badge">2×</span>' : ''}</div>
                        <div class="ck-owner-line">
                            <span class="ck-mini-bar"><span style="width:${pct}%"></span></span>
                            <span class="ck-owner-nr">${n}${elevi ? ` din ${elevi}` : ''} au terminat${extra}</span>
                        </div>
                    </div>
                </li>`;
            }).join('')}</ol>`;
        return;
    }

    // Facilitatorii au terminat deja programul: văd lista, toată bifată.
    if (isFacilitator) {
        container.innerHTML = `
            ${checklistHeroHtml(items.length, items.length, 'sarcini', 'Ca facilitator ai trecut deja prin checklist. Așa arată el pentru elevi.')}
            <ol class="ck-list">${items.map(item => `
                <li class="ck-row ck-row--done">
                    <span class="ck-box">${CHECKLIST_BIFA_SVG}</span>
                    <div class="ck-body"><div class="ck-name">${escapeHtml(item.name || '')}</div></div>
                </li>`).join('')}</ol>`;
        return;
    }

    const gata = items.filter(i => i.isCompletedByCurrentUser).length;
    const deFacut = items.length - gata;
    const vizibile = items.filter(i =>
        checklistFiltru === 'bifate' ? i.isCompletedByCurrentUser
        : checklistFiltru === 'defacut' ? !i.isCompletedByCurrentUser
        : true);
    const chip = (k, text, n) =>
        `<button type="button" class="ck-chip${checklistFiltru === k ? ' is-on' : ''}" data-ck-filtru="${k}" aria-pressed="${checklistFiltru === k}">${text} <span>${n}</span></button>`;

    container.innerHTML = `
        ${checklistHeroHtml(gata, items.length, 'sarcini bifate', checklistMesaj(gata, items.length))}
        <div class="ck-chips" role="group" aria-label="Arată">
            ${chip('toate', 'Toate', items.length)}${chip('defacut', 'De făcut', deFacut)}${chip('bifate', 'Bifate', gata)}
        </div>
        ${vizibile.length === 0
            ? `<div class="ck-gol">${checklistFiltru === 'bifate' ? 'Nu ai bifat nimic încă.' : 'Nimic de făcut. Ai bifat tot! 🎉'}</div>`
            : `<ol class="ck-list">${vizibile.map(item => {
                const done = item.isCompletedByCurrentUser;
                const half = !done && item.required2 && item.isInProgressByCurrentUser;
                const stare = done ? 'ck-row--done' : (half ? 'ck-row--half' : '');
                const meta = item.required2
                    ? (done ? 'Făcut de 2 ori' : (half ? '1 din 2 · mai bifează o dată după a doua oară' : 'Se bifează de 2 ori'))
                    : '';
                const label = done ? 'Debifează' : 'Bifează';
                return `
                <li>
                    <button type="button" class="ck-row ${stare}" data-bifa="${item.supabase_id}" aria-pressed="${!!done}" aria-label="${label}: ${escapeHtml(item.name || '')}">
                        <span class="ck-box">${done ? CHECKLIST_BIFA_SVG : (half ? '<span class="ck-half">1/2</span>' : '')}</span>
                        <span class="ck-body">
                            <span class="ck-name">${escapeHtml(item.name || '')}</span>
                            ${meta ? `<span class="ck-meta">${meta}</span>` : ''}
                        </span>
                    </button>
                </li>`;
            }).join('')}</ol>`}`;
}
