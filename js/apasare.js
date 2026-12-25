(function () {
    const APASABILE = 'button, a[href], summary, [role="button"], label:has(input[type="checkbox"], input[type="radio"])';
    const INACTIVE = ':disabled, [aria-disabled="true"], [aria-busy="true"]';
    const COBORARE = 110;
    const REVENIRE = 320;
    const TOLERANTA = 10;
    const miscareRedusa = matchMedia('(prefers-reduced-motion: reduce)');
    let apasare = null;

    function suprafata(el) {
        if (el.matches('summary')) return el.closest('details:not([open])') || el;
        if (el.matches('.fac-act-head')) return el.closest('.fac-act:not(.deschis)') || el;
        return el;
    }

    function perechi(el) {
        const meniu = el.closest('#nav-grupuri');
        if (!meniu) return [el];
        const grupuri = [...meniu.querySelectorAll('.nav-grup[data-grup]:not([hidden])')];
        const copie = document.getElementById('nav-indicator').children[grupuri.indexOf(el)];
        return copie ? [el, copie] : [el];
    }

    function stareApasata(el) {
        const inText = getComputedStyle(el).display === 'inline';
        if (inText || miscareRedusa.matches) return { opacity: .6 };
        const { width, height } = el.getBoundingClientRect();
        return { scale: Math.min(.988, Math.max(.93, 1 - 7 / Math.max(width, height))) };
    }

    function coboara(el) {
        const stare = stareApasata(el);
        const miscari = perechi(el).map(piesa => ({
            piesa,
            miscare: piesa.animate(stare, { duration: COBORARE, easing: 'cubic-bezier(.2, .8, .3, 1)', fill: 'forwards' })
        }));
        return { stare, miscari };
    }

    function revino(piesa, stare) {
        const arc = 'scale' in stare;
        piesa.animate({ ...stare, offset: 0 }, {
            duration: arc ? REVENIRE : 140,
            easing: arc ? 'cubic-bezier(.3, 1.6, .5, 1)' : 'ease-out'
        });
    }

    function ridica(a) {
        if (a.ridicat) return;
        a.ridicat = true;
        if (apasare === a) apasare = null;
        const ramas = a.renuntat ? 0 : Math.max(0, COBORARE - (performance.now() - a.inceput));
        setTimeout(() => {
            a.miscari.forEach(({ piesa, miscare }) => {
                const stil = getComputedStyle(piesa);
                const acum = Object.fromEntries(Object.keys(a.stare).map(k => [k, stil[k]]));
                miscare.cancel();
                if (piesa.isConnected) revino(piesa, acum);
            });
            a.revenit = true;
            if (!a.el.isConnected) inlocuieste(a);
        }, ramas);
    }

    function inlocuieste(a) {
        const nou = document.elementFromPoint(a.x, a.y)?.closest(APASABILE);
        if (!nou || nou.textContent.trim() !== a.text) return;
        perechi(suprafata(nou)).forEach(piesa => revino(piesa, a.stare));
    }

    let ultima = null;

    addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.pointerType === 'mouse') return;
        if (apasare) ridica(apasare);
        const buton = e.target.closest(APASABILE);
        if (!buton || buton.matches(INACTIVE)) return;
        const el = suprafata(buton);
        apasare = ultima = {
            el, x: e.clientX, y: e.clientY, text: buton.textContent.trim(),
            inceput: performance.now(), ...coboara(el)
        };
    }, { capture: true, passive: true });

    addEventListener('pointermove', e => {
        if (!apasare || Math.hypot(e.clientX - apasare.x, e.clientY - apasare.y) < TOLERANTA) return;
        apasare.renuntat = true;
        ridica(apasare);
    }, { capture: true, passive: true });

    addEventListener('pointerup', () => apasare && ridica(apasare), { capture: true, passive: true });

    ['pointercancel', 'blur', 'pagehide'].forEach(tip => addEventListener(tip, () => {
        if (!apasare) return;
        apasare.renuntat = true;
        ridica(apasare);
    }, { passive: true }));

    addEventListener('click', () => {
        if (ultima?.revenit && !ultima.el.isConnected) inlocuieste(ultima);
        ultima = null;
    });
})();
