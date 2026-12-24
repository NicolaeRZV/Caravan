// Formularul „Adaugă / Modifică activitatea”: data în format românesc (zz.ll.aaaa),
// ora de început și de final, numărul de ore calculat singur și sarcina din checklist.
(function () {
    const $ = id => document.getElementById(id);
    const LUNI = ['ianuarie', 'februarie', 'martie', 'aprilie', 'mai', 'iunie', 'iulie', 'august', 'septembrie', 'octombrie', 'noiembrie', 'decembrie'];
    const ZILE = ['duminică', 'luni', 'marți', 'miercuri', 'joi', 'vineri', 'sâmbătă'];

    // ---------- data ----------
    function isoDinRo(text) {
        const m = String(text || '').trim().match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](\d{4})$/);
        if (!m) return '';
        const zi = Number(m[1]), luna = Number(m[2]), an = Number(m[3]);
        const d = new Date(an, luna - 1, zi);
        if (d.getFullYear() !== an || d.getMonth() !== luna - 1 || d.getDate() !== zi) return '';
        return `${an}-${String(luna).padStart(2, '0')}-${String(zi).padStart(2, '0')}`;
    }
    function roDinIso(iso) {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        return m ? `${m[3]}.${m[2]}.${m[1]}` : '';
    }
    function textLung(iso) {
        const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/);
        if (!m) return '';
        const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
        return `${ZILE[d.getDay()]}, ${d.getDate()} ${LUNI[d.getMonth()]} ${d.getFullYear()}`;
    }
    function arataData() {
        const iso = $('activity-date').value;
        $('activity-date-ro').value = roDinIso(iso);
        $('activity-date-text').textContent = textLung(iso);
    }
    function laScriereaDatei() {
        const el = $('activity-date-ro');
        // pune singur punctele: 15122026 → 15.12.2026
        let cifre = el.value.replace(/[^\d]/g, '').slice(0, 8);
        if (!isoDinRo(el.value) && !/^\d{1,2}[.\/-]\d{1,2}[.\/-]/.test(el.value)) {
            el.value = cifre.length > 4 ? `${cifre.slice(0, 2)}.${cifre.slice(2, 4)}.${cifre.slice(4)}`
                : cifre.length > 2 ? `${cifre.slice(0, 2)}.${cifre.slice(2)}` : cifre;
        }
        const iso = isoDinRo(el.value);
        $('activity-date').value = iso;
        $('activity-date-text').textContent = iso ? textLung(iso) : '';
    }

    // ---------- intervalul orar ----------
    function normalizeazaOra(text) {
        const t = String(text || '').trim();
        if (!t) return '';
        const m = t.match(/^(\d{1,2})(?:[:.,h ]?(\d{2}))?$/);
        if (!m) return null;
        const h = Number(m[1]), min = Number(m[2] || 0);
        if (h > 23 || min > 59) return null;
        return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
    }
    function minute(ora) { const [h, m] = ora.split(':').map(Number); return h * 60 + m; }
    function durata(s, f) {
        if (!s || !f || s === f) return '';
        const diferenta = (minute(f) - minute(s) + 1440) % 1440;
        return String(Math.max(0.5, Math.round(diferenta / 30) / 2));
    }
    function actualizeazaIntervalul() {
        const s = normalizeazaOra($('activity-ora-start').value);
        const f = normalizeazaOra($('activity-ora-final').value);
        $('activity-time-interval').value = s && f ? `${s} - ${f}` : (s || '');
        const oreEl = $('activity-hours');
        if (oreEl.dataset.auto !== '1' && oreEl.value) return;
        oreEl.value = durata(s, f);
        oreEl.dataset.auto = '1';
    }
    function laIesireaDinOra(e) {
        const v = normalizeazaOra(e.target.value);
        if (v) e.target.value = v;
        actualizeazaIntervalul();
    }
    function pregatesteIntervalul() {
        const iv = String($('activity-time-interval').value || '');
        const ore = [...iv.matchAll(/(\d{1,2})(?:\s*[:.h]\s*(\d{2}))?/g)].map(m => normalizeazaOra(m[1] + ':' + (m[2] || '00')));
        $('activity-ora-start').value = ore[0] || '';
        $('activity-ora-final').value = ore.length > 1 ? ore[ore.length - 1] : '';
        const camp = $('activity-hours');
        const calcul = durata($('activity-ora-start').value, $('activity-ora-final').value);
        camp.dataset.auto = !camp.value || camp.value === calcul ? '1' : '0';
    }

    // ---------- checklistul (aceeași listă pentru toate rangurile) ----------
    function umpleChecklistul(ales) {
        const sel = $('activity-checklist-select');
        const sarcini = (typeof checklistActivities !== 'undefined' && checklistActivities) || [];
        const nume = sarcini.map(x => x.name).filter(Boolean);
        if (ales && !nume.includes(ales)) nume.push(ales); // o sarcină veche, între timp redenumită
        sel.innerHTML = '<option value="">Nu e legată de checklist</option>' +
            nume.map(n => `<option value="${escapeHtml(n)}">${escapeHtml(n)}</option>`).join('');
        sel.value = ales || '';
        $('activity-checklist-value').value = sel.value;
    }

    // ---------- pornire / verificare ----------
    function pregatesteFormularulActivitatii(activitate) {
        arataData();
        pregatesteIntervalul();
        umpleChecklistul(activitate ? activitate.specialChecklistName : '');
        $('activity-form-eroare').textContent = '';
    }

    function valideazaFormularulActivitatii() {
        const greseli = [];
        if (!String($('activity-name').value || '').trim()) greseli.push('scrie numele activității');
        if (!$('activity-date').value) greseli.push('scrie data corect (ex.: 15.12.2026)');
        const s = $('activity-ora-start').value.trim(), f = $('activity-ora-final').value.trim();
        if ((s && normalizeazaOra(s) === null) || (f && normalizeazaOra(f) === null)) greseli.push('scrie orele ca 10:00');
        if (!s && f) greseli.push('completează ora de început');
        if (s && f && normalizeazaOra(s) && normalizeazaOra(s) === normalizeazaOra(f)) greseli.push('alege ore diferite pentru început și final');
        const ore = parseFloat($('activity-hours').value);
        if (!(ore > 0) || ore > 24) greseli.push('scrie numărul de ore (ex.: 2)');
        return greseli.length ? 'Mai trebuie: ' + greseli.join(', ') + '.' : '';
    }

    function arataEroareaActivitatii(text) {
        const el = $('activity-form-eroare');
        if (!el) { alert(text); return; }
        el.textContent = text || '';
        if (text) el.scrollIntoView({ block: 'nearest', behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
    }

    document.addEventListener('DOMContentLoaded', () => {
        if (!$('activity-date-ro')) return;
        $('activity-form').addEventListener('input', () => arataEroareaActivitatii(''));
        $('activity-date-ro').addEventListener('input', laScriereaDatei);
        $('activity-date').addEventListener('change', arataData);
        $('activity-date-cal').addEventListener('click', () => {
            const n = $('activity-date');
            try { n.showPicker(); } catch (e) { n.focus(); n.click(); }
        });
        ['activity-ora-start', 'activity-ora-final'].forEach(id => {
            $(id).addEventListener('blur', laIesireaDinOra);
            $(id).addEventListener('input', actualizeazaIntervalul);
        });
        $('activity-hours').addEventListener('input', () => { $('activity-hours').dataset.auto = '0'; });
        $('activity-checklist-select').addEventListener('change', e => { $('activity-checklist-value').value = e.target.value; });
    });

    window.pregatesteFormularulActivitatii = pregatesteFormularulActivitatii;
    window.valideazaFormularulActivitatii = valideazaFormularulActivitatii;
    window.arataEroareaActivitatii = arataEroareaActivitatii;
})();
