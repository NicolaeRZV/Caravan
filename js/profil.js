// =====================================================================
//  Meniul contului (sus, în dreapta): apeși pe nume și se deschide.
//  • Profilul meu: nume, telefon (se salvează în Voluntari și în cont),
//    disponibilitatea și departamentele (din cont.js).
//  • Schimbă parola: cere parola de acum, apoi pe cea nouă.
//  • Instalează aplicația (dacă telefonul o permite) și Ieșire din cont.
//  Se încarcă după cont.js, navigare.js și folosește: supaFetch, readSession,
//  saveSession, apiSignIn, apiUpdatePassword, getCurrentUser, handleLogout,
//  getUserDisplayName, getInitials, SUPABASE_URL, SUPABASE_KEY, SUPABASE_VOLUNTEER_TABLE.
// =====================================================================

(function () {
    const $ = (id) => document.getElementById(id);

    // ---------- telefonul (aceleași reguli ca la crearea contului) ----------
    function profilNormalizeazaTelefon(raw) {
        let p = String(raw || '').replace(/[\s.\-()\/]/g, '');
        if (p.startsWith('00')) p = '+' + p.slice(2);
        if (p.startsWith('+40')) p = '0' + p.slice(3);
        if (/^7\d{8}$/.test(p)) p = '0' + p;
        return p;
    }
    function profilTelefonValid(t) {
        return /^0\d{9}$/.test(t) || /^\+\d{8,15}$/.test(t);
    }

    // ---------- meniul ----------
    function meniuDeschis() { return !$('cont-dropdown').hidden; }
    function deschideMeniu() {
        completeazaCap();
        $('cont-dropdown').hidden = false;
        $('cont-trigger').setAttribute('aria-expanded', 'true');
        $('cont-meniu').classList.add('deschis');
        const primul = $('cont-dropdown').querySelector('.cont-item:not([hidden])');
        if (primul) primul.focus({ preventScroll: true });
    }
    function inchideMeniu(focusTrigger) {
        if (!$('cont-dropdown') || $('cont-dropdown').hidden) return;
        $('cont-dropdown').hidden = true;
        $('cont-trigger').setAttribute('aria-expanded', 'false');
        $('cont-meniu').classList.remove('deschis');
        if (focusTrigger) $('cont-trigger').focus();
    }
    function completeazaCap() {
        const user = getCurrentUser();
        const nume = $('user-name')?.textContent || getUserDisplayName(user) || '';
        $('cont-nume').textContent = nume;
        $('cont-email').textContent = (user && user.email) || '';
        const rang = etichetaRang(userPrivilegii);
        $('cont-rang').textContent = rang ? `Rang: ${rang}` : '';
        $('cont-rang').hidden = !rang;
        $('cont-avatar-mare').textContent = getInitials(nume);
        // „Instalează” apare doar când telefonul permite instalarea
        const pwa = $('pwa-install-btn');
        $('cont-instaleaza').hidden = !pwa || pwa.hidden;
    }

    // ---------- Profilul meu ----------
    let randulMeu = null;

    async function incarcaRandulMeu() {
        const user = getCurrentUser();
        const email = (user && user.email) || '';
        if (!email) return null;
        try {
            const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}&select=id,NumeComplet,Telefon`, { method: 'GET' });
            if (!res.ok) return null;
            const rows = await res.json();
            return rows[0] || null;
        } catch (e) {
            return null;
        }
    }

    function mesajProfil(text, eroare) {
        const el = $('profil-date-mesaj');
        if (!el) return;
        el.textContent = text || '';
        el.classList.toggle('form-hint--eroare', !!eroare);
        el.classList.toggle('form-hint--ok', !eroare && !!text);
    }

    async function deschideProfilul() {
        inchideMeniu();
        const user = getCurrentUser();
        mesajProfil('');
        $('profil-nume').value = $('user-name')?.textContent || getUserDisplayName(user) || '';
        $('profil-email').value = (user && user.email) || '';
        $('profil-telefon').value = '';
        const cine = $('profil-cine');
        if (cine) cine.textContent = [$('profil-nume').value, $('profil-email').value].filter(Boolean).join(' · ');
        afiseazaCertificatProfil();
        $('profil-modal')?.classList.add('active');
        randulMeu = await incarcaRandulMeu();
        if (randulMeu) {
            if (randulMeu.NumeComplet) $('profil-nume').value = randulMeu.NumeComplet;
            $('profil-telefon').value = randulMeu.Telefon || '';
        }
    }

    async function actualizeazaNumeleInCont(nume) {
        const s = readSession();
        if (!s || !s.access_token) return false;
        try {
            const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` },
                body: JSON.stringify({ data: { name: nume } })
            });
            if (!res.ok) return false;
            const user = await res.json().catch(() => null);
            const nou = Object.assign({}, s.user || {}, user && user.email ? user : {});
            nou.user_metadata = Object.assign({}, (s.user && s.user.user_metadata) || {}, (user && user.user_metadata) || {}, { name: nume });
            saveSession({ access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, user: nou });
            return true;
        } catch (e) {
            return false;
        }
    }

    async function salveazaProfilul(e) {
        e.preventDefault();
        const nume = $('profil-nume').value.replace(/\s+/g, ' ').trim();
        const telefonScris = $('profil-telefon').value.trim();
        const telefon = telefonScris ? profilNormalizeazaTelefon(telefonScris) : '';

        if (nume.length < 3 || !/\s/.test(nume)) return mesajProfil('Scrie numele complet (prenume și nume).', true);
        if (nume.length > 80) return mesajProfil('Numele e prea lung.', true);
        if (telefonScris && !profilTelefonValid(telefon)) return mesajProfil('Numărul de telefon nu pare corect. Exemplu: 0712 345 678.', true);

        const schimbari = {};
        if (!randulMeu || nume !== (randulMeu.NumeComplet || '')) schimbari.NumeComplet = nume;
        if (!randulMeu || telefon !== (randulMeu.Telefon || '')) schimbari.Telefon = telefon || null;
        const numeVechi = $('user-name')?.textContent || '';
        if (!Object.keys(schimbari).length && nume === numeVechi) return mesajProfil('Nu ai schimbat nimic.');

        mesajProfil('Se salvează…');
        try {
            if (Object.keys(schimbari).length) {
                if (typeof ensureVolunteerRowExistsForCurrentUser === 'function') await ensureVolunteerRowExistsForCurrentUser();
                const email = getCurrentUser()?.email || '';
                const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${SUPABASE_VOLUNTEER_TABLE}?Email=eq.${encodeURIComponent(email)}`, {
                    method: 'PATCH',
                    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
                    body: JSON.stringify(schimbari)
                });
                if (!res.ok) throw new Error(await res.text());
                const rows = await res.json().catch(() => []);
                if (Array.isArray(rows) && rows[0]) randulMeu = rows[0];
            }
            if (nume !== numeVechi) await actualizeazaNumeleInCont(nume);

            // antetul și restul paginii folosesc numele nou
            $('user-name').textContent = nume;
            actualizeazaNavigarea();
            $('user-avatar').textContent = getInitials(nume);
            const cine = $('profil-cine');
            if (cine) cine.textContent = [nume, getCurrentUser()?.email].filter(Boolean).join(' · ');
            $('profil-telefon').value = telefon;
            mesajProfil('Salvat.');
        } catch (err) {
            console.error('Profilul nu s-a putut salva', err);
            mesajProfil('Nu s-a putut salva. Încearcă din nou.', true);
        }
    }

    // ---------- Schimbă parola ----------
    function mesajParola(text, eroare) {
        const el = $('parola-mesaj');
        el.textContent = text || '';
        el.classList.toggle('form-hint--eroare', !!eroare);
        el.classList.toggle('form-hint--ok', !eroare && !!text);
    }
    function deschideParola() {
        inchideMeniu();
        $('parola-form').reset();
        ['parola-veche', 'parola-noua', 'parola-noua-2'].forEach(id => { $(id).type = 'password'; });
        mesajParola('');
        $('parola-modal').classList.add('active');
        setTimeout(() => $('parola-veche').focus(), 50);
    }
    let parolaObligatorie = false;
    function inchideParola() {
        if (parolaObligatorie) return;
        $('parola-modal').classList.remove('active');
    }
    function deschideParolaObligatorie() {
        parolaObligatorie = true;
        const modal = $('parola-modal');
        modal.classList.add('parola-obligatorie');
        $('parola-titlu').textContent = 'Alege-ți parola';
        $('parola-obligatorie-text').hidden = false;
        $('parola-form').reset();
        mesajParola('');
        modal.classList.add('active');
        setTimeout(() => $('parola-noua').focus(), 50);
    }
    function terminaParolaObligatorie() {
        parolaObligatorie = false;
        const modal = $('parola-modal');
        modal.classList.remove('parola-obligatorie', 'active');
        $('parola-titlu').textContent = 'Schimbă parola';
        $('parola-obligatorie-text').hidden = true;
    }

    async function schimbaParola(e) {
        e.preventDefault();
        const veche = $('parola-veche').value;
        const noua = $('parola-noua').value;
        const noua2 = $('parola-noua-2').value;
        if (parolaObligatorie) {
            if (noua.length < 8) return mesajParola('Parola trebuie să aibă cel puțin 8 caractere.', true);
            if (noua !== noua2) return mesajParola('Cele două parole nu sunt la fel.', true);
            const sesiune = await getValidSession();
            if (!sesiune) return goToLogin();
            mesajParola('Salvăm parola…');
            const r = await apiUpdatePassword(sesiune.access_token, noua, { schimba_parola: false });
            if (r.error) return mesajParola(r.error, true);
            const actuala = readSession();
            if (actuala) saveSession({ ...actuala, user: r.user || { ...actuala.user, user_metadata: { ...(actuala.user?.user_metadata || {}), schimba_parola: false } } });
            terminaParolaObligatorie();
            if (typeof showToast === 'function') showToast('Parola a fost salvată.');
            return;
        }
        if (!veche) return mesajParola('Scrie parola de acum.', true);
        if (noua.length < 8) return mesajParola('Parola nouă trebuie să aibă cel puțin 8 caractere.', true);
        if (noua !== noua2) return mesajParola('Cele două parole noi nu sunt la fel.', true);
        if (noua === veche) return mesajParola('Parola nouă e la fel ca cea de acum.', true);

        const email = getCurrentUser()?.email || '';
        mesajParola('Verificăm parola de acum…');
        const login = await apiSignIn(email, veche);
        if (login.error) return mesajParola('Parola de acum nu e corectă.', true);

        mesajParola('Schimbăm parola…');
        const r = await apiUpdatePassword(login.session.access_token, noua);
        if (r.error) return mesajParola(r.error, true);
        $('parola-form').reset();
        mesajParola('Gata, parola a fost schimbată. Data viitoare intri cu parola nouă.');
    }

    // ---------- pornire ----------
    document.addEventListener('DOMContentLoaded', () => {
        const trigger = $('cont-trigger');
        const dropdown = $('cont-dropdown');
        if (!trigger || !dropdown) return;

        trigger.addEventListener('click', (e) => {
            e.stopPropagation();
            meniuDeschis() ? inchideMeniu() : deschideMeniu();
        });
        document.addEventListener('click', (e) => {
            if (meniuDeschis() && !e.target.closest('#cont-meniu')) inchideMeniu();
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape') {
                if (meniuDeschis()) inchideMeniu(true);
                else if ($('parola-modal').classList.contains('active')) inchideParola();
            }
            if (!meniuDeschis() || !['ArrowDown', 'ArrowUp'].includes(e.key)) return;
            const iteme = [...dropdown.querySelectorAll('.cont-item:not([hidden])')];
            const i = iteme.indexOf(document.activeElement);
            const urm = e.key === 'ArrowDown' ? (i + 1) % iteme.length : (i - 1 + iteme.length) % iteme.length;
            iteme[urm]?.focus();
            e.preventDefault();
        });

        dropdown.addEventListener('click', (e) => {
            const item = e.target.closest('[data-cont-actiune]');
            if (!item) return;
            const actiune = item.dataset.contActiune;
            if (actiune === 'profil') deschideProfilul();
            else if (actiune === 'parola') deschideParola();
            else if (actiune === 'instaleaza') { inchideMeniu(); $('pwa-install-btn')?.click(); }
            else if (actiune === 'iesire') { inchideMeniu(); handleLogout(); }
        });

        $('profil-date-form')?.addEventListener('submit', salveazaProfilul);
        $('parola-form')?.addEventListener('submit', schimbaParola);
        $('parola-arata')?.addEventListener('change', (e) => {
            ['parola-veche', 'parola-noua', 'parola-noua-2'].forEach(id => { $(id).type = e.target.checked ? 'text' : 'password'; });
        });
        document.querySelectorAll('[data-parola-inchide]').forEach(b => b.addEventListener('click', inchideParola));
        $('parola-modal')?.addEventListener('click', (e) => { if (e.target.id === 'parola-modal') inchideParola(); });

        if (getCurrentUser()?.user_metadata?.schimba_parola === true) deschideParolaObligatorie();

        // Linkul „Profilul meu” din pagină deschide aceeași fereastră, cu datele completate.
        document.addEventListener('click', (e) => {
            const link = e.target.closest('.profil-link');
            if (link) setTimeout(deschideProfilul, 0);
        }, true);
    });
})();
