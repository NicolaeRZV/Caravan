// =====================================================================
//  Notificări: clopoțelul din aplicație, setările și pornirea pe telefon.
//  Notificările le pune baza de date (supabase/notificari.sql); pe telefon
//  le trimite funcția „trimite-notificare”, iar sw.js le afișează.
// =====================================================================
(function () {
    const VAPID_PUBLIC = 'BNxeoUQpGYVupfCuH4WP9ESOQdpfNCHmZY58WKUk0KmEH-0d-nns4vP7EiNXI-cDnskRUA-y1lb95oyz-yf_-SM';
    const TIPURI = ['ore', 'anunturi', 'activitati', 'cotizatie'];
    const $ = (id) => document.getElementById(id);
    let lista = [];
    let incarcare = null;
    let ultimaCitire = 0;

    const rest = (cale, opt = {}) => supaFetch(`${SUPABASE_URL}/rest/v1/${cale}`, {
        ...opt,
        headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) }
    });

    // ---------------- Lista din clopoțel ----------------
    function cand(iso) {
        const d = new Date(iso);
        const min = Math.round((Date.now() - d.getTime()) / 60000);
        if (min < 1) return 'acum';
        if (min < 60) return `acum ${min} min`;
        const ore = Math.round(min / 60);
        if (ore < 24) return ore === 1 ? 'acum o oră' : `acum ${ore} ore`;
        if (ore < 48) return 'ieri';
        return d.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short' });
    }

    // Aprobările vechi nu au identificator de lot. Ora și titlul nu dovedesc legătura.
    function grupeaza(randuri) {
        const grupuri = [];
        const loturi = new Map();
        for (const n of randuri) {
            const lot = n.lot_id ?? n.batch_id;
            const aprobare = (n.tip === 'ore' && n.titlu === 'Ore aprobate')
                || (n.tip === 'cotizatie' && n.titlu === 'Cotizație confirmată');
            if (!aprobare || !String(lot ?? '').trim()) {
                grupuri.push([n]);
                continue;
            }
            const cheie = JSON.stringify([lot, n.tip, n.titlu, n.tab]);
            if (!loturi.has(cheie)) {
                const grup = [];
                loturi.set(cheie, grup);
                grupuri.push(grup);
            }
            loturi.get(cheie).push(n);
        }
        return grupuri;
    }

    function actualizare(n, inLot = false) {
        return `<button type="button" class="notif-item${n.citita ? '' : ' notif-item--noua'}" data-notif-id="${escapeHtml(n.id)}">
            ${inLot ? '' : `<span class="notif-item-titlu">${escapeHtml(n.titlu)}</span>`}
            <span class="notif-item-text">${escapeHtml(n.text)}</span>
            <span class="notif-item-cand">${escapeHtml(cand(n.creat_la))} · ${n.citita ? 'Citită' : 'Necitită'}</span>
        </button>`;
    }

    function grupHtml(grup, deschise) {
        const prima = grup[0];
        if (grup.length === 1) return actualizare(prima);
        const noi = grup.filter(n => !n.citita).length;
        return `<details class="notif-lot" data-grup="${escapeHtml(prima.id)}" ${deschise.has(String(prima.id)) ? 'open' : ''}>
            <summary>${escapeHtml(prima.titlu)} (${grup.length})
                <span>${noi ? (noi === 1 ? '1 necitită' : noi + ' necitite') : 'Toate citite'} · ${escapeHtml(cand(prima.creat_la))}</span>
            </summary>
            ${grup.map(n => actualizare(n, true)).join('')}
        </details>`;
    }

    function deseneaza() {
        const necitite = lista.filter(n => !n.citita).length;
        const numar = $('notif-numar');
        numar.hidden = !necitite;
        numar.textContent = necitite > 9 ? '9+' : String(necitite);
        $('notif-clopotel').setAttribute('aria-label', necitite ? `Notificări, ${necitite} necitite` : 'Notificări');
        $('notif-toate-citite').hidden = !necitite;
        const host = $('notif-lista');
        const deschise = new Set([...host.querySelectorAll('details[open]')].map(el => el.dataset.grup));
        host.innerHTML = lista.length
            ? grupeaza(lista).map(grup => grupHtml(grup, deschise)).join('')
            : '<p class="notif-gol">Nu ai notificări.</p>';
    }

    function incarca() {
        if (incarcare) return incarcare;
        incarcare = (async () => {
            try {
                // select=* include câmpurile opționale de lot și pe instalările cu schema extinsă.
                lista = await incarcaDupaData('notificari', '*');
                ultimaCitire = Date.now();
                deseneaza();
            } catch (e) {
                if (!lista.length) $('notif-lista').innerHTML = '<p class="notif-gol">Notificări indisponibile.</p>';
                console.warn('Notificările nu s-au încărcat', e);
            } finally {
                incarcare = null;
            }
        })();
        return incarcare;
    }

    async function marcheazaCitite(id) {
        const filtru = id ? `id=eq.${id}` : 'citita=eq.false';
        try {
            const res = await rest(`notificari?${filtru}`, { method: 'PATCH', body: JSON.stringify({ citita: true }) });
            if (!res.ok) throw new Error(String(res.status));
            if (incarcare) await incarcare;
            lista.forEach(n => { if (!id || n.id === id) n.citita = true; });
            deseneaza();
        } catch (e) { console.warn('Starea nu s-a salvat', e); }
    }

    let pornit = false;
    let destinatie;
    document.addEventListener('caravan-pornit', () => {
        pornit = true;
        if (destinatie) mergiLa(destinatie);
    }, { once: true });

    async function mergiLa(tab) {
        if (!tab) return;
        if (!pornit) { destinatie = tab; return; }
        if (tab === 'anunturi') {
            deschidePanou(false);
            const dialog = $('anunturi-dialog');
            if (!dialog.open) {
                $('notif-clopotel').focus({ preventScroll: true });
                dialog.showModal();
            }
            dialog.scrollTop = 0;
            if (!anunturiFormDeschis) {
                await anunturiIncarca();
                if (anunturiFormDeschis) return;
                anunturiToate = true;
                anunturiRender();
            }
            return;
        }
        if (isOwner && (tab === 'volunteer-stats' || tab === 'payments')) {
            deschideVerificari(tab === 'volunteer-stats' ? 'ore' : 'cotizatie');
            return;
        }
        if (tab === 'certificat' && $('etapa-certificat') && !isOwner) {
            goToTab('certificat');
            return;
        }
        if (tab === 'certificat') tab = 'hackathon';
        if (![...document.querySelectorAll('.tab-btn')].some(b => b.dataset.tab === tab)) return;
        goToTab(tab);
        if (tab === 'current-activities') reseteazaProgram();
        if (tab === 'total-hours') {
            document.querySelector('[data-ore-sectiune="ore"]').click();
            document.querySelector('.ore-filtre [data-stare=""]').click();
        }
    }

    function deschidePanou(deschis) {
        $('notif-panou').hidden = !deschis;
        $('notif-clopotel').setAttribute('aria-expanded', String(deschis));
        $('notif-meniu').classList.toggle('deschis', deschis);
        if (deschis) { incarca(); actualizeazaIndemn(); }
    }

    // ---------------- Telefonul ----------------
    const eIos = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const eInstalata = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    const sePoate = () => typeof configuratieDemo === 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

    function cheieOctetiDin(b64) {
        const pad = '='.repeat((4 - (b64.length % 4)) % 4);
        const sir = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
        return Uint8Array.from(sir, c => c.charCodeAt(0));
    }

    async function abonamentul() {
        if (!sePoate()) return null;
        const reg = await navigator.serviceWorker.getRegistration();
        return reg ? reg.pushManager.getSubscription() : null;
    }

    async function trimiteAbonamentul(sub) {
        const j = sub.toJSON();
        const res = await rest('rpc/ausf_push_aboneaza', {
            method: 'POST',
            body: JSON.stringify({ p_endpoint: j.endpoint, p_p256dh: j.keys.p256dh, p_auth: j.keys.auth })
        });
        if (!res.ok) throw new Error(await res.text());
    }

    async function pornestePush() {
        const permis = await Notification.requestPermission();
        if (permis !== 'granted') return false;
        const reg = await navigator.serviceWorker.ready;
        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
            sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: cheieOctetiDin(VAPID_PUBLIC) });
        }
        await trimiteAbonamentul(sub);
        return true;
    }

    async function oprestePush() {
        const sub = await abonamentul();
        if (!sub) return;
        try {
            await rest('rpc/ausf_push_dezaboneaza', { method: 'POST', body: JSON.stringify({ p_endpoint: sub.endpoint }) });
        } catch (e) { console.warn(e); }
        await sub.unsubscribe();
    }

    async function starePush() {
        if (typeof configuratieDemo !== 'undefined') return { text: 'Notificările pe telefon sunt oprite în prezentare.' };
        if (!sePoate()) {
            if (eIos() && !eInstalata()) return { text: 'Pe iPhone, notificările merg doar din aplicația pusă pe ecranul principal. În Safari apasă Partajare, apoi „Adaugă pe ecranul principal”, și deschide aplicația de acolo.' };
            return { text: 'Browserul acesta nu poate primi notificări. Deschide aplicația în Chrome sau Safari.' };
        }
        if (Notification.permission === 'denied') return { text: 'Notificările sunt blocate pentru acest site. Le poți permite din setările telefonului sau ale browserului.' };
        const sub = await abonamentul();
        if (sub && Notification.permission === 'granted') return { text: 'Pornite.', buton: 'Oprește notificările', pornite: true };
        return { text: 'Oprite.', buton: 'Pornește notificările', pornite: false };
    }

    async function actualizeazaStarea() {
        const s = await starePush();
        $('notif-push-stare').textContent = s.text;
        const btn = $('notif-push-btn');
        btn.hidden = !s.buton;
        if (s.buton) {
            btn.textContent = s.buton;
            btn.dataset.pornite = s.pornite ? '1' : '';
            btn.classList.toggle('submit-btn--secundar', !!s.pornite);
        }
    }

    async function actualizeazaIndemn() {
        const s = await starePush().catch(() => null);
        $('notif-telefon').hidden = !(s && s.buton && !s.pornite);
    }

    // ---------------- Setări ----------------
    async function incarcaSetari() {
        const casute = document.querySelectorAll('[data-notif-tip]');
        casute.forEach(c => { c.checked = true; c.disabled = true; });
        try {
            const res = await rest('notificari_setari?select=ore,anunturi,activitati,cotizatie');
            const randuri = res.ok ? await res.json() : [];
            const s = randuri[0] || {};
            casute.forEach(c => { c.checked = s[c.dataset.notifTip] !== false; });
        } finally {
            casute.forEach(c => { c.disabled = false; });
        }
    }

    async function salveazaSetari() {
        const corp = { email: (getCurrentUser()?.email || '').toLowerCase(), modificat_la: new Date().toISOString() };
        document.querySelectorAll('[data-notif-tip]').forEach(c => { corp[c.dataset.notifTip] = c.checked; });
        const mesaj = $('notif-setari-mesaj');
        mesaj.textContent = '';
        try {
            const res = await rest('notificari_setari?on_conflict=email', {
                method: 'POST',
                headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
                body: JSON.stringify(corp)
            });
            if (!res.ok) throw new Error(await res.text());
            mesaj.textContent = 'Salvat.';
        } catch (e) {
            console.error('Setările nu s-au salvat', e);
            mesaj.textContent = 'Nu s-a salvat. Încearcă din nou.';
        }
    }

    function deschideSetari() {
        deschidePanou(false);
        const dropdown = $('cont-dropdown');
        if (dropdown && !dropdown.hidden) {
            dropdown.hidden = true;
            $('cont-meniu')?.classList.remove('deschis');
            $('cont-trigger')?.setAttribute('aria-expanded', 'false');
        }
        $('notif-setari-mesaj').textContent = '';
        $('notif-setari-modal').classList.add('active');
        actualizeazaStarea();
        incarcaSetari();
    }

    function inchideSetari() { $('notif-setari-modal').classList.remove('active'); }

    // ---------------- Pornire ----------------
    document.addEventListener('DOMContentLoaded', () => {
        if (!$('notif-meniu') || !getCurrentUser()) return;

        $('notif-clopotel').addEventListener('click', (e) => {
            e.stopPropagation();
            deschidePanou($('notif-panou').hidden);
        });
        document.addEventListener('click', (e) => {
            if (!$('notif-panou').hidden && !e.target.closest('#notif-meniu')) deschidePanou(false);
        });
        document.addEventListener('keydown', (e) => {
            if (e.key !== 'Escape') return;
            if ($('notif-setari-modal').classList.contains('active')) inchideSetari();
            else if (!$('notif-panou').hidden) { deschidePanou(false); $('notif-clopotel').focus(); }
        });

        $('notif-anunturi').addEventListener('click', () => mergiLa('anunturi'));
        $('notif-lista').addEventListener('click', (e) => {
            const item = e.target.closest('[data-notif-id]');
            if (!item) return;
            const n = lista.find(x => String(x.id) === item.dataset.notifId);
            if (!n) return;
            if (!n.citita) marcheazaCitite(n.id);
            deschidePanou(false);
            const sectiuni = { ore: 'total-hours', activitati: 'current-activities', anunturi: 'anunturi', cotizatie: 'payments' };
            mergiLa(n.titlu === 'Certificat emis' ? 'certificat' : n.tab || sectiuni[n.tip]);
        });
        $('notif-toate-citite').addEventListener('click', (e) => { e.stopPropagation(); marcheazaCitite(); });

        document.addEventListener('click', (e) => {
            if (e.target.closest('[data-notif-setari]')) { e.preventDefault(); deschideSetari(); }
        });
        document.querySelectorAll('[data-notif-inchide]').forEach(b => b.addEventListener('click', inchideSetari));
        $('notif-setari-modal').addEventListener('click', (e) => { if (e.target.id === 'notif-setari-modal') inchideSetari(); });
        document.querySelectorAll('[data-notif-tip]').forEach(c => c.addEventListener('change', salveazaSetari));

        $('notif-push-btn').addEventListener('click', async (e) => {
            const btn = e.currentTarget;
            btn.disabled = true;
            try {
                if (btn.dataset.pornite) await oprestePush();
                else if (!(await pornestePush())) $('notif-push-stare').textContent = 'Nu ai permis notificările.';
            } catch (err) {
                console.error('Notificările nu au pornit', err);
                alert('Notificările nu au pornit. Încearcă din nou.');
            } finally {
                btn.disabled = false;
                if ($('notif-push-stare').textContent !== 'Nu ai permis notificările.') actualizeazaStarea();
                actualizeazaIndemn();
            }
        });

        // La ieșirea din cont, telefonul nu mai primește notificările acestui cont.
        document.addEventListener('click', (e) => {
            if (!e.target.closest('[data-cont-actiune="iesire"]')) return;
            const token = readSession()?.access_token;
            abonamentul().then(sub => {
                if (!sub || !token) return;
                fetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_push_dezaboneaza`, {
                    method: 'POST',
                    keepalive: true,
                    headers: { 'Content-Type': 'application/json', apikey: SUPABASE_KEY, Authorization: `Bearer ${token}` },
                    body: JSON.stringify({ p_endpoint: sub.endpoint })
                }).catch(() => {});
            }).catch(() => {});
        }, true);

        // Dacă telefonul are deja notificările pornite, îl legăm de contul de acum.
        abonamentul().then(sub => {
            if (sub && Notification.permission === 'granted') trimiteAbonamentul(sub).catch(e => console.warn(e));
        }).catch(() => {});

        // Deschis dintr-o notificare de pe telefon.
        const params = new URLSearchParams(location.search);
        const tinta = params.get('notif');
        if (tinta) {
            params.delete('notif');
            const ramas = params.toString();
            history.replaceState(null, '', location.pathname + (ramas ? `?${ramas}` : '') + location.hash);
            mergiLa(tinta);
        }

        if (typeof configuratieDemo === 'undefined' && 'serviceWorker' in navigator) {
            navigator.serviceWorker.addEventListener('message', (e) => {
                if (e.data?.tip === 'notificare-noua') incarca();
                if (e.data?.tip === 'deschide') { incarca(); mergiLa(e.data.tab); }
            });
        }

        incarca();
        function verificaNotificari() {
            if (document.visibilityState === 'visible' && Date.now() - ultimaCitire >= 10000) incarca();
        }
        setInterval(verificaNotificari, 60000);
        document.addEventListener('visibilitychange', verificaNotificari);
    });
})();
