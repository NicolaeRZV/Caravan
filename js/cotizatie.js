const COTIZATIE_TABLE = 'Cotizatii';
const COTIZATIE_BUCKET = 'dovezi-plati';
const COTIZATIE_TARIF = 100;
const COTIZATIE_MAX_LUNI = 12;
const COTIZATIE_LUNI = 3;
const COTIZATIE_MAX_BYTES = 5 * 1024 * 1024;
const COTIZATIE_POZA_MICA = 300 * 1024;
const COTIZATIE_POZA_LATURA = 2000;
const COTIZATIE_TIPURI = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const COTIZATIE_CARD_ACTIVA = false;
const COTIZATIE_FUNCTIE_PLATA = 'creeaza-plata';

let cotizatiiMele = [];
let cotizatiiToate = [];
let cotizatiiOwnerIncarcate = false;
let cotizatieIndisponibila = false;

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
    if (luni === 1) return cotNumeLuna(start);
    const ultima = cotAdaugaLuni(start, luni - 1);
    const aceeasiAn = start.slice(0, 4) === ultima.slice(0, 4);
    return `${cotNumeLuna(start, !aceeasiAn)} – ${cotNumeLuna(ultima)}`;
}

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
    cotizatiiOwnerIncarcate = false;
    if (!isOwner || cotizatieIndisponibila) return;
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}?select=*&order=creat_la.desc`);
    if (!res.ok) {
        console.error('Cotizații (fondatori): încărcare eșuată', res.status, await res.text());
        cotizatiiToate = [];
        return;
    }
    cotizatiiToate = await res.json();
    cotizatiiOwnerIncarcate = true;
}

function cotCaleFisier(path) {
    return String(path).split('/').map(encodeURIComponent).join('/');
}

async function cotMicsoreazaPoza(file) {
    if (!/^image\//.test(file.type) || file.size <= COTIZATIE_POZA_MICA) return file;
    try {
        const poza = await createImageBitmap(file);
        const scara = Math.min(1, COTIZATIE_POZA_LATURA / Math.max(poza.width, poza.height));
        const panza = document.createElement('canvas');
        panza.width = Math.round(poza.width * scara);
        panza.height = Math.round(poza.height * scara);
        const ctx = panza.getContext('2d');
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, panza.width, panza.height);
        ctx.drawImage(poza, 0, 0, panza.width, panza.height);
        poza.close();
        const mic = await new Promise(gata => panza.toBlob(gata, 'image/jpeg', 0.85));
        return mic && mic.size < file.size ? new File([mic], 'dovada.jpg', { type: 'image/jpeg' }) : file;
    } catch {
        return file;
    }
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

async function cotVeziDovada(path) {
    if (!path) return;
    const fereastra = window.open('', '_blank');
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

function cotCardActiva() {
    try {
        const test = new URLSearchParams(location.search).get('testcard');
        if (test === '1') sessionStorage.setItem('ausf-test-card', '1');
        if (test === '0') sessionStorage.removeItem('ausf-test-card');
        return COTIZATIE_CARD_ACTIVA || sessionStorage.getItem('ausf-test-card') === '1';
    } catch (e) {
        return COTIZATIE_CARD_ACTIVA;
    }
}

function cotUrmatoareaPerioada() {
    const luna = cotPrimaZi(cotAzi());
    const pana = cotPlatitPana(cotizatiiMele);
    return pana && pana > cotAdaugaLuni(luna, -12) ? pana : luna;
}

function cotCardMesaj(text, eroare = false) {
    const el = document.getElementById('cot-card-mesaj');
    if (!el) return;
    el.textContent = text || '';
    el.classList.toggle('form-message--error', !!eroare);
}

function cotSuma() {
    return Number(document.getElementById('cotizatie-suma').value);
}

function cotSumaValida(suma) {
    return suma >= COTIZATIE_TARIF && suma <= COTIZATIE_MAX_LUNI * COTIZATIE_TARIF && suma % COTIZATIE_TARIF === 0;
}

function cotActualizeazaSuma() {
    const suma = cotSuma();
    document.querySelectorAll('#payments [data-suma]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(Number(btn.dataset.suma) === suma));
    });
    document.getElementById('cot-card-link').replaceChildren();
    cotUmplePerioade(true);
    cotRenderCard();
}

function cotInitSume() {
    const select = document.getElementById('cotizatie-suma');
    for (let luni = 1; luni <= COTIZATIE_MAX_LUNI; luni++) {
        const suma = luni * COTIZATIE_TARIF;
        select.add(new Option(`${suma} lei · ${luni === 1 ? '1 lună' : luni + ' luni'}`, suma, luni === COTIZATIE_LUNI, luni === COTIZATIE_LUNI));
    }
    select.addEventListener('change', cotActualizeazaSuma);
    document.querySelectorAll('#payments [data-suma]').forEach(btn => {
        btn.addEventListener('click', () => {
            select.value = btn.dataset.suma;
            cotActualizeazaSuma();
        });
    });
    cotActualizeazaSuma();
}

function cotRenderCard() {
    const box = document.getElementById('cot-card-box');
    if (!box) return;
    box.hidden = !!isOwner || cotizatieIndisponibila || !cotCardActiva();
    if (box.hidden) return;

    const start = cotUrmatoareaPerioada();
    const prea = start > cotAdaugaLuni(cotPrimaZi(cotAzi()), 6);
    const per = document.getElementById('cot-card-perioada');
    if (per) {
        per.innerHTML = prea
            ? `Ai cotizația plătită până pe <strong>${escapeHtml(formatDate(cotZiuaDinainte(start)))}</strong>. Poți plăti din nou mai aproape de termen.`
            : `Plătești pentru: <strong>${escapeHtml(cotEticheta(start, cotSuma() / COTIZATIE_TARIF))}</strong>`;
    }
    const text = document.getElementById('cot-card-plateste-text');
    if (text) text.textContent = `Plătește ${cotSuma()} lei cu cardul`;
    ['cot-card-plateste', 'cot-card-parinte'].forEach(id => {
        const b = document.getElementById(id);
        if (b) b.disabled = prea;
    });
}

async function cotCerePlataCard(pentru) {
    const suma = cotSuma();
    if (!cotSumaValida(suma)) return null;
    cotCardMesaj('');
    const link = document.getElementById('cot-card-link');
    if (link) link.innerHTML = '';
    showLoading('Pregătim plata...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/functions/v1/${COTIZATIE_FUNCTIE_PLATA}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ inapoi: location.origin + location.pathname, pentru, suma })
        });
        let data = {};
        try { data = await res.json(); } catch (e) { data = {}; }
        if (!res.ok || data.suma !== suma || cotSuma() !== suma || !data.url || !/^https:\/\/checkout\.stripe\.com\//.test(data.url)) {
            console.error('Plata cu cardul nu a pornit', res.status, data);
            cotCardMesaj(data.eroare || 'Plata nu a putut fi pornită. Încearcă din nou.', true);
            return null;
        }
        return data;
    } catch (e) {
        console.error('Plata cu cardul nu a pornit', e);
        cotCardMesaj('Nu am putut porni plata. Verifică internetul și încearcă din nou.', true);
        return null;
    } finally {
        hideLoading();
    }
}

async function cotPlatesteCard() {
    const data = await cotCerePlataCard('elev');
    if (!data) return;
    showLoading('Te ducem la plată...');
    window.location.href = data.url;
}

async function cotLinkParinte() {
    const data = await cotCerePlataCard('parinte');
    if (!data) return;
    const nume = document.getElementById('user-name')?.textContent?.trim() || 'mine';
    const text = `Cotizația AUSF pentru ${nume}: ${data.suma} lei (${data.perioada}). Plata se face cu cardul aici:`;
    const el = document.getElementById('cot-card-link');
    if (!el) return;
    el.innerHTML = `
        <p>Linkul e gata și e valabil 24 de ore. Trimite-l părintelui:</p>
        <div class="cot-actions cot-card-link-butoane">
            <a class="cot-btn cot-btn--ok" href="https://wa.me/?text=${encodeURIComponent(`${text} ${data.url}`)}" target="_blank" rel="noopener">WhatsApp</a>
            <button type="button" class="cot-btn" data-card-link="copiaza">Copiază linkul</button>
            ${navigator.share ? '<button type="button" class="cot-btn" data-card-link="share">Altă aplicație</button>' : ''}
        </div>`;
    el.onclick = async (e) => {
        const b = e.target.closest('[data-card-link]');
        if (!b) return;
        if (b.dataset.cardLink === 'share') {
            try { await navigator.share({ title: 'Cotizație AUSF', text, url: data.url }); } catch (err) { }
            return;
        }
        try {
            await navigator.clipboard.writeText(`${text} ${data.url}`);
            cotCardMesaj('Am copiat linkul. Lipește-l în mesajul către părinte.');
        } catch (err) {
            prompt('Copiază linkul de plată:', data.url);
        }
    };
}

async function cotAsteaptaConfirmarea(sesiune) {
    cotCardMesaj('Plata a reușit! O înregistrăm...');
    for (let i = 0; i < 8; i++) {
        await cotReincarca();
        if (sesiune && cotizatiiMele.some(p => p.stripe_session_id === sesiune)) {
            cotCardMesaj('Plata a fost înregistrată și confirmată. Chitanța e mai jos, la „Plățile mele”, și pe email.');
            return;
        }
        await new Promise(r => setTimeout(r, 2000));
    }
    cotCardMesaj('Plata a reușit. Apare în listă în câteva minute. Dacă nu apare până mâine, anunță un fondator.');
}

function cotIntoarcereDeLaPlata() {
    const q = new URLSearchParams(location.search);
    const plata = q.get('plata');
    if (!plata) return;
    history.replaceState(null, '', location.pathname + location.hash);
    if (typeof goToTab === 'function') goToTab('payments');
    if (plata === 'anulata') cotCardMesaj('Plata a fost anulată. Nu s-a luat niciun ban.');
    if (plata === 'ok') cotAsteaptaConfirmarea(q.get('sesiune'));
}

function cotUmplePerioade(pastreaza = false) {
    const select = document.getElementById('cotizatie-perioada');
    if (!select) return;
    const lunaCurenta = cotPrimaZi(cotAzi());
    const pana = cotPlatitPana(cotizatiiMele);
    let implicit = pana && pana > cotAdaugaLuni(lunaCurenta, -12) ? pana : lunaCurenta;
    if (implicit > cotAdaugaLuni(lunaCurenta, 6)) implicit = cotAdaugaLuni(lunaCurenta, 6);

    if (pastreaza && select.value) implicit = select.value;
    const optiuni = [];
    for (let i = -12; i <= 6; i++) {
        const start = cotAdaugaLuni(lunaCurenta, i);
        optiuni.push(`<option value="${start}"${start === implicit ? ' selected' : ''}>${escapeHtml(cotEticheta(start, cotSuma() / COTIZATIE_TARIF))}</option>`);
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

    if (!cotSumaValida(suma)) return cotMesaj('Alege o sumă în multipli de 100 lei.', true);
    const luni = suma / COTIZATIE_TARIF;
    if (!dataPlatii) return cotMesaj('Alege data plății.', true);
    if (dataPlatii > cotAzi()) return cotMesaj('Data plății nu poate fi în viitor.', true);
    if (!perioada) return cotMesaj('Alege perioada plătită.', true);
    if (!file) return cotMesaj('Încarcă dovada plății (poză sau PDF).', true);
    if (file.type && !COTIZATIE_TIPURI.includes(file.type)) return cotMesaj('Dovada trebuie să fie poză sau PDF.', true);

    const sfarsit = cotAdaugaLuni(perioada, luni);
    const suprapunere = cotizatiiMele.some(p => p.status !== 'Respinsa' &&
        cotPrimaZi(p.perioada_start) < sfarsit &&
        cotAdaugaLuni(p.perioada_start, Number(p.perioada_luni || COTIZATIE_LUNI)) > perioada);
    if (suprapunere && !confirm('Ai deja o plată pentru această perioadă. O trimiți totuși?')) return;

    showLoading('Trimitem plata...');
    let path = null;
    try {
        const dovada = await cotMicsoreazaPoza(file);
        if (dovada.size > COTIZATIE_MAX_BYTES) return cotMesaj('Fișierul e prea mare (maxim 5 MB).', true);
        path = await cotIncarcaDovada(dovada);
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${COTIZATIE_TABLE}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Prefer: 'return=minimal' },
            body: JSON.stringify({
                suma,
                data_platii: dataPlatii,
                perioada_start: perioada,
                perioada_luni: luni,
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
        document.getElementById('cotizatie-suma').value = COTIZATIE_LUNI * COTIZATIE_TARIF;
        cotActualizeazaSuma();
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

function cotNumeAfisat(voluntar) {
    const nume = String(voluntar?.NumeComplet || '').trim();
    return nume && !nume.includes('@') ? nume : 'Nume indisponibil';
}

function cotEmail(email) {
    return String(email || '').trim().toLowerCase();
}

const COT_STATUS = {
    'In verificare': { text: 'În verificare', cls: 'pending' },
    Confirmata: { text: 'Confirmată', cls: 'ok' },
    Respinsa: { text: 'Respinsă', cls: 'bad' }
};

function cotBadge(status) {
    const s = COT_STATUS[status] || { text: status, cls: 'pending' };
    return `<span class="cot-badge cot-badge--${s.cls}">${escapeHtml(s.text)}</span>`;
}

function cotRandPlata(p, { nume = '', butoaneElev = false, butoaneFondator = false } = {}) {
    const perioada = cotEticheta(cotPrimaZi(p.perioada_start), Number(p.perioada_luni || COTIZATIE_LUNI));
    const linii = [
        `Perioada: ${escapeHtml(perioada)}`,
        `Plătit pe ${escapeHtml(formatDate(p.data_platii))}`,
        p.nota ? `Observații: ${escapeHtml(p.nota)}` : '',
        p.status === 'Respinsa' && p.motiv_respingere ? `Motiv: ${escapeHtml(p.motiv_respingere)}` : ''
    ].filter(Boolean);

    const butoane = [];
    if (p.chitanta_url && /^https:\/\/pay\.stripe\.com\//.test(p.chitanta_url)) {
        butoane.push(`<a class="cot-btn" href="${escapeHtml(p.chitanta_url)}" target="_blank" rel="noopener">Vezi chitanța</a>`);
    }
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
                ${nume ? `<div class="payment-item-description cot-nume">${escapeHtml(nume)}</div>` : ''}
                <div class="payment-item-description">${Number(p.suma).toFixed(0)} lei ${cotBadge(p.status)}${p.metoda === 'card' ? ' <span class="cot-badge cot-badge--card">Card</span>' : ''}</div>
                ${linii.map(l => `<div class="payment-item-date">${l}</div>`).join('')}
            </div>
            <div class="cot-actions">${butoane.join('')}</div>
        </div>`;
}

function cotRenderSituatie() {
    const el = document.getElementById('cotizatie-status');
    if (!el) return;
    if (cotizatieIndisponibila) {
        el.className = 'cotizatie-status not-owner cotizatie-status--niciuna';
        el.innerHTML = '<strong>Cotizația nu este încă activată.</strong> ';
        return;
    }
    const s = cotSituatie(cotizatiiMele);
    el.className = `cotizatie-status not-owner cotizatie-status--${s.tip}`;
    const situatieScurta = s.tip === 'lazi' ? 'La zi' : s.tip === 'restant' ? 'Restanță' : 'Nicio plată confirmată';
    el.innerHTML = `<div><strong>${situatieScurta}</strong>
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

    const persoane = new Map((allVolunteers || []).map(v => [cotEmail(v.Email), v]));

    if (pendEl) {
        const pending = cotizatiiToate.filter(p => p.status === 'In verificare');
        pendEl.innerHTML = pending.length
            ? pending.map(p => cotRandPlata(p, { nume: cotNumeAfisat(persoane.get(cotEmail(p.email))), butoaneFondator: true })).join('')
            : '<div class="empty-state"><p>Nicio plată de verificat.</p></div>';
    }

    if (ovEl) {
        const cautare = (document.getElementById('cotizatii-owner-search')?.value || '').trim().toLowerCase();
        const filtru = document.getElementById('cotizatii-owner-filter')?.value || '';

        const membri = new Set(persoane.keys());
        cotizatiiToate.forEach(p => membri.add(cotEmail(p.email)));
        membri.delete('');

        const ordine = { restant: 0, niciuna: 1, lazi: 2 };
        const randuri = [...membri]
            .filter(email => profilEsteElev(persoane.get(email)))
            .map(email => {
                const plati = cotizatiiToate.filter(p => cotEmail(p.email) === email);
                return { nume: cotNumeAfisat(persoane.get(email)), s: cotSituatie(plati) };
            })
            .filter(r => !cautare || r.nume.toLowerCase().includes(cautare))
            .filter(r => !filtru || (filtru === 'restant' ? r.s.tip !== 'lazi' : r.s.tip === 'lazi'))
            .sort((a, b) => ordine[a.s.tip] - ordine[b.s.tip] || a.nume.localeCompare(b.nume, 'ro'));

        ovEl.innerHTML = randuri.length
            ? randuri.map(r => `
                <div class="payment-item">
                    <div class="payment-item-description cot-nume">${escapeHtml(r.nume)}</div>
                    <span class="cot-badge cot-badge--${r.s.tip === 'lazi' ? 'ok' : r.s.tip === 'restant' ? 'bad' : 'pending'}">
                        ${escapeHtml(cotSituatieText(r.s))}${r.s.inVerificare ? ' · are plată în verificare' : ''}
                    </span>
                </div>`).join('')
            : '<div class="empty-state"><p>Niciun membru nu corespunde.</p></div>';
    }
}

function cotRenderTot() {
    cotRenderSituatie();
    cotRenderCard();
    cotRenderMele();
    cotRenderFondatori();
    if (typeof window.actualizeazaNavigarea === 'function') window.actualizeazaNavigarea();
}

async function cotReincarca() {
    await Promise.all([cotIncarcaMele(), cotIncarcaToate()]);
    cotUmplePerioade();
    cotRenderTot();
    if (isOwner) renderJourney();
}

async function initCotizatie() {
    if (isFacilitator) return;
    const form = document.getElementById('cotizatie-form');
    if (!form) return;
    cotInitSume();

    document.getElementById('cotizatie-data').value = cotAzi();
    document.getElementById('cotizatie-data').max = cotAzi();
    form.addEventListener('submit', cotTrimitePlata);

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

    document.getElementById('cot-card-plateste')?.addEventListener('click', cotPlatesteCard);
    document.getElementById('cot-card-parinte')?.addEventListener('click', cotLinkParinte);
    document.getElementById('cotizatii-owner-search')?.addEventListener('input', cotRenderFondatori);
    document.getElementById('cotizatii-owner-filter')?.addEventListener('change', cotRenderFondatori);

    if (isOwner && !(allVolunteers || []).length) {
        await (incarcareVoluntariLaPornire || loadAllVolunteersForOwner());
    }
    await cotReincarca();
    cotIntoarcereDeLaPlata();
}
