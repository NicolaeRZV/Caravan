const ST_PAGINA_ISTORIC = 5;

let stDate = null;
let stIstoric = [];
let stIstoricGata = false;
let stIndisponibil = false;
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
    let q = `ausf_istoric?select=*&order=creat_la.desc,id.desc&limit=${ST_PAGINA_ISTORIC}&offset=${offset}`;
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
        await Promise.all([stIncarcaStatistici(), loadChecklistFromSupabase(), hkIncarca()]);
        hkRenderFondatori();
        if (!stIndisponibil) await stIncarcaIstoric(false);
        stIncarcat = true;
    } catch (e) {
        console.error('Statistici:', e);
        root.innerHTML = `<div class="vol-history-empty">Nu am putut încărca statisticile. Încearcă din nou mai târziu.</div>`;
        return;
    }
    stRender();
}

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
    return ST_STATUS_RO[v] || String(etichetaRang(v));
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
        box.innerHTML = `<div class="vol-history-empty">${stFiltru ? 'Nimic găsit pentru această căutare.' : 'Istoric gol.'}</div>`;
        return;
    }
    const dataScurta = new Intl.DateTimeFormat('ro-RO', { day: 'numeric', month: 'short' });
    const dataCompleta = new Intl.DateTimeFormat('ro-RO', {
        dateStyle: 'medium', timeStyle: 'short'
    });
    box.innerHTML = `<ul class="st-istoric-randuri">${stIstoric.map(r => {
        const data = new Date(r.creat_la);
        const autor = r.autor === 'sistem' ? 'Sistem' : stNumeDupaEmail(r.autor) || '—';
        const detalii = stDetaliiIstoric(r);
        return `<li>
            <details class="st-istoric-rand">
                <summary>
                    <span class="st-istoric-actiune st-istoric-actiune--${stTonActiune(r.actiune)}">${escapeHtml(r.actiune)}</span>
                    <span class="st-istoric-persoana">${escapeHtml(stNumeDupaEmail(r.persoana) || '—')}</span>
                    <time datetime="${escapeHtml(r.creat_la)}">${escapeHtml(dataScurta.format(data))}</time>
                    <span class="st-istoric-sageata" aria-hidden="true"></span>
                </summary>
                <div class="st-istoric-detalii">
                    ${detalii ? `<p>${escapeHtml(detalii)}</p>` : ''}
                    <p>${escapeHtml(autor)} · ${escapeHtml(dataCompleta.format(data))}</p>
                </div>
            </details>
        </li>`;
    }).join('')}</ul>
    ${stIstoricGata ? '' : '<button type="button" class="hk-link-btn st-mai-multe" data-st="mai-multe">Arată mai multe</button>'}`;
}

function stRender() {
    const root = document.getElementById('st-root');
    if (!root) return;

    const exportBox = `
        <details class="st-csv">
            <summary>Exporturi CSV</summary>
            <div class="st-export">
                <button type="button" class="add-btn" data-st-export="voluntari">Voluntari și ore</button>
                <button type="button" class="add-btn" data-st-export="participari">Toate cererile de ore</button>
                <button type="button" class="add-btn" data-st-export="cotizatii">Cotizații</button>
                <button type="button" class="add-btn" data-st-export="istoric">Istoric aprobări</button>
            </div>
        </details>`;
    const excel = '<button class="add-btn" type="button" data-st="excel">Export Excel</button>';

    if (stIndisponibil) {
        root.innerHTML = `
            <div class="hk-hero"><div>
                <div class="hk-hero-title">Statisticile nu sunt încă activate</div>
            </div></div>${excel}${exportBox}`;
        return;
    }

    const s = stDate || {};
    const eticheta = (n, singular, plural) => Number(n) === 1 ? singular : plural;
    const eligibili = profilElevi().filter(v => {
        const email = v.Email.trim().toLowerCase();
        return !hkFinalizatElev(email) && getHackathonEligibility(
            v.OreVoluntariat, v.OreAprobateV2, profilChecklistElev(email).complet
        ).ok;
    }).length;
    const deVerificat = Number(s.cereri_ore_in_asteptare || 0);
    const restanti = cotizatiiOwnerIncarcate ? profilElevi().filter(v => {
        const plati = cotizatiiToate.filter(p => cotEmail(p.email) === cotEmail(v.Email));
        return cotSituatie(plati).tip !== 'lazi';
    }).length : null;
    const cotDeVerificat = Number(s.cotizatii_de_verificat || 0);
    const actualizat = s.generat_la
        ? new Date(s.generat_la).toLocaleTimeString('ro-RO', { hour: '2-digit', minute: '2-digit' })
        : '';

    root.innerHTML = `
        <div class="section-header st-head">
            ${excel}
            <span class="st-ora">${actualizat ? 'Actualizat la ' + escapeHtml(actualizat) : ''}</span>
            <button type="button" class="hk-link-btn" data-st="reincarca">Reîncarcă</button>
        </div>

        <div class="st-kpis">
            ${stCard(stNr(s.elevi_total), eticheta(s.elevi_total, 'elev înscris', 'elevi înscriși'), { hint: `Activi în 60 de zile · ${stNr(s.elevi_activi_60z)}` })}
            ${stCard(stNr(s.ore_luna_asta), eticheta(s.ore_luna_asta, 'oră aprobată luna aceasta', 'ore aprobate luna aceasta'), { hint: `${stNr(s.ore_totale)} ore aprobate în total` })}
            ${stCard(stNr(deVerificat), eticheta(deVerificat, 'cerere de ore în așteptare', 'cereri de ore în așteptare'), { ton: deVerificat ? 'warn' : '', tab: 'volunteer-stats' })}
            ${stCard(stNr(cotDeVerificat), eticheta(cotDeVerificat, 'plată de verificat', 'plăți de verificat'), { ton: cotDeVerificat ? 'warn' : '', tab: 'payments', hint: `Elevi restanți · ${restanti === null ? '—' : stNr(restanti)}` })}
            ${stCard(ownerVolunteersReady && !hkIndisponibil && checklistActivities.length ? stNr(eligibili) : '—', eticheta(eligibili, 'eligibil pentru hackathon', 'eligibili pentru hackathon'), { hint: hkConditiiInscriere(), tab: 'hackathon' })}
            ${stCard(stNr(s.gata_de_certificat), eticheta(s.gata_de_certificat, 'elev gata de certificat', 'elevi gata de certificat'), { hint: `Certificate emise · ${stNr(s.certificate_emise)}`, tab: 'hackathon' })}
            ${profilChecklistStatsHtml()}
        </div>

        <div class="history-box st-section">
            <div class="box-header"><h3>Ore aprobate pe luni</h3></div>
            ${stGraficLuni(s.ore_pe_luni)}
            <p class="form-hint">După data activității, doar cereri datate.</p>
        </div>

        <div class="st-grid-2">
            <div class="history-box st-section">
                <div class="box-header"><h3>Elevi după numărul de ore</h3></div>
                ${stListaOrizontala(s.progres, 'eticheta', 'nr')}
            </div>
            <div class="history-box st-section">
                <div class="box-header"><h3>Facilitatori pe departamente</h3></div>
                ${ownerVolunteersReady
                    ? stListaOrizontala(facilitatorsByDepartment(allVolunteers), 'dep', 'nr')
                    : '<div class="vol-history-empty">Se încarcă…</div>'}
            </div>
        </div>


        <section class="history-box st-section st-istoric" aria-labelledby="st-istoric-titlu">
            <div class="st-istoric-cap">
                <h3 id="st-istoric-titlu">Istoric aprobări</h3>
                <input type="search" class="st-cauta" id="st-cauta" aria-label="Caută în istoric" placeholder="Email sau acțiune" value="${escapeHtml(stFiltru)}">
            </div>
            <div id="st-istoric-lista"></div>
        </section>

        ${exportBox}`;
    stRenderIstoric();
}

function stCsvCelula(v) {
    if (v === null || v === undefined) return '';
    let s = typeof v === 'object' ? JSON.stringify(v) : String(v);
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function stDescarcaCsv(nume, coloane, randuri) {
    const linii = [coloane.map(c => stCsvCelula(c.titlu)).join(';')]
        .concat(randuri.map(r => coloane.map(c => stCsvCelula(c.val(r))).join(';')));
    const blob = new Blob(['﻿' + linii.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    stDescarcaFisier(blob, nume + '-' + ziuaDeAzi() + '.csv');
}

function stDescarcaFisier(blob, fisier) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = typeof configuratieDemo === 'undefined' ? fisier : 'DEMO-' + fisier;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function stCitesteTot(tabel, ordine) {
    const toate = [];
    const pas = 1000;
    while (true) {
        const offset = toate.length;
        const res = await supaFetch(`${SUPABASE_URL}/rest/v1/${tabel}?select=*&order=${ordine}&limit=${pas}&offset=${offset}`, { headers: { Prefer: 'count=exact' } });
        const text = await res.text();
        if (!res.ok) {
            const err = new Error(text || `Eroare ${res.status}`);
            err.lipsa = stLipsa(res.status, text);
            throw err;
        }
        const rows = JSON.parse(text);
        toate.push(...rows);
        const count = res.headers.get('Content-Range')?.split('/')[1];
        if (count && count !== '*' && toate.length >= Number(count)) return toate;
        if (!rows.length) return toate;
    }
}

const ST_EXPORTURI = {
    voluntari: {
        tabel: 'Voluntari', ordine: 'NumeComplet.asc,id.asc', fisier: 'voluntari-ausf',
        coloane: [
            { titlu: 'Nume', val: r => r.NumeComplet },
            { titlu: 'Email', val: r => r.Email },
            { titlu: 'Telefon', val: r => r.Telefon },
            { titlu: 'Departamente', val: r => persoanaAreDepartament(r.Privilegii) ? r.Departament : '' },
            { titlu: 'Șef pe', val: r => persoanaAreDepartament(r.Privilegii) ? r.DepartamenteSef : '' },
            { titlu: 'Rang', val: r => etichetaRang(r.Privilegii) },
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
        tabel: 'Cotizatii', ordine: 'data_platii.desc,id.desc', fisier: 'cotizatii-ausf',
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
        tabel: 'ausf_istoric', ordine: 'creat_la.desc,id.desc', fisier: 'istoric-aprobari-ausf',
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

async function initStatistici() {
    if (typeof isOwner === 'undefined' || !isOwner) return;
    const panel = document.getElementById('statistici');
    if (!panel || panel.dataset.stInit) return;
    panel.dataset.stInit = '1';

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
        if (act.dataset.st === 'excel') { await exportaExcel(act); return; }
        if (act.dataset.st === 'reincarca') { stIncarcaTot(); return; }
        if (act.dataset.st === 'mai-multe') {
            act.disabled = true;
            const index = stIstoric.length;
            try {
                await stIncarcaIstoric(true);
                stRenderIstoric();
                const randuri = panel.querySelectorAll('.st-istoric-rand summary');
                (randuri[index] || randuri[index - 1])?.focus({ preventScroll: true });
            } catch (err) {
                console.error(err);
                act.disabled = false;
            }
        }
    });
}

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
