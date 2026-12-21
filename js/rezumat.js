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
        const minimizat = localStorage.getItem(CHEIE) !== '0';
        rez.hidden = tabActiv() !== (rez.closest('#acasa') ? 'acasa' : PRIMA_PAGINA);
        rez.classList.toggle('rezumat--minimizat', minimizat);
        const btn = document.getElementById('rezumat-toggle');
        const act = document.getElementById('rezumat-actiune');
        if (btn) btn.setAttribute('aria-expanded', minimizat ? 'false' : 'true');
        if (act) act.textContent = minimizat ? 'Detalii ▾' : 'Restrânge ▴';
    }

    document.addEventListener('DOMContentLoaded', () => {
        const btn = document.getElementById('rezumat-toggle');
        if (btn) {
            btn.addEventListener('click', () => {
                const minimizat = localStorage.getItem(CHEIE) !== '0';
                try { localStorage.setItem(CHEIE, minimizat ? '0' : '1'); } catch (e) {  }
                actualizeaza();
            });
        }
        document.querySelectorAll('.tab-btn').forEach(b => b.addEventListener('click', () => setTimeout(actualizeaza, 0)));
        actualizeaza();
    });

    window.actualizeazaRezumat = actualizeaza;
})();
