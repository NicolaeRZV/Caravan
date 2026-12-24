const CONTURI_FUNCTIE = 'conturi';
let conturiDeCreat = [];

function conturiCitesteLista(text) {
    const randuri = [];
    String(text || '').split(/\r?\n/).forEach((linie, i) => {
        if (!linie.trim()) return;
        const campuri = linie.split(/\t|;|,(?=\s*\S)/).map(c => c.trim()).filter(Boolean);
        const email = (campuri.find(c => /@/.test(c)) || '').toLowerCase();
        const telefonBrut = campuri.find(c => c !== email && /^[+\d][\d\s.\-()/]{7,}$/.test(c)) || '';
        const nume = campuri.find(c => c.toLowerCase() !== email && c !== telefonBrut) || '';
        if (!email && i === 0) return;
        const telefon = normalizeazaTelefonCont(telefonBrut);
        const probleme = [];
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) probleme.push('email lipsă sau greșit');
        if (!nume) probleme.push('lipsește numele');
        randuri.push({ nume, email, telefon, probleme });
    });
    const vazute = new Map();
    randuri.forEach(r => {
        if (!r.email) return;
        if (vazute.has(r.email)) r.probleme.push('apare de două ori');
        else vazute.set(r.email, true);
    });
    return randuri;
}

function normalizeazaTelefonCont(raw) {
    let p = String(raw || '').replace(/[\s.\-()/]/g, '');
    if (p.startsWith('00')) p = '+' + p.slice(2);
    if (p.startsWith('+40')) p = '0' + p.slice(3);
    if (/^7\d{8}$/.test(p)) p = '0' + p;
    return p;
}

function conturiMesaj(text, eroare = false) {
    const el = document.getElementById('conturi-mesaj');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('form-message--error', !!eroare);
}

function conturiPrevizualizeaza() {
    const host = document.getElementById('conturi-previzualizare');
    const btn = document.getElementById('conturi-creeaza');
    if (!host || !btn) return;
    conturiDeCreat = conturiCitesteLista(document.getElementById('conturi-lista').value);
    const bune = conturiDeCreat.filter(r => !r.probleme.length);
    const rele = conturiDeCreat.filter(r => r.probleme.length);
    const parola = document.getElementById('conturi-parola').value;

    host.innerHTML = conturiDeCreat.length ? `
        <div class="conturi-sumar">${bune.length} ${bune.length === 1 ? 'cont gata' : 'conturi gata'} de creat${rele.length ? ` · <strong class="conturi-rau">${rele.length} cu probleme (sărite)</strong>` : ''}</div>
        <div class="conturi-tabel">${conturiDeCreat.map(r => `
            <div class="conturi-rand${r.probleme.length ? ' conturi-rand--rau' : ''}">
                <span class="conturi-nume">${escapeHtml(r.nume || '—')}</span>
                <span class="conturi-email">${escapeHtml(r.email || '—')}</span>
                <span class="conturi-tel">${escapeHtml(r.telefon || '')}</span>
                ${r.probleme.length ? `<span class="conturi-problema">${escapeHtml(r.probleme.join(', '))}</span>` : ''}
            </div>`).join('')}
        </div>` : '';

    btn.disabled = !bune.length || parola.length < 8;
    btn.textContent = bune.length ? `Creează ${bune.length} ${bune.length === 1 ? 'cont' : 'conturi'}` : 'Creează conturile';
}

async function conturiCheamaFunctia(corp) {
    const res = await supaFetch(`${SUPABASE_URL}/functions/v1/${CONTURI_FUNCTIE}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(corp)
    });
    let data = {};
    try { data = await res.json(); } catch (e) { data = {}; }
    if (!res.ok) throw new Error(data.eroare || 'Nu a mers. Încearcă din nou.');
    return data;
}

const CONTURI_STARE = {
    creat: { text: 'creat', cls: 'ok' },
    exista: { text: 'avea deja cont', cls: 'pending' },
    'fara-profil': { text: 'creat, dar fără profil', cls: 'pending' },
    eroare: { text: 'nu a mers', cls: 'bad' }
};

function conturiMesajPentruElevi(parola) {
    const adresa = location.origin + location.pathname.replace(/[^/]*$/, '');
    return `Contul tău AUSF e gata. Intră pe ${adresa} cu emailul tău și parola ${parola}. La prima intrare îți alegi o parolă a ta.`;
}

async function conturiCreeaza(e) {
    e.preventDefault();
    conturiPrevizualizeaza();
    const parola = document.getElementById('conturi-parola').value;
    const bune = conturiDeCreat.filter(r => !r.probleme.length);
    if (parola.length < 8) return conturiMesaj('Parola trebuie să aibă cel puțin 8 caractere.', true);
    if (!bune.length) return conturiMesaj('Nu e niciun cont de creat.', true);
    if (!confirm(`Creezi ${bune.length} ${bune.length === 1 ? 'cont' : 'conturi'} cu parola „${parola}”?`)) return;

    conturiMesaj('');
    showLoading(`Creăm ${bune.length} ${bune.length === 1 ? 'cont' : 'conturi'}...`);
    try {
        const data = await conturiCheamaFunctia({
            actiune: 'creeaza',
            parola,
            conturi: bune.map(r => ({ nume: r.nume, email: r.email, telefon: r.telefon }))
        });
        const rezultate = data.rezultate || [];
        const create = rezultate.filter(r => r.stare === 'creat' || r.stare === 'fara-profil').length;
        const box = document.getElementById('conturi-rezultat-box');
        const host = document.getElementById('conturi-rezultat');
        box.hidden = false;
        host.innerHTML = `
            <p class="conturi-sumar">${create} ${create === 1 ? 'cont creat' : 'conturi create'} din ${rezultate.length}.</p>
            <div class="conturi-tabel">${rezultate.map(r => {
                const s = CONTURI_STARE[r.stare] || CONTURI_STARE.eroare;
                return `<div class="conturi-rand">
                    <span class="conturi-nume">${escapeHtml(r.nume || '')}</span>
                    <span class="conturi-email">${escapeHtml(r.email || '')}</span>
                    <span class="cot-badge cot-badge--${s.cls}">${escapeHtml(s.text)}${r.motiv ? ` · ${escapeHtml(r.motiv)}` : ''}</span>
                </div>`;
            }).join('')}</div>
            ${create ? `<div class="conturi-mesaj-elevi">
                <p>Mesaj pentru elevi:</p>
                <textarea readonly rows="3" id="conturi-text-elevi">${escapeHtml(conturiMesajPentruElevi(parola))}</textarea>
                <button type="button" class="cot-btn" id="conturi-copiaza">Copiază mesajul</button>
            </div>` : ''}`;
        document.getElementById('conturi-copiaza')?.addEventListener('click', async (ev) => {
            const text = document.getElementById('conturi-text-elevi').value;
            try { await navigator.clipboard.writeText(text); ev.target.textContent = 'Copiat'; }
            catch (err) { document.getElementById('conturi-text-elevi').select(); }
        });
        if (create) {
            document.getElementById('conturi-lista').value = '';
            conturiPrevizualizeaza();
            if (typeof loadAllVolunteersForOwner === 'function') {
                try { await loadAllVolunteersForOwner(); } catch (err) { }
                if (typeof renderVolunteerStats === 'function') renderVolunteerStats();
            }
        }
        box.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
    } catch (err) {
        console.error('Crearea conturilor a eșuat', err);
        conturiMesaj(err.message, true);
    } finally {
        hideLoading();
    }
}

async function reseteazaParolaElev(email, nume) {
    if (!isOwner || !email) return;
    const parola = prompt(`Parola nouă de început pentru ${nume || email} (cel puțin 8 caractere). La următoarea intrare va fi obligat(ă) s-o schimbe.`);
    if (parola === null) return;
    if (parola.length < 8) { alert('Parola trebuie să aibă cel puțin 8 caractere.'); return; }
    showLoading('Resetăm parola...');
    try {
        await conturiCheamaFunctia({ actiune: 'reseteaza', email, parola });
        alert(`Gata. ${nume || email} intră acum cu parola „${parola}” și își alege una nouă.`);
    } catch (err) {
        alert(err.message);
    } finally {
        hideLoading();
    }
}
window.reseteazaParolaElev = reseteazaParolaElev;

document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('conturi-form');
    if (!form) return;
    form.addEventListener('submit', conturiCreeaza);
    document.getElementById('conturi-lista').addEventListener('input', conturiPrevizualizeaza);
    document.getElementById('conturi-parola').addEventListener('input', conturiPrevizualizeaza);
});
