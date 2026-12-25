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

    const subTaburi = () => [...document.querySelector('nav.tabs').querySelectorAll('.tab-btn')];

    const DURATA = 340;
    const CURBA = 'cubic-bezier(.32, .16, .08, 1)';
    const PARTI = '#checklist-list, .etapa, .ore-parte';
    const SECTIUNE_ACTIVA = '[data-etapa][aria-pressed="true"], [data-ore-sectiune][aria-selected="true"]';
    const ecranIngust = matchMedia('(max-width: 720px)');
    const pagina = document.querySelector('.app-main');
    let interactiune = false;
    let plecare = null;
    let miscari = [];
    let urme = [];

    const seVede = el => el.getClientRects().length > 0;
    const esteUrma = el => urme.some(u => u.el === el);
    const pieseVizibile = () => [...pagina.children].filter(el => el.id !== 'nav-grupuri' && !esteUrma(el) && seVede(el));
    const partiVizibile = panou => [...panou.querySelectorAll(PARTI)].filter(el => !esteUrma(el) && seVede(el));
    const directie = (vechi, nou) => vechi.compareDocumentPosition(nou) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1;

    function stareNavigare() {
        const panou = pagina.querySelector('.tab-content.active');
        return {
            panou,
            tab: document.querySelector('nav.tabs .tab-btn.active'),
            grup: document.querySelector('.nav-grup.active'),
            sectiune: panou.querySelector(SECTIUNE_ACTIVA)
        };
    }

    function masoara(el) {
        const cadru = el.getBoundingClientRect();
        const stil = getComputedStyle(el);
        const decalaj = stil.transform === 'none' ? 0 : new DOMMatrix(stil.transform).m41;
        const peEcran = cadru.bottom > 0 && cadru.top < innerHeight;
        const copie = peEcran && el.parentElement === pagina && !el.matches('.tab-content') ? el.cloneNode(true) : null;
        return { el, cadru, decalaj, opacitate: stil.opacity, peEcran, copie };
    }

    function pregatesteTranzitia() {
        if (plecare || !interactiune || miscareRedusa.matches) return;
        const stare = stareNavigare();
        const susMeniu = document.getElementById('nav-grupuri').getBoundingClientRect().top;
        plecare = { ...stare, susMeniu, piese: pieseVizibile().map(masoara), parti: partiVizibile(stare.panou).map(masoara) };
        requestAnimationFrame(pornesteTranzitia);
    }

    function curataTranzitia() {
        miscari.forEach(m => m.cancel());
        urme.forEach(u => u.sterge());
        miscari = [];
        urme = [];
    }

    function lasaUrma({ el, cadru, decalaj, copie }) {
        const tinta = copie || el;
        const afisare = el.style.display;
        const stiluri = {
            display: getComputedStyle(el).display === 'none' ? 'block' : getComputedStyle(el).display,
            position: 'fixed',
            top: cadru.top + 'px',
            left: cadru.left - decalaj + 'px',
            width: cadru.width + 'px',
            margin: '0',
            'box-sizing': 'border-box',
            'pointer-events': 'none',
            'clip-path': `inset(${Math.max(-20, -cadru.top)}px -40px ${Math.max(-20, cadru.bottom - innerHeight)}px)`
        };
        if (copie) {
            copie.inert = true;
            copie.querySelectorAll('[data-tab]').forEach(b => b.removeAttribute('data-tab'));
            pagina.append(copie);
        }
        for (const [nume, valoare] of Object.entries(stiluri)) tinta.style.setProperty(nume, valoare, 'important');
        urme.push({
            el: tinta,
            sterge() {
                if (copie) return copie.remove();
                Object.keys(stiluri).forEach(nume => el.style.removeProperty(nume));
                el.style.display = afisare;
            }
        });
        return tinta;
    }

    function misca(vechi, noi, sens, principala) {
        const intreg = principala && ecranIngust.matches;
        const distanta = sens * (intreg ? innerWidth : principala ? 96 : 48);
        const decalaj = vechi[0]?.decalaj || 0;
        const muta = (el, deLa, panaLa) => miscari.push(el.animate(
            { transform: [`translateX(${deLa}px)`, `translateX(${panaLa}px)`] }, { duration: DURATA, easing: CURBA }));

        vechi.filter(v => v.peEcran).forEach(v => {
            const urma = lasaUrma(v);
            muta(urma, v.decalaj, -distanta);
            if (!intreg) miscari.push(urma.animate({ opacity: [v.opacitate, 0] }, { duration: DURATA * .3, easing: 'ease-out', fill: 'forwards' }));
        });
        noi.forEach(el => {
            el.getAnimations({ subtree: true }).forEach(a => {
                if ((a.animationName || a.transitionProperty) && a.effect.getComputedTiming().endTime !== Infinity) a.finish();
            });
            muta(el, decalaj + distanta, 0);
            if (!intreg) miscari.push(el.animate({ opacity: [0, 1] }, { duration: DURATA * .55, delay: DURATA * .2, easing: 'ease-out', fill: 'backwards' }));
        });
        const ceas = pagina.animate([], { duration: DURATA });
        ceas.onfinish = curataTranzitia;
        miscari.push(ceas);
    }

    function pornesteTranzitia() {
        const inainte = plecare;
        const acum = stareNavigare();
        plecare = null;
        if (acum.panou !== inainte.panou) {
            curataTranzitia();
            if (acum.grup === inainte.grup) {
                misca(inainte.piese.filter(p => p.el === inainte.panou), [acum.panou], directie(inainte.tab, acum.tab), false);
                return;
            }
            const neclintite = pieseVizibile().filter(el => {
                const vechi = inainte.piese.find(p => p.el === el);
                return vechi && !el.matches('.page-heading, .tabs') && !vechi.decalaj
                    && Math.abs(vechi.cadru.top - el.getBoundingClientRect().top) < 1;
            });
            const pleaca = inainte.piese.filter(p => !neclintite.includes(p.el));
            const vin = pieseVizibile().filter(el => !neclintite.includes(el));
            misca(pleaca, vin, directie(inainte.grup, acum.grup), true);
            const meniu = document.getElementById('nav-grupuri');
            const urcare = inainte.susMeniu - meniu.getBoundingClientRect().top;
            if (Math.abs(urcare) > 1) miscari.push(meniu.animate(
                { transform: [`translateY(${urcare}px)`, 'none'] }, { duration: DURATA, easing: CURBA }));
        } else if (acum.sectiune !== inainte.sectiune) {
            curataTranzitia();
            misca(inainte.parti, partiVizibile(acum.panou), directie(inainte.sectiune, acum.sectiune), false);
        }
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
        if (gliseaza) glisare = indicator.animate({ clipPath: [deLa, panaLa] }, { duration: DURATA, easing: CURBA });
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
        pregatesteTranzitia();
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
            b.addEventListener('click', pregatesteTranzitia, true));
        ['pointerdown', 'keydown'].forEach(tip =>
            window.addEventListener(tip, () => { interactiune = true; }, { capture: true, once: true }));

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
