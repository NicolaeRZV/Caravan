(function () {
    const ecranIngust = matchMedia('(max-width: 720px)');
    const radacina = document.documentElement;
    const CAMPURI = 'input:not([type=checkbox], [type=radio], [type=hidden]), textarea, select';
    const deschise = [];
    let tragere = null;

    const esteDeschisa = f => f.open === true || f.classList.contains('active');
    const ceaDeSus = () => deschise.at(-1)?.fereastra;
    const campActiv = () => document.activeElement?.matches(CAMPURI) ? document.activeElement : null;

    function blocheazaPagina() {
        const blocata = deschise.some(d => !d.fereastra.matches('dialog'));
        document.querySelectorAll('.app-header, .app-main').forEach(el => { el.inert = blocata; });
    }

    function urmareste(fereastra) {
        const i = deschise.findIndex(d => d.fereastra === fereastra);
        const deschisa = esteDeschisa(fereastra);
        if (deschisa === i >= 0) return;
        const dialog = fereastra.matches('dialog');
        if (deschisa) {
            deschise.push({ fereastra, inapoi: dialog ? null : document.activeElement });
            delete fereastra.dataset.modificat;
            fereastra.querySelector('.modal-corp').scrollTop = 0;
            blocheazaPagina();
            if (!fereastra.contains(document.activeElement)) fereastra.querySelector('.modal-content').focus({ preventScroll: true });
        } else {
            const { inapoi } = deschise.splice(i, 1)[0];
            blocheazaPagina();
            if (inapoi?.isConnected) inapoi.focus({ preventScroll: true });
        }
        asazaPesteTastatura();
    }

    function cereInchiderea(fereastra, asteptare = 0) {
        const buton = fereastra.querySelector('.close');
        if (!buton.getClientRects().length) return;
        campActiv()?.blur();
        if (!('modificat' in fereastra.dataset)) return buton.click();
        setTimeout(() => {
            if (esteDeschisa(fereastra) && confirm('Închizi fără să salvezi? Ce ai scris se pierde.')) buton.click();
        }, asteptare);
    }

    function asazaPesteTastatura() {
        const ecran = window.visualViewport;
        const fereastra = ceaDeSus();
        if (!ecran || ecran.scale > 1.01) return;
        const inaltime = fereastra ? fereastra.offsetHeight : radacina.clientHeight;
        const acoperit = Math.round(inaltime - ecran.offsetTop - ecran.height);
        const tastatura = acoperit > 80;
        radacina.classList.toggle('cu-tastatura', tastatura);
        if (!fereastra) return;
        fereastra.style.setProperty('--tastatura', (tastatura ? acoperit : 0) + 'px');
        fereastra.style.setProperty('--sus', (tastatura ? Math.round(ecran.offsetTop) : 0) + 'px');
    }

    function arataCampul() {
        const camp = campActiv();
        const ecran = window.visualViewport;
        if (!camp || !ecran) return;
        const corp = camp.closest('.modal-corp');
        if (!corp && !radacina.classList.contains('cu-tastatura')) return;
        const zona = corp ? corp.getBoundingClientRect() : {
            top: ecran.offsetTop + document.querySelector('.app-header').offsetHeight,
            bottom: ecran.offsetTop + ecran.height
        };
        const grup = (camp.closest('.form-group') || camp).getBoundingClientRect();
        const rand = grup.height > zona.bottom - zona.top - 24 ? camp.getBoundingClientRect() : grup;
        const cuLista = camp.getAttribute('aria-expanded') === 'true';
        let muta = 0;
        if (rand.top < zona.top + 12 || (cuLista && ecranIngust.matches)) muta = rand.top - zona.top - 12;
        else if (rand.bottom > zona.bottom - 12) muta = rand.bottom - zona.bottom + 12;
        if (muta) (corp || window).scrollBy({ top: muta, behavior: 'instant' });
        camp.dispatchEvent(new Event('pozitioneaza'));
    }

    function poateTrage(tinta, foaie, sensJos) {
        if (tinta.closest('.modal-cap')) return true;
        if (!sensJos) return false;
        for (let el = tinta; el && el !== foaie; el = el.parentElement) {
            if (el.scrollTop > 0) return false;
        }
        return true;
    }

    function incepeTragerea(e) {
        tragere = null;
        const fereastra = e.currentTarget;
        const foaie = e.target.closest('.modal-content');
        if (!ecranIngust.matches || e.touches.length !== 1 || !foaie) return;
        if (e.target.matches('textarea') || e.target === campActiv()) return;
        if (!fereastra.querySelector('.close').getClientRects().length) return;
        const { clientX: x, clientY: y } = e.touches[0];
        tragere = { fereastra, foaie, tinta: e.target, x, y, pornita: false, distanta: 0, viteza: 0, ultimulY: y, ultimulTimp: e.timeStamp };
    }

    function continuaTragerea(e) {
        if (e.target === e.currentTarget && e.cancelable) e.preventDefault();
        if (!tragere) return;
        const t = tragere;
        const { clientX: x, clientY: y } = e.touches[0];
        if (!t.pornita) {
            const dx = x - t.x, dy = y - t.y;
            if (!dx && !dy) return;
            if (Math.abs(dx) > Math.abs(dy) || !poateTrage(t.tinta, t.foaie, dy > 0)) { tragere = null; return; }
            t.pornita = true;
            t.inaltime = t.foaie.offsetHeight;
            t.prag = Math.min(t.inaltime * .3, 160);
            t.fereastra.classList.add('se-trage');
        }
        if (e.cancelable) e.preventDefault();
        const durata = e.timeStamp - t.ultimulTimp;
        if (durata > 0) t.viteza = (y - t.ultimulY) / durata;
        t.ultimulY = y;
        t.ultimulTimp = e.timeStamp;
        t.distanta = Math.max(0, y - t.y);
        t.foaie.style.transform = `translateY(${t.distanta}px)`;
        t.fereastra.style.setProperty('--voal', Math.max(0, 1 - t.distanta / t.inaltime));
        t.fereastra.classList.toggle('gata-de-inchis', t.distanta > t.prag);
    }

    function terminaTragerea(e) {
        const t = tragere;
        tragere = null;
        if (!t?.pornita) return;
        const aruncata = t.viteza > .5 && t.distanta > 24 && e.timeStamp - t.ultimulTimp < 80;
        t.fereastra.classList.remove('se-trage', 'gata-de-inchis');
        t.foaie.style.removeProperty('transform');
        t.fereastra.style.removeProperty('--voal');
        if (e.type === 'touchend' && (t.distanta > t.prag || aruncata)) cereInchiderea(t.fereastra, 320);
    }

    window.pregatesteFerestrele = function () {
        document.querySelectorAll('.modal:not([data-pregatita])').forEach(fereastra => {
            fereastra.dataset.pregatita = '';
            const titlu = fereastra.querySelector('.modal-cap h2');
            titlu.id ||= fereastra.id + '-titlu';
            fereastra.setAttribute('aria-labelledby', titlu.id);
            if (!fereastra.matches('dialog')) {
                fereastra.setAttribute('role', 'dialog');
                fereastra.setAttribute('aria-modal', 'true');
            }
            fereastra.querySelector('.modal-content').tabIndex = -1;

            let apasatPeFundal = false;
            fereastra.addEventListener('pointerdown', e => { apasatPeFundal = e.target === fereastra; });
            fereastra.addEventListener('click', e => {
                if (e.target === fereastra && apasatPeFundal) cereInchiderea(fereastra);
            });
            fereastra.addEventListener('touchstart', incepeTragerea, { passive: true });
            fereastra.addEventListener('touchmove', continuaTragerea, { passive: false });
            fereastra.addEventListener('touchend', terminaTragerea);
            fereastra.addEventListener('touchcancel', terminaTragerea);
            fereastra.addEventListener('input', e => {
                if (e.target.form && e.target.form.id !== 'anunt-form') fereastra.dataset.modificat = '';
            });
            fereastra.addEventListener('reset', () => { delete fereastra.dataset.modificat; });
            new MutationObserver(() => urmareste(fereastra)).observe(fereastra, { attributes: true, attributeFilter: ['class', 'open'] });
            urmareste(fereastra);
        });
    };

    document.addEventListener('keydown', e => {
        if (e.key !== 'Escape' || e.defaultPrevented || !deschise.length) return;
        e.preventDefault();
        cereInchiderea(ceaDeSus());
    });
    document.addEventListener('focusin', () => requestAnimationFrame(arataCampul));
    window.visualViewport?.addEventListener('resize', () => { asazaPesteTastatura(); arataCampul(); });
    window.visualViewport?.addEventListener('scroll', asazaPesteTastatura);

    const primulCamp = document.getElementById('activity-name');
    const alegeFocalizarea = () => { primulCamp.autofocus = !ecranIngust.matches; };
    ecranIngust.addEventListener('change', alegeFocalizarea);
    alegeFocalizarea();
    pregatesteFerestrele();
})();
