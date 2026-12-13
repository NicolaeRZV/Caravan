// =====================================================================
//  Profilul unui elev, văzut de fondatori: ore, cotizație, checklist.
//  Și secțiunea „Checklist” din Statistici (cine cât a completat).
//  Checklistul îl văd și îl bifează doar elevii; fondatorii îl verifică aici.
// =====================================================================

function profilEsteElev(v) {
    const r = String((v && v.Privilegii) || '').trim().toLowerCase();
    return r !== 'owner' && r !== 'facilitator';
}

function profilElevi() {
    return (allVolunteers || []).filter(v => profilEsteElev(v) && String(v.Email || '').trim());
}

// Cât a bifat un elev din checklist: { gata, total, pct, sarcini: [{ nume, gata, jumatate }] }.
function profilChecklistElev(email) {
    const e = String(email || '').trim().toLowerCase();
    const items = checklistActivities || [];
    const sarcini = items.map(it => {
        const gata = (it.finishedList || []).some(x => x.toLowerCase() === e);
        const jumatate = !gata && it.required2 && (it.inProgressList || []).some(x => x.toLowerCase() === e);
        return { nume: it.name || '', gata, jumatate };
    });
    const gata = sarcini.filter(s => s.gata).length;
    const total = sarcini.length;
    return { gata, total, pct: total ? Math.round(gata / total * 100) : 0, sarcini };
}

function profilCotizatie(email) {
    if (typeof cotSituatie !== 'function' || typeof cotizatiiToate === 'undefined') return null;
    const e = String(email || '').trim().toLowerCase();
    const plati = (cotizatiiToate || []).filter(p => String(p.email || '').toLowerCase() === e);
    return cotSituatie(plati);
}

function profilBara(pct, cls = '') {
    return `<span class="pe-bara ${cls}"><span style="width:${Math.max(0, Math.min(100, pct))}%"></span></span>`;
}

function deschideProfilElev(email) {
    if (!isOwner) return;
    const e = String(email || '').trim().toLowerCase();
    const v = (allVolunteers || []).find(x => String(x.Email || '').trim().toLowerCase() === e);
    const host = document.getElementById('profil-elev-continut');
    const modal = document.getElementById('profil-elev-modal');
    if (!v || !host || !modal) return;

    const act = Number(v.OreVoluntariat || 0);
    const vol = Number(v.OreAprobateV2 || 0);
    const total = act + vol;
    const asteptare = Number(v.OreNeaprobate || 0) + Number(v.OreNeaprobateV2 || 0);

    const s = profilCotizatie(e);
    const cotHtml = !s
        ? '<span class="pe-gol">Cotizațiile nu sunt disponibile.</span>'
        : `<span class="cot-badge cot-badge--${s.tip === 'lazi' ? 'ok' : s.tip === 'restant' ? 'bad' : 'pending'}">${escapeHtml(cotSituatieText(s))}</span>${s.inVerificare ? '<div class="pe-mic">Are o plată în verificare.</div>' : ''}`;

    const ck = profilChecklistElev(e);
    const ckLista = ck.sarcini.map(x => `
        <li class="pe-sarcina${x.gata ? ' pe-sarcina--gata' : x.jumatate ? ' pe-sarcina--jum' : ''}">
            <span class="pe-sarcina-semn">${x.gata ? '✓' : x.jumatate ? '½' : ''}</span>
            <span>${escapeHtml(x.nume)}</span>
        </li>`).join('');

    host.innerHTML = `
        <div class="pe-cap">
            <div class="pe-avatar">${escapeHtml(getInitials(v.NumeComplet || v.Email))}</div>
            <div>
                <h2 class="pe-nume">${escapeHtml(v.NumeComplet || v.Email)}</h2>
                <div class="pe-mic">${escapeHtml(v.Email || '')}${v.Telefon ? ` · ${escapeHtml(v.Telefon)}` : ''}</div>
            </div>
        </div>

        <section class="pe-sectiune">
            <h3>⏱️ Ore</h3>
            <div class="pe-total"><strong>${formatHours(total)}</strong> / 120 ore aprobate ${profilBara(total / 120 * 100)}</div>
            <div class="pe-rand"><span>Activități</span><span>${formatHours(act)} / 100</span></div>
            <div class="pe-rand"><span>Voluntariat</span><span>${formatHours(vol)} / 20</span></div>
            <div class="pe-rand"><span>În așteptare</span><span>${formatHours(asteptare)}</span></div>
        </section>

        <section class="pe-sectiune">
            <h3>💳 Cotizație</h3>
            ${cotHtml}
        </section>

        <section class="pe-sectiune">
            <h3>✅ Checklist</h3>
            <div class="pe-total"><strong>${ck.pct}%</strong> completat · ${ck.gata} din ${ck.total} ${profilBara(ck.pct)}</div>
            ${ck.total ? `<ul class="pe-sarcini">${ckLista}</ul>` : '<span class="pe-gol">Checklistul e gol.</span>'}
        </section>`;
    modal.classList.add('active');
}

function inchideProfilElev() {
    document.getElementById('profil-elev-modal')?.classList.remove('active');
}

// Secțiunea „Checklist” din Statistici.
function profilChecklistStatsHtml() {
    const elevi = profilElevi();
    const items = checklistActivities || [];
    const formular = `
        <form id="checklist-form" class="pe-form">
            <label for="checklist-name">Adaugă o sarcină în checklist</label>
            <div class="volunteer-rank-add-row">
                <input type="text" id="checklist-name" placeholder="ex.: Știu să acord primul ajutor" required>
                <button type="submit" class="volunteer-rank-add-btn">Adaugă</button>
            </div>
        </form>`;

    if (!ownerVolunteersReady) {
        return `<div class="history-box st-section"><div class="box-header"><h3>Checklist</h3></div><div class="vol-history-empty">Se încarcă…</div>${formular}</div>`;
    }

    const randuri = elevi.map(v => ({ v, ck: profilChecklistElev(v.Email) }))
        .sort((a, b) => b.ck.pct - a.ck.pct || String(a.v.NumeComplet || '').localeCompare(String(b.v.NumeComplet || ''), 'ro'));
    const n = randuri.length;
    const media = n ? Math.round(randuri.reduce((s, r) => s + r.ck.pct, 0) / n) : 0;
    const complet = randuri.filter(r => r.ck.total && r.ck.gata === r.ck.total).length;
    const peste = randuri.filter(r => r.ck.pct >= 50).length;
    const zero = randuri.filter(r => r.ck.gata === 0).length;

    const sarcini = items.map(it => ({ nume: it.name || '', nr: it.finishedCount || 0 }));

    return `
        <div class="history-box st-section">
            <div class="box-header"><h3>Checklist</h3></div>
            <p class="form-hint">Checklistul îl bifează doar elevii. Apasă pe un elev ca să-i vezi profilul (ore, cotizație, checklist).</p>
            <div class="pe-cifre">
                <div><strong>${media}%</strong><span>media elevilor</span></div>
                <div><strong>${complet}</strong><span>au completat tot</span></div>
                <div><strong>${peste}</strong><span>peste jumătate</span></div>
                <div><strong>${zero}</strong><span>n-au bifat nimic</span></div>
            </div>
            ${n ? `<ul class="pe-elevi">${randuri.map(r => `
                <li><button type="button" class="pe-elev" data-profil-elev="${escapeHtml(String(r.v.Email || '').toLowerCase())}">
                    <span class="pe-elev-nume">${escapeHtml(r.v.NumeComplet || r.v.Email)}</span>
                    ${profilBara(r.ck.pct)}
                    <span class="pe-elev-pct">${r.ck.pct}%</span>
                </button></li>`).join('')}</ul>` : '<div class="vol-history-empty">Nu există elevi încă.</div>'}
            <details class="pe-detalii">
                <summary>Pe sarcini: câți elevi au terminat fiecare</summary>
                ${stListaOrizontala(sarcini, 'nume', 'nr')}
            </details>
            ${formular}
        </div>`;
}

document.addEventListener('click', (e) => {
    const deschide = e.target.closest('[data-profil-elev]');
    if (deschide) {
        e.preventDefault();
        deschideProfilElev(deschide.dataset.profilElev);
        return;
    }
    if (e.target.closest('[data-profil-elev-inchide]') || e.target.id === 'profil-elev-modal') {
        inchideProfilElev();
    }
});

document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') inchideProfilElev();
});

document.addEventListener('submit', (e) => {
    if (e.target && e.target.id === 'checklist-form') {
        e.preventDefault();
        addChecklistActivity();
    }
});
