// =====================================================================
//  Cotizația: 300 lei la 3 luni, salvată în Supabase (tabelul "Cotizatii"),
//  cu dovadă încărcată în spațiul privat "dovezi-plati".
//  Elevul notează plata → un fondator o confirmă sau o respinge.
//  Se încarcă după fișierele aplicației principale (js/comun.js … js/pornire.js) și folosește: supaFetch, readSession (supabase-api.js),
//  isOwner, allVolunteers, loadAllVolunteersForOwner, escapeHtml, formatDate,
//  showLoading, hideLoading (js/comun.js).
// =====================================================================

const COTIZATIE_TABLE = 'Cotizatii';
const COTIZATIE_BUCKET = 'dovezi-plati';
const COTIZATIE_SUMA_STANDARD = 300;
const COTIZATIE_LUNI = 3;
const COTIZATIE_MAX_BYTES = 5 * 1024 * 1024;
const COTIZATIE_TIPURI = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];

let cotizatiiMele = [];
let cotizatiiToate = []; // doar pentru fondatori
let cotizatieIndisponibila = false; // tabelul nu există încă în Supabase

// ---------- Date calendaristice (fără fus orar: lucrăm cu "AAAA-LL-ZZ") ----------

function cotAzi() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function cotPrimaZi(dateStr) {
    return `${String(dateStr).slice(0, 7)}-01`;
}

function cotAdaugaLuni(dateStr, n) {
    const [y, m] = String(dateStr).split('-').map(Number);
    const total = y * 12 + (m - 1) + n;
    return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

function cotZiuaDinainte(dateStr) {
    const d = new Date(`${dateStr}T12:00:00`);
    d.setDate(d.getDate() - 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function cotNumeLuna(dateStr, cuAn = true) {
    const d = new Date(`${dateStr}T12:00:00`);
    return d.toLocaleDateString('ro-RO', cuAn ? { month: 'long', year: 'numeric' } : { month: 'long' });
}

function cotEticheta(start, luni = COTIZATIE_LUNI) {
    const ultima = cotAdaugaLuni(start, luni - 1);
    const aceeasiAn = start.slice(0, 4) === ultima.slice(0, 4);
    return `${cotNumeLuna(start, !aceeasiAn)} – ${cotNumeLuna(ultima)}`;
}

// ---------- Situația: la zi sau restanță ----------

// Plătit până la (exclusiv) = sfârșitul celei mai târzii perioade confirmate.
function cotPlatitPana(plati) {
    let max = null;
    (plati || []).forEach(p => {
        if (p.status !== 'Confirmata') return;
        const sfarsit = cotAdaugaLuni(cotPrimaZi(p.perioada_start), Number(p.perioada_luni || COTIZATIE_LUNI));
        if (!max || sfarsit > max) max = sfarsit;
    });
    return max;
}

function cotSituatie(plati) {
    const pana = cotPlatitPana(plati);
    const inVerificare = (plati || []).some(p => p.status === 'In verificare');
    if (!pana) return { tip: 'niciuna', inVerificare };
    if (pana > cotAzi()) return { tip: 'lazi', pana, inVerificare };
    return { tip: 'restant', dela: pana, inVerificare };
}

function cotSituatieText(s) {
    if (s.tip === 'lazi') return `La zi, plătit până pe ${formatDate(cotZiuaDinainte(s.pana))}`;
    if (s.tip === 'restant') return `Restanță din ${formatDate(s.dela)}`;
    return 'Nicio cotizație confirmată';
}

// ---------- Comunicarea cu Supabase ----------

function cotEsteTabelLipsa(status, text) {
    return status === 404 || /PGRST205|42P01|does not exist|Could not find the table/i.test(text || '');
}

async function cotIncarcaMele() {
    const email = (readSession()?.user?.email || '').toLowerCase();
    const res = await supaFetch(
        `${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}?select=*&email=eq.${encodeURIComponent(email)}&order=perioada_start.desc,creat_la.desc`
    );
    if (!res.ok) {
        const text = await res.text();
        if (cotEsteTabelLipsa(res.status, text)) cotizatieIndisponibila = true;
        else console.error('Cotizații: încărcare eșuată', res.status, text);
        cotizatiiMele = [];
        return;
    }
    cotizatieIndisponibila = false;
    cotizatiiMele = await res.json();
}

async function cotIncarcaToate() {
    if (!isOwner || cotizatieIndisponibila) return;
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}?select=*&order=creat_la.desc`);
    if (!res.ok) {
        console.error('Cotizații (fondatori): încărcare eșuată', res.status, await res.text());
        cotizatiiToate = [];
        return;
    }
    cotizatiiToate = await res.json();
}

function cotCaleFisier(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
}

async function cotIncarcaDovada(file) {
    const uid = readSession()?.user?.id;
    if (!uid) throw new Error('Sesiune invalidă');
    const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5) || 'bin';
    const path = `${uid}/${Date.now()}.${ext}`;
    const res = await supaFetch(`${SUPABASE_URL}/storage/v1/object/${COTIZATIE_BUCKET}/${cotCaleFisier(path)}`, {
        method: 'POST',
        headers: { 'Content-Type': file.type || 'application/octet-stream', 'x-upsert': 'false' },
        body: file
    });
    if (!res.ok) {
        const text = await res.text();
        console.error('Încărcarea dovezii a eșuat', res.status, text);
        if (/bucket not found/i.test(text)) cotizatieIndisponibila = true;
        throw new Error('upload');
    }
    return path;
}

async function cotStergeDovada(path) {
    if (!path) return;
    try {
        await supaFetch(`${SUPABASE_URL}/storage/v1/object/${COTIZATIE_BUCKET}/${cotCaleFisier(path)}`, { method: 'DELETE' });
    } catch (e) {
        console.warn('Nu am putut șterge fișierul dovezii', e);
    }
}

// Deschide dovada printr-un link valabil 5 minute.
async function cotVeziDovada(path) {
    if (!path) return;
    const fereastra = window.open('', '_blank'); // deschisă imediat, ca să nu fie blocată
    try {
        const res = await supaFetch(`${SUPABASE_URL}/storage/v1/object/sign/${COTIZATIE_BUCKET}/${cotCaleFisier(path)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ expiresIn: 300 })
        });
        if (!res.ok) throw new Error(await res.text());
        const data = await res.json();
        const url = `${SUPABASE_URL}/storage/v1${data.signedURL || data.signedUrl}`;
        if (fereastra) fereastra.location.href = url;
        else window.location.href = url;
    } catch (e) {
        if (fereastra) fereastra.close();
        console.error('Dovada nu poate fi deschisă', e);
        alert('Dovada nu a putut fi deschisă.');
    }
}

// ---------- Formularul elevului ----------

function cotUmplePerioade() {
    const select = document.getElementById('cotizatie-perioada');
    if (!select) return;
    const lunaCurenta = cotPrimaZi(cotAzi());
    const pana = cotPlatitPana(cotizatiiMele);
    // Propunem perioada care urmează după ultima plată confirmată (sau luna curentă).
    let implicit = pana && pana > cotAdaugaLuni(lunaCurenta, -12) ? pana : lunaCurenta;
    if (implicit > cotAdaugaLuni(lunaCurenta, 6)) implicit = cotAdaugaLuni(lunaCurenta, 6);

    const optiuni = [];
    for (let i = -12; i <= 6; i++) {
        const start = cotAdaugaLuni(lunaCurenta, i);
        optiuni.push(`<option value="${start}"${start === implicit ? ' selected' : ''}>${escapeHtml(cotEticheta(start))}</option>`);
    }
    select.innerHTML = optiuni.join('');
}

function cotMesaj(text, eroare = false) {
    const el = document.getElementById('cotizatie-mesaj');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('form-message--error', !!eroare);
}

async function cotTrimitePlata(e) {
    e.preventDefault();
    cotMesaj('');
    if (cotizatieIndisponibila) {
        cotMesaj('Cotizația nu este încă activată în baza de date. Anunță un fondator.', true);
        return;
    }

    const suma = Number(document.getElementById('cotizatie-suma').value);
    const dataPlatii = document.getElementById('cotizatie-data').value;
    const perioada = document.getElementById('cotizatie-perioada').value;
    const nota = document.getElementById('cotizatie-nota').value.trim();
    const file = document.getElementById('cotizatie-dovada').files[0];

    if (!(suma > 0)) return cotMesaj('Scrie suma plătită.', true);
    if (!dataPlatii) return cotMesaj('Alege data plății.', true);
    if (dataPlatii > cotAzi()) return cotMesaj('Data plății nu poate fi în viitor.', true);
    if (!perioada) return cotMesaj('Alege perioada plătită.', true);
    if (!file) return cotMesaj('Încarcă dovada plății (poză sau PDF).', true);
    if (file.size > COTIZATIE_MAX_BYTES) return cotMesaj('Fișierul e prea mare (maxim 5 MB).', true);
    if (file.type && !COTIZATIE_TIPURI.includes(file.type)) return cotMesaj('Dovada trebuie să fie poză sau PDF.', true);

    const suprapunere = cotizatiiMele.find(p => p.status !== 'Respinsa' && cotPrimaZi(p.perioada_start) === perioada);
    if (suprapunere && !confirm('Ai deja o plată pentru această perioadă. O trimiți totuși?')) return;

    showLoading('Trimitem plata...');
    let path = null;
    try {
        path = await cotIncarcaDovada(file);
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify({
                suma,
                data_platii: dataPlatii,
                perioada_start: perioada,
                perioada_luni: COTIZATIE_LUNI,
                dovada_path: path,
                nota: nota || null
            })
        });
        if (!res.ok) {
            console.error('Salvarea plății a eșuat', res.status, await res.text());
            await cotStergeDovada(path);
            cotMesaj('Plata nu a putut fi salvată. Încearcă din nou.', true);
            return;
        }
        document.getElementById('cotizatie-form').reset();
        document.getElementById('cotizatie-suma').value = COTIZATIE_SUMA_STANDARD;
        document.getElementById('cotizatie-data').value = cotAzi();
        cotMesaj('Trimis! Plata apare „În verificare" până o confirmă un fondator.');
        await cotReincarca();
    } catch (err) {
        cotMesaj(cotizatieIndisponibila
            ? 'Cotizația nu este încă activată în baza de date. Anunță un fondator.'
            : 'Dovada nu a putut fi încărcată. Verifică internetul și încearcă din nou.', true);
    } finally {
        hideLoading();
    }
}

async function cotStergePlata(id) {
    const plata = cotizatiiMele.find(p => p.id === id);
    if (!plata || plata.status !== 'In verificare') return;
    if (!confirm('Ștergi această plată? Poți s-o trimiți din nou după aceea.')) return;
    showLoading('Ștergem...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}?id=eq.${id}`, { method: 'DELETE' });
        if (!res.ok) {
            alert('Plata nu a putut fi ștearsă.');
            return;
        }
        await cotStergeDovada(plata.dovada_path);
        await cotReincarca();
    } finally {
        hideLoading();
    }
}

// ---------- Fondatori: confirmare / respingere ----------

async function cotSchimbaStatus(id, status) {
    let motiv = null;
    if (status === 'Respinsa') {
        motiv = prompt('De ce respingi plata? (elevul va vedea motivul)', 'Dovada nu corespunde');
        if (motiv === null) return;
    }
    showLoading(status === 'Confirmata' ? 'Confirmăm...' : 'Respingem...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}?id=eq.${id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, motiv_respingere: motiv })
        });
        if (!res.ok) {
            console.error('Schimbarea statusului a eșuat', res.status, await res.text());
            alert('Nu s-a putut salva. Încearcă din nou.');
            return;
        }
        await cotReincarca();
    } finally {
        hideLoading();
    }
}

function cotNumeVoluntar(email) {
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === String(email || '').toLowerCase());
    return v?.NumeComplet || email;
}

// ---------- Afișare ----------

const COT_STATUS = {
    'In verificare': { text: 'În verificare', cls: 'pending' },
    Confirmata: { text: 'Confirmată', cls: 'ok' },
    Respinsa: { text: 'Respinsă', cls: 'bad' }
};

function cotBadge(status) {
    const s = COT_STATUS[status] || { text: status, cls: 'pending' };
    return `<span class="cot-badge cot-badge--${s.cls}">${escapeHtml(s.text)}</span>`;
}

function cotRandPlata(p, { cuNume = false, butoaneElev = false, butoaneFondator = false } = {}) {
    const perioada = cotEticheta(cotPrimaZi(p.perioada_start), Number(p.perioada_luni || COTIZATIE_LUNI));
    const linii = [
        cuNume ? `<strong>${escapeHtml(cotNumeVoluntar(p.email))}</strong> · ${escapeHtml(p.email)}` : '',
        `Perioada: ${escapeHtml(perioada)}`,
        `Plătit pe ${escapeHtml(formatDate(p.data_platii))}`,
        p.nota ? `Observații: ${escapeHtml(p.nota)}` : '',
        p.status === 'Respinsa' && p.motiv_respingere ? `Motiv: ${escapeHtml(p.motiv_respingere)}` : ''
    ].filter(Boolean);

    const butoane = [];
    if (p.dovada_path) butoane.push(`<button type="button" class="cot-btn" data-cot="dovada" data-id="${p.id}">Vezi dovada</button>`);
    if (butoaneFondator) {
        butoane.push(`<button type="button" class="cot-btn cot-btn--ok" data-cot="confirma" data-id="${p.id}">Confirmă</button>`);
        butoane.push(`<button type="button" class="cot-btn cot-btn--bad" data-cot="respinge" data-id="${p.id}">Respinge</button>`);
    }
    if (butoaneElev && p.status === 'In verificare') {
        butoane.push(`<button type="button" class="cot-btn cot-btn--bad" data-cot="sterge" data-id="${p.id}">Șterge</button>`);
    }

    return `
        <div class="payment-item cot-item">
            <div class="payment-item-info">
                <div class="payment-item-description">${Number(p.suma).toFixed(0)} lei ${cotBadge(p.status)}</div>
                ${linii.map(l => `<div class="payment-item-date">${l}</div>`).join('')}
            </div>
            <div class="cot-actions">${butoane.join('')}</div>
        </div>`;
}

function cotRenderSituatie() {
    const el = document.getElementById('cotizatie-status');
    if (!el) return;
    if (cotizatieIndisponibila) {
        el.className = 'cotizatie-status cotizatie-status--niciuna';
        el.innerHTML = '<strong>Cotizația nu este încă activată.</strong> Un fondator trebuie să ruleze fișierul supabase/cotizatii.sql (vezi GHID-SUPABASE.md).';
        return;
    }
    const s = cotSituatie(cotizatiiMele);
    const icon = s.tip === 'lazi' ? '✅' : s.tip === 'restant' ? '⚠️' : 'ℹ️';
    el.className = `cotizatie-status cotizatie-status--${s.tip}`;
    el.innerHTML = `<span class="cotizatie-status-icon">${icon}</span>
        <div><strong>${escapeHtml(cotSituatieText(s))}</strong>
        ${s.inVerificare ? '<div class="cotizatie-status-sub">Ai o plată în verificare.</div>' : ''}</div>`;
}

function cotRenderMele() {
    const el = document.getElementById('payment-list');
    if (!el) return;
    if (!cotizatiiMele.length) {
        el.innerHTML = '<div class="empty-state"><p>Nu ai trimis încă nicio plată.</p></div>';
        return;
    }
    el.innerHTML = cotizatiiMele.map(p => cotRandPlata(p, { butoaneElev: true })).join('');
}

function cotRenderFondatori() {
    if (!isOwner) return;
    const pendEl = document.getElementById('cotizatii-owner-pending');
    const ovEl = document.getElementById('cotizatii-owner-overview');

    if (pendEl) {
        const pending = cotizatiiToate.filter(p => p.status === 'In verificare');
        pendEl.innerHTML = pending.length
            ? pending.map(p => cotRandPlata(p, { cuNume: true, butoaneFondator: true })).join('')
            : '<div class="empty-state"><p>Nicio plată de verificat.</p></div>';
    }

    if (ovEl) {
        const cautare = (document.getElementById('cotizatii-owner-search')?.value || '').trim().toLowerCase();
        const filtru = document.getElementById('cotizatii-owner-filter')?.value || '';

        const membri = new Map();
        // Fondatorii (Owner) nu plătesc cotizație, așa că nu apar în listă.
        const fondatori = new Set((allVolunteers || [])
            .filter(v => String(v.Privilegii || '').trim().toLowerCase() === 'owner')
            .map(v => String(v.Email || '').trim().toLowerCase()));
        (allVolunteers || []).forEach(v => {
            const email = String(v.Email || '').trim().toLowerCase();
            if (email && !fondatori.has(email)) membri.set(email, v.NumeComplet || email);
        });
        cotizatiiToate.forEach(p => {
            const email = String(p.email || '').toLowerCase();
            if (email && !membri.has(email) && !fondatori.has(email)) membri.set(email, email);
        });

        const ordine = { restant: 0, niciuna: 1, lazi: 2 };
        const randuri = [...membri.entries()]
            .map(([email, nume]) => {
                const plati = cotizatiiToate.filter(p => String(p.email).toLowerCase() === email);
                return { email, nume, s: cotSituatie(plati) };
            })
            .filter(r => !cautare || r.nume.toLowerCase().includes(cautare) || r.email.includes(cautare))
            .filter(r => !filtru || (filtru === 'restant' ? r.s.tip !== 'lazi' : r.s.tip === 'lazi'))
            .sort((a, b) => ordine[a.s.tip] - ordine[b.s.tip] || a.nume.localeCompare(b.nume, 'ro'));

        ovEl.innerHTML = randuri.length
            ? randuri.map(r => `
                <div class="payment-item">
                    <div class="payment-item-info">
                        <div class="payment-item-description">${escapeHtml(r.nume)}</div>
                        <div class="payment-item-date">${escapeHtml(r.email)}</div>
                    </div>
                    <span class="cot-badge cot-badge--${r.s.tip === 'lazi' ? 'ok' : r.s.tip === 'restant' ? 'bad' : 'pending'}">
                        ${escapeHtml(cotSituatieText(r.s))}${r.s.inVerificare ? ' · are plată în verificare' : ''}
                    </span>
                </div>`).join('')
            : '<div class="empty-state"><p>Niciun membru nu corespunde.</p></div>';
    }
}

function cotRenderTot() {
    cotRenderSituatie();
    cotRenderMele();
    cotRenderFondatori();
    if (typeof renderSituatie === 'function') renderSituatie();
}

async function cotReincarca() {
    await cotIncarcaMele();
    await cotIncarcaToate();
    cotUmplePerioade();
    cotRenderTot();
}

// ---------- Pornire ----------

async function initCotizatie() {
    const form = document.getElementById('cotizatie-form');
    if (!form) return;

    document.getElementById('cotizatie-data').value = cotAzi();
    document.getElementById('cotizatie-data').max = cotAzi();
    form.addEventListener('submit', cotTrimitePlata);

    // Un singur ascultător pentru toate butoanele din listele de plăți.
    document.getElementById('payments').addEventListener('click', (e) => {
        const btn = e.target.closest('[data-cot]');
        if (!btn) return;
        const id = Number(btn.dataset.id);
        const plata = cotizatiiMele.concat(cotizatiiToate).find(p => p.id === id);
        const actiune = btn.dataset.cot;
        if (actiune === 'dovada' && plata) cotVeziDovada(plata.dovada_path);
        if (actiune === 'sterge') cotStergePlata(id);
        if (actiune === 'confirma') cotSchimbaStatus(id, 'Confirmata');
        if (actiune === 'respinge') cotSchimbaStatus(id, 'Respinsa');
    });

    document.getElementById('cotizatii-owner-search')?.addEventListener('input', cotRenderFondatori);
    document.getElementById('cotizatii-owner-filter')?.addEventListener('change', cotRenderFondatori);

    if (isOwner && !(allVolunteers || []).length) {
        await loadAllVolunteersForOwner();
    }
    await cotReincarca();
}
