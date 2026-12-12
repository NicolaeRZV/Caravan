// =====================================================================
//  Contul utilizatorului logat: sesiunea, deconectarea, rangul (Privilegii), antetul,
//  panoul de profil și rândul lui din tabelul Voluntari.
//  Face parte din aplicația principală (index.html); fișierele din js/ se încarcă
//  în ordinea din index.html și își folosesc funcțiile unele altora.
// =====================================================================

// Utilizatorul logat (din sesiunea salvată de supabase-api.js)
function getCurrentUser() {
    const session = readSession();
    return session && session.user ? session.user : null;
}

// Redirect to login page if not authenticated
function requireAuth() {
    const user = getCurrentUser();
    if (!user) {
        window.location.href = 'login.html';
        return null;
    }
    return user;
}

// Global logout handler (can be used from HTML onclick)
async function handleLogout() {
    localStorage.removeItem('ausf_joinedActivityIds');
    await apiSignOut();
    window.location.href = 'login.html';
}

// Expose logout globally for inline handlers
window.handleLogout = handleLogout;

// Fetch volunteer Privilegii (Rank) from Voluntari by email
async function fetchVolunteerPrivilegii(email) {
    if (!email) return null;
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=Privilegii`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!res.ok) return null;
        const rows = await res.json();
        return rows.length > 0 && rows[0].Privilegii != null ? rows[0].Privilegii : null;
    } catch (err) {
        console.error('Error fetching Privilegii from Voluntari', err);
        return null;
    }
}

function getUserDisplayName(user) {
    const meta = (user && user.user_metadata) || {};
    return String(meta.name || meta.full_name || (user && user.email) || '').trim();
}

function getInitials(name) {
    const clean = String(name || '').replace(/@.*/, '').trim();
    if (!clean) return '?';
    const parts = clean.split(/[\s._-]+/).filter(Boolean);
    const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : clean.slice(0, 2);
    return letters.toUpperCase();
}

// Setup header UI with user email and Rank from Privilegii
async function setupAuthUI(user) {
    const emailEl = document.getElementById('user-email');
    const rankEl = document.getElementById('user-rank');
    if (emailEl && user.email) {
        emailEl.textContent = user.email;
    }
    const displayName = getUserDisplayName(user);
    const nameEl = document.getElementById('user-name');
    if (nameEl) nameEl.textContent = displayName;
    const avatarEl = document.getElementById('user-avatar');
    if (avatarEl) avatarEl.textContent = getInitials(displayName);
    userPrivilegii = await fetchVolunteerPrivilegii(user?.email || '');
    isOwner = userPrivilegii === 'Owner';
    isFacilitator = !isOwner && (userPrivilegii || '').trim().toLowerCase() === 'facilitator';
    document.body.classList.toggle('is-owner', isOwner);
    document.body.classList.toggle('is-facilitator', isFacilitator);
    if (rankEl && userPrivilegii) {
        rankEl.textContent = userPrivilegii;
        rankEl.style.display = '';
    } else if (rankEl) {
        rankEl.style.display = 'none';
    }

    // Show owner-only UI elements and load global stats for owners
    document.querySelectorAll('.owner-only').forEach(el => {
        el.style.display = isOwner ? '' : 'none';
    });
    // Progresul personal (certificat, orele tale) nu e pentru fondatori
    applyPersonalProgressVisibility();
    if (isOwner) loadAllVolunteersForOwner();

    setupProfilePanel();
    await loadMyVolunteerProfile();
}

let profilePanelInitialized = false;

function setupProfilePanel() {
    if (profilePanelInitialized) return;
    const disp = document.getElementById('profile-disponibilitate');
    const dept = document.getElementById('profile-departament');
    const hint = document.getElementById('profile-save-hint');
    if (!disp || !dept) return;
    profilePanelInitialized = true;

    dept.innerHTML =
        '<option value="">— Alege —</option>' +
        DEPARTAMENT_OPTIONS.map(
            opt => `<option value="${escapeHtml(opt)}">${escapeHtml(opt)}</option>`
        ).join('');

    const showHint = (msg, isErr) => {
        if (!hint) return;
        hint.textContent = msg || '';
        hint.style.color = isErr ? '#c62828' : 'var(--gray)';
    };

    disp.addEventListener('change', async () => {
        showHint('Se salvează…');
        showLoading('Salvare…');
        try {
            const val = (disp.value || '').trim();
            await upsertVolunteerFieldsForCurrentUser({
                Disponibilitate: val || null
            });
            await loadMyVolunteerProfile();
            showHint('Disponibilitate salvată.');
        } catch (e) {
            showHint('Nu s-a putut salva. Încearcă din nou.', true);
        } finally {
            hideLoading();
        }
    });

    dept.addEventListener('change', async () => {
        if ((userPrivilegii || '').trim() === 'Voluntar') return;
        showHint('Se salvează…');
        showLoading('Salvare…');
        try {
            const val = (dept.value || '').trim();
            await upsertVolunteerFieldsForCurrentUser({
                Departament: val || null
            });
            await loadMyVolunteerProfile();
            showHint('Departament salvat.');
        } catch (e) {
            showHint('Nu s-a putut salva. Încearcă din nou.', true);
        } finally {
            hideLoading();
        }
    });
}

async function loadMyVolunteerProfile() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    const disp = document.getElementById('profile-disponibilitate');
    const deptWrap = document.getElementById('profile-departament-wrap');
    const dept = document.getElementById('profile-departament');

    try {
        const res = await supaFetch(
            `${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=Disponibilitate,Departament,Privilegii`,
            {
                method: 'GET',
                headers: {
                    'Content-Type': 'application/json',
                },
            }
        );
        if (!res.ok) return;
        const rows = await res.json();
        const row = rows && rows[0] ? rows[0] : null;
        const rank = ((row && row.Privilegii) ? row.Privilegii : userPrivilegii || '').trim();

        if (disp) {
            const d = (row && row.Disponibilitate) ? String(row.Disponibilitate).trim() : '';
            disp.value = d === 'Dimineata' || d === 'Seara' ? d : '';
        }
        if (dept && deptWrap) {
            const showDept = rank && rank !== 'Voluntar';
            deptWrap.style.display = showDept ? '' : 'none';
            if (showDept) {
                const depVal = normalizeDepartament(row && row.Departament);
                dept.value = DEPARTAMENT_OPTIONS.includes(depVal) ? depVal : '';
            }
        }
    } catch (err) {
        console.error('Error loading volunteer profile', err);
    }
}

async function ensureVolunteerRowExistsForCurrentUser() {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return null;

    const name = (user.user_metadata && (user.user_metadata.name || user.user_metadata.full_name)) || email;

    try {
        const checkRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id`, {
            method: 'GET',
            headers: {
                'Content-Type': 'application/json',
            },
        });
        if (!checkRes.ok) return null;
        const rows = await checkRes.json();
        if (rows.length > 0) return rows[0];

        const insertPayload = {
            NumeComplet: name,
            Email: email,
            OreVoluntariat: 0,
            OreNeaprobate: 0,
            Privilegii: 'Voluntar'
        };
        const insertRes = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?select=*`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Prefer': 'return=representation'
            },
            body: JSON.stringify(insertPayload)
        });
        if (!insertRes.ok) return null;
        const inserted = await insertRes.json();
        return inserted && inserted[0] ? inserted[0] : null;
    } catch (err) {
        console.error('Error ensuring volunteer row exists', err);
        return null;
    }
}

// Upsert extra fields into Voluntari row for current user (Telefon, Disponibilitate, Departament, etc.)
async function upsertVolunteerFieldsForCurrentUser(fields) {
    const user = getCurrentUser();
    const email = (user && user.email) ? user.email.trim() : '';
    if (!email) return;

    const cleaned = {};
    Object.keys(fields || {}).forEach(k => {
        const v = fields[k];
        if (v === undefined) return;
        cleaned[k] = v === null ? null : String(v).trim();
    });
    if (Object.keys(cleaned).length === 0) return;

    const existing = await ensureVolunteerRowExistsForCurrentUser();
    const volunteerId = existing?.id;

    // PATCH by email if id is missing (shouldn't happen, but safe)
    const filter = volunteerId ? `id=eq.${volunteerId}` : `Email=eq.${encodeURIComponent(email)}`;

    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?${filter}`, {
            method: 'PATCH',
            headers: {
                'Content-Type': 'application/json',
            },
            body: JSON.stringify(cleaned)
        });
        if (!res.ok) {
            const text = await res.text();
            console.error('Failed to update Voluntari fields', res.status, text);
        }
    } catch (err) {
        console.error('Error updating Voluntari fields', err);
    }
}
