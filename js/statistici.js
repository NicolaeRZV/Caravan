// =====================================================================
//  Statistici, istoric și export pentru fondatori (Etapa 4).
//  Folosește din Supabase (supabase/istoric-statistici.sql):
//   • funcția ausf_statistici()  → cifrele de sus și graficele
//   • tabelul ausf_istoric       → cine a aprobat / respins și când
//  Exportul CSV citește direct tabelele (doar fondatorii le văd pe toate).
//  Se încarcă după fișierele aplicației principale (js/comun.js … js/pornire.js) și folosește: supaFetch, SUPABASE_URL, isOwner,
//  allVolunteers, escapeHtml, formatHours, goToTab.
// =====================================================================

const ST_PAGINA_ISTORIC = 30;

let stDate = null;          // rezultatul ausf_statistici()
let stIstoric = [];
let stIstoricGata = false;  // nu mai sunt rânduri de încărcat
let stIndisponibil = false; // SQL-ul nu e rulat încă
let stIncarcat = false;
let stFiltru = '';

const ST_LUNI = ['ian.', 'feb.', 'mar.', 'apr.', 'mai', 'iun.', 'iul.', 'aug.', 'sept.', 'oct.', 'nov.', 'dec.'];

function stLipsa(status, text) {
    return status === 404 || /PGRST202|PGRST205|42P01|42883|does not exist|Could not find/i.test(text || '');
}

function stNumeDupaEmail(email) {
    const e = String(email || '').trim().toLowerCase();
    if (!e) return '';
    const v = (typeof allVolunteers !== 'undefined' ? allVolunteers : [])
        .find(x => String(x.Email || x.email || '').trim().toLowerCase() === e);
    return (v && (v.NumeComplet || v.Nume)) || e;
}

function stNr(n) {
    return Number(n || 0).toLocaleString('ro-RO', { maximumFractionDigits: 1 });
}

// ---------- Încărcare ----------
async function stIncarcaStatistici() {
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_statistici`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
    });
    const text = await res.text();
    if (!res.ok) {
        if (stLipsa(res.status, text)) { stIndisponibil = true; return; }
        throw new Error(text || `Eroare ${res.status}`);
    }
    stIndisponibil = false;
    stDate = JSON.parse(text);
}

async function stIncarcaIstoric(maiMulte = false) {
    const offset = maiMulte ? stIstoric.length : 0;
    let q = `ausf_istoric?select=*&order=creat_la.desc&limit=${ST_PAGINA_ISTORIC}&offset=${offset}`;
    if (stFiltru) {
        const f = encodeURIComponent(`*${stFiltru.replace(/[*,()]/g, ' ').trim()}*`);
        q += `&or=(persoana.ilike.${f},autor.ilike.${f},actiune.ilike.${f})`;
    }
    const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${q}`);
    const text = await res.text();
    if (!res.ok) {
        if (stLipsa(res.status, text)) { stIndisponibil = true; return; }
        throw new Error(text || `Eroare ${res.status}`);
    }
    const rows = JSON.parse(text);
    stIstoric = maiMulte ? stIstoric.concat(rows) : rows;
    stIstoricGata = rows.length < ST_PAGINA_ISTORIC;
}

async function stIncarcaTot() {
    const root = document.getElementById('st-root');
    if (!root) return;
    root.innerHTML = '<div class="st-loading">Se încarcă statisticile…</div>';
    try {
        await stIncarcaStatistici();
        if (!stIndisponibil) await stIncarcaIstoric(false);
        stIncarcat = true;
    } catch (e) {
        console.error('Statistici:', e);
        root.innerHTML = `<div class="vol-history-empty">Nu am putut încărca statisticile. Încearcă din nou mai târziu.</div>`;
        return;
    }
    stRender();
}

// ---------- Desenare ----------
function stCard(valoare, eticheta, opt = {}) {
    const cls = ['st-kpi', opt.ton ? `st-kpi--${opt.ton}` : ''].join(' ');
    const tag = opt.tab ? 'button' : 'div';
    const attr = opt.tab ? ` type="button" data-st-tab="${opt.tab}"` : '';
    return `<${tag} class="${cls}"${attr}>
        <span class="st-kpi-val">${escapeHtml(String(valoare))}</span>
        <span class="st-kpi-lbl">${escapeHtml(eticheta)}</span>
        ${opt.hint ? `<span class="st-kpi-hint">${escapeHtml(opt.hint)}</span>` : ''}
    </${tag}>`;
}

function stGraficLuni(luni) {
    if (!Array.isArray(luni) || !luni.length) return '';
    const max = Math.max(1, ...luni.map(l => Number(l.ore || 0)));
    const total = luni.reduce((s, l) => s + Number(l.ore || 0), 0);
    if (!total) {
        return '<div class="vol-history-empty">Nu există încă ore aprobate cu dată în ultimele 12 luni.</div>';
    }
    const bare = luni.map(l => {
        const [an, ln] = String(l.luna).split('-').map(Number);
        const ore = Number(l.ore || 0);
        const h = Math.round((ore / max) * 100);
        const eticheta = `${ST_LUNI[(ln || 1) - 1]}${ln === 1 ? ` ${String(an).slice(2)}` : ''}`;
        return `<div class="st-bar" title="${escapeHtml(`${ST_LUNI[(ln || 1) - 1]} ${an}: ${stNr(ore)} ore`)}">
            <span class="st-bar-val">${ore ? stNr(ore) : ''}</span>
            <span class="st-bar-col"><span class="st-bar-fill" style="height:${h}%"></span></span>
            <span class="st-bar-lbl">${escapeHtml(eticheta)}</span>
        </div>`;
    }).join('');
    return `<div class="st-bars" role="img" aria-label="Ore aprobate pe luni, ultimele 12 luni">${bare}</div>`;
}

function stListaOrizontala(randuri, cheieNume, cheieNr) {
    if (!Array.isArray(randuri) || !randuri.length) return '<div class="vol-history-empty">Nu există date.</div>';
    const max = Math.max(1, ...randuri.map(r => Number(r[cheieNr] || 0)));
    return `<div class="st-hbars">${randuri.map(r => {
        const nr = Number(r[cheieNr] || 0);
        return `<div class="st-hbar">
            <span class="st-hbar-lbl">${escapeHtml(String(r[cheieNume] || ''))}</span>
            <span class="st-hbar-track"><span class="st-hbar-fill" style="width:${Math.max(nr ? 2 : 0, Math.round(nr / max * 100))}%"></span></span>
            <span class="st-hbar-nr">${stNr(nr)}</span>
        </div>`;
    }).join('')}</div>`;
}

const ST_STATUS_RO = {
    Pending: 'În așteptare', Approved: 'Aprobat', Declined: 'Respins',
    Inscris: 'Înscris', Retras: 'Retras', Finalizat: 'Finalizat'
};
function stStatusRo(v) {
    if (v === null || v === undefined || v === '') return '—';
    return ST_STATUS_RO[v] || String(v);
}

function stDetaliiIstoric(r) {
    const d = r.detalii || {};
    const parti = [];
    if (d.activitate) parti.push(d.activitate);
    if (d.ore != null) parti.push(`${formatHours(Number(d.ore))} ore`);
    if (d.din !== undefined && d.in !== undefined && d.din !== d.in) parti.push(`${stStatusRo(d.din)} → ${stStatusRo(d.in)}`);
    if (d.suma != null) parti.push(`${stNr(d.suma)} lei`);
    if (d.cod) parti.push(d.cod);
    if (d.motiv) parti.push(`motiv: ${d.motiv}`);
    return parti.join(' · ');
}

function stTonActiune(a) {
    if (/respins|șters/i.test(a)) return 'declined';
    if (/aprobat|confirmat|emis|finalizat/i.test(a)) return 'approved';
    return 'pending';
}

function stRenderIstoric() {
    const box = document.getElementById('st-istoric-lista');
    if (!box) return;
    if (!stIstoric.length) {
        box.innerHTML = `<div class="vol-history-empty">${stFiltru ? 'Nimic găsit pentru această căutare.' : 'Istoricul pornește de acum: aici vor apărea aprobările și verificările.'}</div>`;
        return;
    }
    const fmt = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    box.innerHTML = `<ul class="vol-history-list">${stIstoric.map(r => `
        <li class="vol-history-item">
            <div class="vol-history-main">
                <div class="vol-history-title">${escapeHtml(stNumeDupaEmail(r.persoana) || '—')}</div>
                <div class="vol-history-meta">${escapeHtml(stDetaliiIstoric(r))}</div>
                <div class="vol-history-meta">de ${escapeHtml(r.autor === 'sistem' ? 'sistem (SQL Editor)' : stNumeDupaEmail(r.autor))} · ${escapeHtml(fmt.format(new Date(r.creat_la)))}</div>
            </div>
            <span class="vol-status vol-status--${stTonActiune(r.actiune)}">${escapeHtml(r.actiune)}</span>
        </li>`).join('')}</ul>
        ${stIstoricGata ? '' : '<button type="button" class="hk-link-btn st-mai-multe" data-st="mai-multe">Încarcă mai multe</button>'}`;
}

function stRender() {
    const root = document.getElementById('st-root');
    if (!root) return;

    const exportBox = `
        <div class="history-box st-section">
            <div class="box-header"><h3>Descarcă date (Excel / CSV)</h3></div>
            <p class="form-hint">Fișierele se deschid în Excel sau Google Sheets. Conțin date personale ale elevilor: păstrați-le doar pe dispozitivele asociației.</p>
            <div class="st-export">
                <button type="button" class="add-btn" data-st-export="voluntari">Voluntari și ore</button>
                <button type="button" class="add-btn" data-st-export="participari">Toate cererile de ore</button>
                <button type="button" class="add-btn" data-st-export="cotizatii">Cotizații</button>
                <button type="button" class="add-btn" data-st-export="istoric">Istoric aprobări</button>
            </div>
        </div>`;

    if (stIndisponibil) {
        root.innerHTML = `
            <div class="hk-hero"><div class="hk-hero-icon">📊</div><div>
                <div class="hk-hero-title">Statisticile nu sunt încă activate</div>
                <div class="hk-hero-sub">Trebuie rulat o dată fișierul <code>supabase/istoric-statistici.sql</code> în Supabase (pasul 11 din ghid). Exportul de mai jos merge și până atunci.</div>
            </div></div>${exportBox}`;
        return;
    }

    const s = stDate || {};
    const deVerificat = Number(s.cereri_ore_in_asteptare || 0);
    const cotDeVerificat = Number(s.cotizatii_de_verificat || 0);
    const actualizat = s.generat_la
        ? new Date(s.generat_la).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
        : '';

    root.innerHTML = `
        <div class="section-header st-head">
            <div>
                <h2>Statistici</h2>
                <p class="section-subtitle">Situația asociației pe scurt${actualizat ? ` · actualizat la ${escapeHtml(actualizat)}` : ''}</p>
            </div>
            <button type="button" class="hk-link-btn" data-st="reincarca">↻ Reîncarcă</button>
        </div>

        <div class="st-kpis">
            ${stCard(stNr(s.elevi_total), 'elevi înscriși', { hint: `${stNr(s.elevi_activi_60z)} activi în ultimele 60 de zile` })}
            ${stCard(stNr(s.ore_luna_asta), 'ore luna asta', { hint: `${stNr(s.ore_totale)} ore aprobate în total` })}
            ${stCard(stNr(deVerificat), 'cereri de ore de verificat', { ton: deVerificat ? 'warn' : '', tab: 'volunteer-stats', hint: deVerificat ? 'Deschide Voluntari →' : 'Totul e la zi' })}
            ${stCard(stNr(cotDeVerificat), 'plăți de verificat', { ton: cotDeVerificat ? 'warn' : '', tab: 'payments', hint: `${stNr(s.cotizatie_restanta)} elevi cu cotizația restantă` })}
            ${stCard(stNr(s.pot_intra_hackathon), 'pot intra la hackathon', { hint: '90+ ore, din care 20 de voluntariat', tab: 'hackathon' })}
            ${stCard(stNr(s.gata_de_certificat), 'gata de certificat', { ton: Number(s.gata_de_certificat) ? 'ok' : '', hint: `${stNr(s.certificate_emise)} certificate emise`, tab: 'hackathon' })}
        </div>

        <div class="history-box st-section">
            <div class="box-header"><h3>Ore aprobate pe luni</h3></div>
            ${stGraficLuni(s.ore_pe_luni)}
            <p class="form-hint">Activități și voluntariat, după data la care au avut loc. Cererile fără dată nu apar aici.</p>
        </div>

        <div class="st-grid-2">
            <div class="history-box st-section">
                <div class="box-header"><h3>Unde sunt elevii pe parcurs</h3></div>
                ${stListaOrizontala(s.progres, 'eticheta', 'nr')}
            </div>
            <div class="history-box st-section">
                <div class="box-header"><h3>Elevi pe departamente</h3></div>
                ${stListaOrizontala(s.departamente, 'nume', 'nr')}
            </div>
        </div>

        <div class="history-box st-section">
            <div class="box-header"><h3>Istoric aprobări</h3></div>
            <p class="form-hint">Supabase notează singur cine a aprobat sau a respins ore, cotizații, hackathoane și certificate. Nu poate fi modificat din aplicație.</p>
            <input type="search" class="st-cauta" id="st-cauta" placeholder="Caută după email sau acțiune…" value="${escapeHtml(stFiltru)}">
            <div id="st-istoric-lista"></div>
        </div>

        ${exportBox}`;
    stRenderIstoric();
}

// ---------- Export CSV ----------
function stCsvCelula(v) {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`; // nu lăsa Excel să interpreteze formule
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function stDescarcaCsv(nume, coloane, randuri) {
    const linii = [coloane.map(c => stCsvCelula(c.titlu)).join(';')]
        .concat(randuri.map(r => coloane.map(c => stCsvCelula(c.val(r))).join(';')));
    // BOM + „;” ca Excel în română să deschidă corect diacriticele și coloanele.
    const blob = new Blob(['﻿' + linii.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${nume}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function stCitesteTot(tabel, ordine) {
    const toate = [];
    const pas = 1000;
    for (let offset = 0; ; offset += pas) {
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${tabel}?select=*&order=${ordine}&limit=${pas}&offset=${offset}`);
        const text = await res.text();
        if (!res.ok) {
            const err = new Error(text || `Eroare ${res.status}`);
            err.lipsa = stLipsa(res.status, text);
            throw err;
        }
        const rows = JSON.parse(text);
        toate.push(...rows);
        if (rows.length < pas) return toate;
    }
}

const ST_EXPORTURI = {
    voluntari: {
        tabel: 'Voluntari', ordine: 'NumeComplet.asc', fisier: 'voluntari-ausf',
        coloane: [
            { titlu: 'Nume', val: r => r.NumeComplet },
            { titlu: 'Email', val: r => r.Email },
            { titlu: 'Telefon', val: r => r.Telefon },
            { titlu: 'Departament', val: r => r.Departament },
            { titlu: 'Rang', val: r => r.Privilegii },
            { titlu: 'Disponibilitate', val: r => r.Disponibilitate },
            { titlu: 'Ore activități (aprobate)', val: r => r.OreVoluntariat || 0 },
            { titlu: 'Ore voluntariat (aprobate)', val: r => r.OreAprobateV2 || 0 },
            { titlu: 'Ore totale', val: r => Number(r.OreVoluntariat || 0) + Number(r.OreAprobateV2 || 0) },
            { titlu: 'Ore activități în așteptare', val: r => r.OreNeaprobate || 0 },
            { titlu: 'Ore voluntariat în așteptare', val: r => r.OreNeaprobateV2 || 0 }
        ]
    },
    participari: {
        tabel: 'Participari', ordine: 'id.desc', fisier: 'cereri-ore-ausf',
        coloane: [
            { titlu: 'Nume', val: r => stNumeDupaEmail(r.VolunteerEmail) },
            { titlu: 'Email', val: r => r.VolunteerEmail },
            { titlu: 'Activitate', val: r => r.ActivityName },
            { titlu: 'Data', val: r => r.DataActivitate },
            { titlu: 'Ore', val: r => r.Hours },
            { titlu: 'Status', val: r => ({ Approved: 'Aprobat', Declined: 'Respins', Pending: 'În așteptare' }[r.Status] || r.Status) },
            { titlu: 'Organizator', val: r => r.Organiser }
        ]
    },
    cotizatii: {
        tabel: 'Cotizatii', ordine: 'data_platii.desc', fisier: 'cotizatii-ausf',
        coloane: [
            { titlu: 'Nume', val: r => stNumeDupaEmail(r.email) },
            { titlu: 'Email', val: r => r.email },
            { titlu: 'Suma (lei)', val: r => r.suma },
            { titlu: 'Data plății', val: r => r.data_platii },
            { titlu: 'Perioada de la', val: r => r.perioada_start },
            { titlu: 'Luni', val: r => r.perioada_luni },
            { titlu: 'Status', val: r => ({ Confirmata: 'Confirmată', Respinsa: 'Respinsă', 'In verificare': 'În verificare' }[r.status] || r.status) },
            { titlu: 'Verificat de', val: r => r.verificat_de },
            { titlu: 'Motiv respingere', val: r => r.motiv_respingere },
            { titlu: 'Notă', val: r => r.nota }
        ]
    },
    istoric: {
        tabel: 'ausf_istoric', ordine: 'creat_la.desc', fisier: 'istoric-aprobari-ausf',
        coloane: [
            { titlu: 'Data și ora', val: r => new Date(r.creat_la).toLocaleString('ro-RO') },
            { titlu: 'Acțiune', val: r => r.actiune },
            { titlu: 'Persoana', val: r => stNumeDupaEmail(r.persoana) },
            { titlu: 'Email persoană', val: r => r.persoana },
            { titlu: 'Făcut de', val: r => r.autor },
            { titlu: 'Detalii', val: r => stDetaliiIstoric(r) }
        ]
    }
};

async function stExporta(cheie, btn) {
    const cfg = ST_EXPORTURI[cheie];
    if (!cfg) return;
    const textVechi = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = 'Se pregătește…'; }
    try {
        const randuri = await stCitesteTot(cfg.tabel, cfg.ordine);
        stDescarcaCsv(cfg.fisier, cfg.coloane, randuri);
    } catch (e) {
        console.error('Export:', e);
        alert(e.lipsa
            ? 'Tabelul pentru acest export nu există încă în Supabase (vezi ghidul).'
            : 'Exportul nu a mers. Verifică internetul și încearcă din nou.');
    } finally {
        if (btn) { btn.disabled = false; btn.textContent = textVechi; }
    }
}

// ---------- Pornire ----------
async function initStatistici() {
    if (typeof isOwner === 'undefined' || !isOwner) return;
    const panel = document.getElementById('statistici');
    if (!panel || panel.dataset.stInit) return;
    panel.dataset.stInit = '1';

    // Se încarcă prima dată când fondatorul deschide tab-ul.
    const tabBtn = document.querySelector('.tab-btn[data-tab="statistici"]');
    if (tabBtn) tabBtn.addEventListener('click', () => { if (!stIncarcat) stIncarcaTot(); });
    if (panel.classList.contains('active')) stIncarcaTot();

    let cautaTimer = null;
    panel.addEventListener('input', (e) => {
        if (e.target.id !== 'st-cauta') return;
        clearTimeout(cautaTimer);
        cautaTimer = setTimeout(async () => {
            stFiltru = e.target.value.trim();
            try { await stIncarcaIstoric(false); } catch (err) { console.error(err); }
            stRenderIstoric();
        }, 350);
    });

    panel.addEventListener('click', async (e) => {
        const tab = e.target.closest('[data-st-tab]');
        if (tab && typeof goToTab === 'function') { goToTab(tab.dataset.stTab); return; }

        const exp = e.target.closest('[data-st-export]');
        if (exp) { stExporta(exp.dataset.stExport, exp); return; }

        const act = e.target.closest('[data-st]');
        if (!act) return;
        if (act.dataset.st === 'reincarca') { stIncarcaTot(); return; }
        if (act.dataset.st === 'mai-multe') {
            act.disabled = true;
            try { await stIncarcaIstoric(true); } catch (err) { console.error(err); }
            stRenderIstoric();
        }
    });
}

// Pornește singur când js/cont.js marchează contul ca fondator (body.is-owner),
// fără să fie nevoie de modificări în restul aplicației.
(function () {
    const porneste = () => {
        if (document.body.classList.contains('is-owner')) initStatistici();
    };
    const start = () => {
        porneste();
        new MutationObserver(porneste).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
