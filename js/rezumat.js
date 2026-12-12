// =====================================================================
//  Rezumatul de sus (parcursul elevului / situația asociației)
//  • apare doar pe prima pagină (tab-ul Activități);
//  • se poate minimiza; alegerea se ține minte pe telefon (localStorage).
// =====================================================================

(function () {
    const PRIMA_PAGINA = 'current-activities';
    const CHEIE = 'ausf-rezumat-minimizat';

    function tabActiv() {
        const b = document.querySelector('.tab-btn.active');
        return b ? b.getAttribute('data-tab') : PRIMA_PAGINA;
    }

    function actualizeaza() {
        const rez = document.getElementById('rezumat');
        if (!rez) return;
        const minimizat = localStorage.getItem(CHEIE) === '1';
        rez.hidden = tabActiv() !== PRIMA_PAGINA;
        rez.classList.toggle('rezumat--minimizat', minimizat);
        const btn = document.getElementById('rezumat-toggle');
        const act = document.getElementById('rezumat-actiune');
        if (btn) btn.setAttribute('aria-expanded', minimizat ? 'false' : 'true');
        if (act) act.textContent = minimizat ? 'Arată ▾' : 'Minimizează ▴';
    }

    document.addEventListener('DOMContentLoaded', () => {
        const btn = document.getElementById('rezumat-toggle');
        if (btn) {
            btn.addEventListener('click', () => {
                const minimizat = localStorage.getItem(CHEIE) === '1';
                try { localStorage.setItem(CHEIE, minimizat ? '0' : '1'); } catch (e) { /* mod privat */ }
                actualizeaza();
            });
        }
        // Orice schimbare de tab (click sau goToTab) trece prin butoanele .tab-btn.
        document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => setTimeout(actualizeaza, 0)));
        actualizeaza();
    });

    window.actualizeazaRezumat = actualizeaza;
})();
