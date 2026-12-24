const INSIGNE_ORE = [
    { ore: 10, icon: '', nume: 'Primii pași' },
    { ore: 25, icon: '', nume: 'Prins în joc' },
    { ore: 50, icon: '', nume: '50 de ore' },
    { ore: 90, icon: '', nume: '90 de ore aprobate' },
    { ore: 120, icon: '', nume: 'Obiectivul de 120' },
    { ore: 150, icon: '', nume: 'Mai departe' },
    { ore: 200, icon: '', nume: '200 de ore' },
    { ore: 250, icon: '', nume: '250 de ore' },
    { ore: 300, icon: '', nume: 'Veteran AUSF' }
];

function insigneDeOre(total) {
    const lista = INSIGNE_ORE.slice();
    const pana = Math.max(400, Math.ceil((total + 1) / 100) * 100 + 100);
    for (let o = 400; o <= pana; o += 100) {
        lista.push({ ore: o, icon: '', nume: `${o} de ore` });
    }
    return lista;
}

function renderInsigne() {
    const host = document.getElementById('insigne');
    if (!host) return;
    if (isOwner) { host.innerHTML = ''; return; }

    const act = Math.max(0, Number(currentVolunteerHoursApproved || 0));
    const vol = Math.max(0, Number(currentVolunteerHoursApprovedV2 || 0));
    const total = act + vol;
    const hk = typeof hackathonOreMele !== 'undefined' ? Number(hackathonOreMele || 0) : 0;
    const cert = typeof certificatulMeu !== 'undefined' ? certificatulMeu : null;

    const speciale = [
        { icon: iconita('inima', 'iconita--mare'), nume: 'Primul voluntariat', castigat: vol > 0, lipsa: 'Fă primele ore de voluntariat' },
        { icon: '20', nume: 'Voluntariat complet', castigat: vol >= 20, lipsa: `Mai ai ${formatHours(Math.max(0, 20 - vol))} ore de voluntariat` },
        { icon: iconita('steag', 'iconita--mare'), nume: 'Hackathon terminat', castigat: hk >= JOURNEY_HACKATHON_MIN_HOURS,
          lipsa: getHackathonEligibility(act, vol).ok ? 'Poți intra la următoarea sesiune' : hkConditiiInscriere() },
        { icon: iconita('diploma', 'iconita--mare'), nume: 'Certificat', castigat: !!cert, lipsa: '120 de ore aprobate, Hackathon finalizat și checklist complet' }
    ];
    if (isFacilitator) {
        for (let i = speciale.length - 1; i >= 0; i--) {
            if (!speciale[i].castigat && /Hackathon|Certificat/.test(speciale[i].nume)) speciale.splice(i, 1);
        }
        speciale.unshift({ icon: iconita('persoana', 'iconita--mare'), nume: 'Facilitator', castigat: true, lipsa: '' });
    }

    const deOre = insigneDeOre(total);
    const castigate = [
        ...deOre.filter(b => total >= b.ore).map(b => ({ icon: String(b.ore), nume: b.nume })),
        ...speciale.filter(b => b.castigat)
    ];
    const urm = deOre.find(b => total >= 0 && total < b.ore);
    const prev = deOre.filter(b => total >= b.ore).pop();
    const de = prev ? prev.ore : 0;
    const pct = urm ? Math.max(0, Math.min(100, ((total - de) / (urm.ore - de)) * 100)) : 100;

    const rand = castigate.length
        ? `<div class="insigne-rand">${castigate.map(b => `
            <div class="insigna-mica" title="${escapeHtml(b.nume)}">
                <span class="insigna-mica-icon" aria-hidden="true">${b.icon}</span>
                <span class="insigna-mica-nume">${escapeHtml(b.nume)}</span>
            </div>`).join('')}</div>`
        : '<p class="insigne-gol">Prima insignă vine la 10 ore.</p>';

    const urmatoare = urm ? `
        <div class="insigne-urm">
            <div class="insigne-urm-text"><span>Următoarea: <strong>${escapeHtml(urm.nume)}</strong></span><span>mai ai ${formatHours(urm.ore - total)} ore</span></div>
            <div class="insigne-urm-bara"><i style="width:${pct.toFixed(1)}%"></i></div>
        </div>` : '';

    const deschis = host.querySelector('details')?.open;
    host.innerHTML = `
        <details class="sectiune-pliabila"${deschis ? ' open' : ''}>
            <summary>Insignele mele (${castigate.length})</summary>
            ${rand}
            ${urmatoare}
        </details>`;
}
window.renderInsigne = renderInsigne;
