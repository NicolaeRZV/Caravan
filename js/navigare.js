(function () {
    const GRUP = {
        'acasa': 'acasa',
        'conturi': 'admin',
        'current-activities': 'activitati',
        'my-activities': 'activitati',
        'my-activitys': 'activitati',
        'total-hours': 'ore',
        'checklist': 'parcurs',
        'hackathon': 'parcurs',
        'payments': 'cotizatie',
        'participanti': 'admin',
        'volunteer-stats': 'admin',
        'statistici': 'admin'
    };
    const ultimul = {};
    let programat = false;

    const subTaburi = () => [...document.querySelectorAll('nav.tabs .tab-btn')];

    function directieIntrare(buton) {
        let anterior = buton.parentElement?.querySelector(':scope > :is(.active, [aria-selected="true"], [aria-pressed="true"])');
        if (!anterior || anterior === buton) return;

        const tab = buton.dataset.tab;
        const panou = tab ? document.getElementById(tab) : buton.closest('.tab-content');
        let urmator = buton;
        const grup = GRUP[tab];
        if (grup && grup !== GRUP[anterior.dataset.tab]) {
            anterior = document.querySelector('.nav-grup.active');
            urmator = document.querySelector(`.nav-grup[data-grup="${grup}"]`);
        }
        if (!panou || !anterior || !urmator) return;
        const inainte = anterior.compareDocumentPosition(urmator) & Node.DOCUMENT_POSITION_FOLLOWING;
        panou.dataset.intrare = inainte ? 'dreapta' : 'stanga';
    }

    const indicator = document.getElementById('nav-indicator');
    const miscareRedusa = matchMedia('(prefers-reduced-motion: reduce)');
    let grupIndicat = null;
    let glisare = null;
    let copie = '';

    function copiazaMeniul(meniu) {
        const grupuri = [...meniu.querySelectorAll('.nav-grup[data-grup]:not([hidden])')];
        const continut = grupuri.map(g => g.innerHTML).join('|');
        if (continut === copie) return;
        copie = continut;
        indicator.replaceChildren(...grupuri.map(g => {
            const eticheta = document.createElement('div');
            eticheta.className = 'nav-grup';
            eticheta.innerHTML = g.innerHTML;
            eticheta.querySelectorAll('[id]').forEach(el => el.removeAttribute('id'));
            return eticheta;
        }));
    }

    function pozitioneazaIndicator() {
        const meniu = indicator.parentElement;
        const activ = meniu.querySelector('.nav-grup.active:not([hidden])');
        const vizibil = !!activ?.offsetWidth;
        const schimbat = grupIndicat !== activ;
        const gliseaza = vizibil && grupIndicat && schimbat && !miscareRedusa.matches;
        const deLa = gliseaza && getComputedStyle(indicator).clipPath;
        meniu.classList.toggle('cu-indicator', vizibil);
        if (schimbat) glisare?.cancel();
        grupIndicat = vizibil ? activ : null;
        if (!vizibil) return;

        copiazaMeniul(meniu);
        const { offsetLeft: x, offsetTop: y, offsetWidth: w, offsetHeight: h } = activ;
        const panaLa = `inset(${y}px ${meniu.clientWidth - x - w}px ${meniu.clientHeight - y - h}px ${x}px round 17px)`;
        indicator.style.clipPath = panaLa;
        if (gliseaza) glisare = indicator.animate({ clipPath: [deLa, panaLa] }, { duration: 260, easing: 'cubic-bezier(.22, .8, .24, 1)' });
    }

    function actualizeaza() {
        programat = false;
        const nav = document.querySelector('nav.tabs');
        if (!nav) return;
        const butoane = subTaburi();

        butoane.forEach(b => b.classList.remove('alt-grup'));
        const permise = butoane.filter(b => getComputedStyle(b).display !== 'none');

        let activ = butoane.find(b => b.classList.contains('active'));
        if (activ && !permise.includes(activ) && permise[0]) {
            permise[0].click();
            return;
        }
        const tab = activ ? activ.getAttribute('data-tab') : 'current-activities';
        const grup = GRUP[tab] || 'activitati';
        ultimul[grup] = tab;
        const nume = document.getElementById('user-name').textContent.trim();
        const titluri = {
            acasa: nume && !nume.includes('@') ? `Bună, ${nume.split(/\s+/)[0]}!` : 'Bun venit!',
            activitati: 'Activități',
            ore: 'Orele mele',
            parcurs: isOwner ? 'Hackathon și certificate' : 'Parcursul meu',
            cotizatie: isOwner ? 'Cotizații' : 'Cotizația mea',
            admin: isOwner ? 'Administrare' : 'Participanți'
        };
        document.getElementById('page-title').textContent = titluri[grup];
        document.getElementById('add-current-activity').hidden = grup !== 'activitati' || !canCreateActivities();
        const azi = document.getElementById('today');
        azi.hidden = grup !== 'acasa';
        azi.dateTime = ziuaDeAzi();
        azi.textContent = new Date().toLocaleDateString('ro-RO', {weekday:'long', day:'numeric', month:'long'});

        document.querySelectorAll('.nav-grup[data-grup]').forEach(g => {
            const are = permise.some(b => GRUP[b.getAttribute('data-tab')] === g.dataset.grup);
            g.hidden = !are;
            const e = g.dataset.grup === grup;
            g.classList.toggle('active', e);
            g.setAttribute('aria-current', e ? 'page' : 'false');
        });

        butoane.forEach(b => {
            if (GRUP[b.getAttribute('data-tab')] !== grup) b.classList.add('alt-grup');
        });
        const inGrup = permise.filter(b => GRUP[b.getAttribute('data-tab')] === grup);
        nav.classList.toggle('tabs--singur', inGrup.length <= 1);

        const punct = document.getElementById('nav-punct-cotizatie');
        if (punct) {
            let restant = false;
            try {
                restant = !isOwner && !isFacilitator && typeof cotSituatie === 'function' && Array.isArray(cotizatiiMele)
                    && cotSituatie(cotizatiiMele).tip === 'restant';
            } catch (e) { restant = false; }
            punct.hidden = !restant;
        }
        pozitioneazaIndicator();
    }

    function programeaza() {
        if (programat) return;
        programat = true;
        requestAnimationFrame(actualizeaza);
    }

    function deschideGrup(grup, sectiuneOre = isFacilitator ? 'facilitare' : 'ore') {
        const permise = subTaburi().filter(b => {
            b.classList.remove('alt-grup');
            return getComputedStyle(b).display !== 'none' && GRUP[b.getAttribute('data-tab')] === grup;
        });
        const dejaAici = document.querySelector(`.nav-grup.active[data-grup="${grup}"]`);
        const tinta = (grup === 'activitati' || dejaAici)
            ? permise[0]
            : (permise.find(b => b.getAttribute('data-tab') === ultimul[grup]) || permise[0]);
        if (tinta) tinta.click();
        if (grup === 'ore') document.querySelector(`[data-ore-sectiune="${sectiuneOre}"]`).click();
        if (!tinta) actualizeaza();
    }

    function deschideProfil() {
        const m = document.getElementById('profil-modal');
        if (!m) return;
        const cine = document.getElementById('profil-cine');
        if (cine) {
            const nume = document.getElementById('user-name')?.textContent || '';
            const email = document.getElementById('user-email')?.textContent || '';
            cine.textContent = [nume, email].filter(Boolean).join(' · ');
        }
        m.classList.add('active');
    }
    function inchideProfil() {
        document.getElementById('profil-modal')?.classList.remove('active');
    }

    document.addEventListener('DOMContentLoaded', () => {
        document.querySelectorAll('nav.tabs .tab-btn, [data-etapa], [data-ore-sectiune]').forEach(b =>
            b.addEventListener('click', () => directieIntrare(b), true));

        document.querySelectorAll('.nav-grup[data-grup]').forEach(g =>
            g.addEventListener('click', () => deschideGrup(g.dataset.grup)));

        document.addEventListener('click', (e) => {
            if (e.target.closest('[data-profil-deschide]')) deschideProfil();
        });
        document.getElementById('close-profil-modal')?.addEventListener('click', inchideProfil);
        document.getElementById('profil-modal')?.addEventListener('click', (e) => {
            if (e.target.id === 'profil-modal') inchideProfil();
        });

        new MutationObserver(programeaza).observe(document.body, { attributes: true, attributeFilter: ['class'] });
        const nav = document.querySelector('nav.tabs');
        if (nav) new MutationObserver(programeaza).observe(nav, { subtree: true, attributes: true, attributeFilter: ['style'] });

        const dimensiuni = new ResizeObserver(pozitioneazaIndicator);
        document.querySelectorAll('.nav-grupuri, .nav-grup[data-grup]').forEach(el => dimensiuni.observe(el));
        actualizeaza();
    });

    function ordineMeniu() {
        const nav = document.getElementById('nav-grupuri');
        const lista = document.getElementById('ordine-lista');
        const stare = document.getElementById('ordine-stare');
        const cheie = 'ausf_meniu_' + getCurrentUser().id;
        const grupuri = [...nav.querySelectorAll('[data-grup]')].filter(g => !['acasa','ore'].includes(g.dataset.grup));
        const iduri = grupuri.map(g => g.dataset.grup);
        let ordine = iduri.slice();
        try {
            const salvate = JSON.parse(localStorage.getItem(cheie));
            if (Array.isArray(salvate)) ordine = [...new Set([...salvate.filter(id => iduri.includes(id)), ...iduri])];
        } catch {  }
        document.getElementById('ordine-meniu').hidden = false;
        function aplica() {
            lista.replaceChildren();
            ordine.forEach((id, i) => {
                const buton = grupuri.find(g => g.dataset.grup === id);
                nav.append(buton);
                const nume = buton.querySelector('.rez-owner')?.textContent || buton.textContent.trim();
                const rand = document.createElement('div');
                rand.textContent = nume;
                for (const pas of [-1, 1]) {
                    const muta = document.createElement('button');
                    muta.type = 'button';
                    muta.textContent = pas < 0 ? '↑' : '↓';
                    muta.setAttribute('aria-label', 'Mută ' + nume + (pas < 0 ? ' mai sus' : ' mai jos'));
                    muta.disabled = !ordine[i + pas];
                    muta.onclick = () => {
                        [ordine[i], ordine[i + pas]] = [ordine[i + pas], id];
                        aplica();
                        const controale = lista.children[i + pas].querySelectorAll('button');
                        const acelasi = controale[pas < 0 ? 0 : 1];
                        (acelasi.disabled ? controale[pas < 0 ? 1 : 0] : acelasi).focus();
                        try {
                            localStorage.setItem(cheie, JSON.stringify(ordine));
                            stare.textContent = typeof configuratieDemo === 'undefined' ? 'Ordine salvată pe acest dispozitiv.' : 'Ordine valabilă în această prezentare.';
                        } catch { stare.textContent = 'Ordinea se păstrează până la reîncărcare.'; }
                    };
                    rand.append(muta);
                }
                lista.append(rand);
            });
            pozitioneazaIndicator();
        }
        aplica();
    }

    window.initAcasa = function () {
        if (isOwner) ordineMeniu();
        if (isOwner || isFacilitator) return actualizeazaRezumat();
        document.getElementById('acasa-program').prepend(document.getElementById('program-urmator'));
        document.getElementById('acasa-ore').onclick = () => deschideGrup('ore');
        document.getElementById('adauga-ore').onclick = () => deschideGrup('ore', 'voluntariat');
        document.getElementById('vezi-program').onclick = () => {
            deschideGrup('activitati');
            reseteazaProgram();
        };
        const acasa = document.querySelector('[data-tab="acasa"]');
        acasa.style.display = '';
        if (document.querySelector('[data-tab="current-activities"].active')) {
            grupIndicat = null;
            acasa.click();
        }
        actualizeaza();
        actualizeazaRezumat();
    };

    window.actualizeazaNavigarea = actualizeaza;
})();

document.querySelector('[data-tab="total-hours"]').addEventListener('click', () => {
    if (document.getElementById('total-hours').dataset.oreArata === 'ore') renderIstoricOre();
});

document.getElementById('ore-sectiuni')?.addEventListener('click', (e) => {
    const b = e.target.closest('[data-ore-sectiune]');
    if (!b) return;
    const sectiune = b.dataset.oreSectiune;
    document.getElementById('total-hours').dataset.oreArata = sectiune;
    if (sectiune === 'ore') renderIstoricOre();
    if (sectiune === 'facilitare') renderOreFacilitate();
    b.parentElement.querySelectorAll('[data-ore-sectiune]').forEach(x => {
        const activ = x === b;
        x.classList.toggle('activ', activ);
        x.setAttribute('aria-selected', activ ? 'true' : 'false');
    });
});
