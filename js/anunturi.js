const ANUNTURI_TABLE = 'anunturi';
const ANUNTURI_VIZIBILE = 2;
let anunturiLista = [];
let anunturiIndisponibile = false;
let anunturiToate = false;
let anunturiFormDeschis = false;

function anunturiAzi() {
    const d = new Date();
    return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

async function anunturiIncarca() {
    try {
        anunturiLista = await incarcaDupaData(ANUNTURI_TABLE, 'id,text,pana_la,creat_la');
        anunturiIndisponibile = false;
    } catch (err) {
        anunturiIndisponibile = true;
        console.error('Anunțurile nu s-au putut încărca', err);
    }
}

function anunturiActive() {
    const azi = anunturiAzi();
    return anunturiLista.filter(a => !a.pana_la || a.pana_la >= azi);
}

function anunturiRender() {
    const host = document.getElementById('anunturi');
    if (!host) return;

    const active = anunturiActive();
    const scurt = document.getElementById('anunturi-scurt');
    scurt.hidden = !active.length;
    scurt.innerHTML = active.length ? `
        ${iconita('anunt')}
        <strong>Anunțuri (${active.length})</strong>
        <span>${escapeHtml(active[0].text)}</span>
        <b aria-hidden="true">›</b>` : '';
    host.hidden = false;
    document.getElementById('anunturi-titlu').textContent = anunturiFormDeschis ? 'Anunț nou' : 'Anunțuri';
    if (anunturiIndisponibile && !active.length) {
        host.innerHTML = '<p class="anunt-nota">Anunțurile nu sunt disponibile.</p>';
        return;
    }
    if (active.length <= ANUNTURI_VIZIBILE) anunturiToate = false;
    const vizibile = anunturiToate ? active : active.slice(0, ANUNTURI_VIZIBILE);
    const lista = vizibile.map(a => `
        <div class="anunt">
            <div class="anunt-icon" aria-hidden="true">${iconita('anunt')}</div>
            <div class="anunt-corp">
                <p class="anunt-text">${escapeHtml(a.text)}</p>
                <div class="anunt-meta">Fondatoarele · ${escapeHtml(formatShortDate(String(a.creat_la).slice(0, 10)))}${isOwner && a.pana_la ? ` · până pe ${escapeHtml(formatShortDate(a.pana_la))}` : ''}</div>
            </div>
            ${isOwner ? `<button type="button" class="anunt-sterge" data-anunt-sterge="${a.id}" title="Șterge anunțul" aria-label="Șterge anunțul">×</button>` : ''}
        </div>`).join('');

    const mai = active.length > ANUNTURI_VIZIBILE
        ? `<button type="button" class="anunt-link" data-anunt="toate" aria-expanded="${anunturiToate}">${anunturiToate ? 'Arată mai puține' : `Vezi toate anunțurile (${active.length})`}</button>`
        : '';

    const fondatoare = isOwner ? (anunturiFormDeschis ? `
        <form class="anunt-form" id="anunt-form">
            <textarea id="anunt-text" aria-label="Textul anunțului" rows="3" maxlength="600" required placeholder="Ex.: Sâmbătă nu avem activitate la sediu. Ne vedem duminică la 10!"></textarea>
            <div class="anunt-form-rand">
                <label for="anunt-pana">Afișează până pe <span>(opțional)</span></label>
                <input type="date" id="anunt-pana" min="${anunturiAzi()}">
            </div>
            <p class="form-message" id="anunt-mesaj" role="status"></p>
            <div class="anunt-form-butoane">
                <button type="button" class="anunt-link" data-anunt="renunta">Renunță</button>
                <button type="submit" class="add-btn">Publică anunțul</button>
            </div>
        </form>` : `<button type="button" class="anunt-link anunt-nou" data-anunt="nou">+ Anunț nou</button>`) : '';

    host.innerHTML = `
        ${anunturiFormDeschis ? fondatoare : ''}
        ${lista || (!anunturiFormDeschis ? '<p class="anunt-nota">Niciun anunț.</p>' : '')}
        <div class="anunt-subsol">${mai}${anunturiFormDeschis ? '' : fondatoare}</div>`;

    if (anunturiFormDeschis) document.getElementById('anunt-text')?.focus();
}

async function anunturiPublica(e) {
    e.preventDefault();
    const text = (document.getElementById('anunt-text')?.value || '').trim();
    const panaLa = document.getElementById('anunt-pana')?.value || null;
    const mesaj = document.getElementById('anunt-mesaj');
    if (text.length < 3) { if (mesaj) mesaj.textContent = 'Scrie anunțul (minim 3 caractere).'; return; }
    showLoading('Publicăm anunțul...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${ANUNTURI_TABLE}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Prefer': 'return=representation' },
            body: JSON.stringify({ text, pana_la: panaLa })
        });
        if (!res.ok) throw new Error(await res.text());
        anunturiFormDeschis = false;
        await anunturiIncarca();
        anunturiRender();
    } catch (err) {
        console.error('Anunțul nu s-a putut publica', err);
        if (mesaj) mesaj.textContent = 'Anunțul nu s-a putut publica. Încearcă din nou.';
    } finally {
        hideLoading();
    }
}

async function anunturiSterge(id) {
    if (!confirm('Ștergi anunțul? Nu mai apare nimănui.')) return;
    showLoading('Ștergem anunțul...');
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${ANUNTURI_TABLE}?id=eq.${Number(id)}`, { method: 'DELETE' });
        if (!res.ok) throw new Error(await res.text());
        await anunturiIncarca();
        anunturiRender();
    } catch (err) {
        console.error('Anunțul nu s-a putut șterge', err);
        alert('Anunțul nu s-a putut șterge. Încearcă din nou.');
    } finally {
        hideLoading();
    }
}

async function deschideAnunturi() {
    const dialog = document.getElementById('anunturi-dialog');
    if (!dialog.open) dialog.showModal();
    dialog.querySelector('.modal-corp').scrollTop = 0;
    if (anunturiFormDeschis) return;
    await anunturiIncarca();
    if (anunturiFormDeschis) return;
    anunturiToate = true;
    anunturiRender();
}

async function initAnunturi() {
    document.getElementById('anunturi-scurt').addEventListener('click', deschideAnunturi);
    const host = document.getElementById('anunturi');
    if (!host) return;
    document.querySelector('#anunturi-dialog .close').addEventListener('click', () => document.getElementById('anunturi-dialog').close());
    if (isOwner) {
        document.getElementById('creeaza-anunt').addEventListener('click', () => {
            const dialog = document.getElementById('anunturi-dialog');
            dialog.showModal();
            if (!anunturiFormDeschis) {
                anunturiFormDeschis = true;
                anunturiRender();
            }
            document.getElementById('anunt-text')?.focus();
        });
    }
    host.addEventListener('click', (e) => {
        const b = e.target.closest('[data-anunt],[data-anunt-sterge]');
        if (!b) return;
        if (b.dataset.anuntSterge) return anunturiSterge(b.dataset.anuntSterge);
        const ce = b.dataset.anunt;
        if (ce === 'toate') anunturiToate = !anunturiToate;
        if (ce === 'nou') anunturiFormDeschis = true;
        if (ce === 'renunta') anunturiFormDeschis = false;
        anunturiRender();
    });
    host.addEventListener('submit', (e) => {
        if (e.target.id === 'anunt-form') anunturiPublica(e);
    });
    await anunturiIncarca();
    if (!anunturiFormDeschis) anunturiRender();
}
window.initAnunturi = initAnunturi;
