// =====================================================================
//  Notițele fondatorilor (tab-ul „Ale mele” la conturile Owner)
//  Fiecare fondator își vede doar notițele lui (tabelul "notite", cu RLS).
//  Dacă tabelul nu există încă în Supabase, notițele se țin pe acest dispozitiv.
//  Se încarcă după fișierele aplicației principale (js/comun.js … js/pornire.js) și folosește: supaFetch, readSession, isOwner,
//  escapeHtml, SUPABASE_URL.
// =====================================================================

const NOTITE_TABLE = 'notite';
const NOTITE_LOCAL_KEY = 'ausf_notite_locale';
let notiteLista = [];
let notiteLocale = false; // true = tabelul lipsește, folosim doar dispozitivul

function notiteCitesteLocal() {
    try {
        return JSON.parse(localStorage.getItem(NOTITE_LOCAL_KEY) || '[]');
    } catch (e) {
        return [];
    }
}

function notiteScrieLocal(lista) {
    localStorage.setItem(NOTITE_LOCAL_KEY, JSON.stringify(lista));
}

async function notiteIncarca() {
    try {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${NOTITE_TABLE}?select=id,text,creat_la,actualizat_la&order=creat_la.desc`, {
            method: 'GET',
            headers: { 'Content-Type': 'application/json' }
        });
        if (res.status === 404) {
            notiteLocale = true;
            notiteLista = notiteCitesteLocal();
            return;
        }
        if (!res.ok) throw new Error(await res.text());
        notiteLocale = false;
        notiteLista = await res.json();
    } catch (err) {
        console.error('Notițele nu s-au putut încărca', err);
        notiteLocale = true;
        notiteLista = notiteCitesteLocal();
    }
}

function notiteFormatData(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return d.toLocaleDateString('ro-RO', { day: 'numeric', month: 'short', year: 'numeric' }) +
        ' · ' + d.toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' });
}

function notiteRender() {
    const host = document.getElementById('notite-lista');
    if (!host) return;
    const avertisment = notiteLocale
        ? `<div class="form-hint notite-avertisment">Notițele se salvează deocamdată doar pe acest dispozitiv. Ca să le vezi de oriunde, trebuie rulat <code>supabase/notite-facilitator.sql</code> (pasul 9 din ghid).</div>`
        : '';
    if (!notiteLista.length) {
        host.innerHTML = avertisment + '<div class="empty-state"><p>Nu ai nicio notiță încă. Scrie prima idee mai sus.</p></div>';
        return;
    }
    host.innerHTML = avertisment + notiteLista.map(n => `
        <div class="notita" data-id="${escapeHtml(String(n.id))}">
            <div class="notita-text">${escapeHtml(n.text || '').replace(/\n/g, '<br>')}</div>
            <div class="notita-meta">
                <span>${notiteFormatData(n.actualizat_la || n.creat_la)}${n.actualizat_la && n.actualizat_la !== n.creat_la ? ' · modificată' : ''}</span>
                <span class="notita-actiuni">
                    <button type="button" class="notita-btn" data-notita="edit">Modifică</button>
                    <button type="button" class="notita-btn notita-btn--sterge" data-notita="sterge">Șterge</button>
                </span>
            </div>
        </div>`).join('');
}

function notiteMesaj(text, eroare) {
    const el = document.getElementById('notite-mesaj');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = eroare ? '#c62828' : '';
}

async function notiteAdauga(text) {
    if (notiteLocale) {
        const acum = new Date().toISOString();
        const lista = notiteCitesteLocal();
        lista.unshift({ id: 'local-' + Date.now(), text, creat_la: acum, actualizat_la: acum });
        notiteScrieLocal(lista);
        return true;
    }
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${NOTITE_TABLE}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
        body: JSON.stringify({ text })
    });
    return res.ok;
}

async function notiteModifica(id, text) {
    if (notiteLocale) {
        const lista = notiteCitesteLocal().map(n =>
            String(n.id) === String(id) ? { ...n, text, actualizat_la: new Date().toISOString() } : n);
        notiteScrieLocal(lista);
        return true;
    }
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${NOTITE_TABLE}?id=eq.${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
    });
    return res.ok;
}

async function notiteSterge(id) {
    if (notiteLocale) {
        notiteScrieLocal(notiteCitesteLocal().filter(n => String(n.id) !== String(id)));
        return true;
    }
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${NOTITE_TABLE}?id=eq.${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
    });
    return res.ok;
}

async function notiteReincarca() {
    await notiteIncarca();
    notiteRender();
}

async function initNotite() {
    if (!isOwner) return;
    const form = document.getElementById('notite-form');
    const textarea = document.getElementById('notite-text');
    const lista = document.getElementById('notite-lista');
    if (!form || !textarea || !lista) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const text = textarea.value.trim();
        if (!text) return;
        notiteMesaj('Se salvează…');
        const ok = await notiteAdauga(text).catch(() => false);
        if (!ok) {
            notiteMesaj('Notița nu s-a putut salva. Încearcă din nou.', true);
            return;
        }
        textarea.value = '';
        notiteMesaj('Notiță salvată.');
        await notiteReincarca();
    });

    lista.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-notita]');
        if (!btn) return;
        const card = btn.closest('.notita');
        const id = card?.dataset.id;
        const notita = notiteLista.find(n => String(n.id) === String(id));
        if (!notita) return;

        if (btn.dataset.notita === 'sterge') {
            if (!confirm('Ștergi notița? Nu o mai poți recupera.')) return;
            const ok = await notiteSterge(id).catch(() => false);
            if (!ok) alert('Notița nu s-a putut șterge.');
            await notiteReincarca();
            return;
        }

        // Modifică: textul devine editabil direct în card
        card.innerHTML = `
            <textarea class="notita-edit" rows="4" maxlength="4000">${escapeHtml(notita.text || '')}</textarea>
            <div class="notita-meta">
                <span></span>
                <span class="notita-actiuni">
                    <button type="button" class="notita-btn" data-notita-edit="renunta">Renunță</button>
                    <button type="button" class="notita-btn notita-btn--salveaza" data-notita-edit="salveaza">Salvează</button>
                </span>
            </div>`;
        card.querySelector('textarea').focus();
    });

    lista.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-notita-edit]');
        if (!btn) return;
        const card = btn.closest('.notita');
        if (btn.dataset.notitaEdit === 'salveaza') {
            const text = card.querySelector('textarea').value.trim();
            if (!text) return;
            const ok = await notiteModifica(card.dataset.id, text).catch(() => false);
            if (!ok) alert('Notița nu s-a putut salva.');
        }
        await notiteReincarca();
    });

    await notiteReincarca();
}
