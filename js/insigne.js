const INSIGNE_ORE = [
    { ore: 10, icon: '🌱', nume: 'Primii pași' },
    { ore: 25, icon: '🔥', nume: 'Prins în joc' },
    { ore: 50, icon: '⭐', nume: '50 de ore' },
    { ore: 90, icon: '🚀', nume: 'Zona de hackathon' },
    { ore: 120, icon: '🏆', nume: 'Obiectivul de 120' },
    { ore: 150, icon: '💪', nume: 'Mai departe' },
    { ore: 200, icon: '💎', nume: '200 de ore' },
    { ore: 250, icon: '🌟', nume: '250 de ore' },
    { ore: 300, icon: '👑', nume: 'Veteran AUSF' }
];

function insigneDeOre(total) {
    const lista = INSIGNE_ORE.slice();
    const pana = Math.max(400, Math.ceil((total + 1) / 100) * 100 + 100);
    for (let o = 400; o <= pana; o += 100) {
        lista.push({ ore: o, icon: '👑', nume: `${o} de ore` });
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
        { icon: '🤝', nume: 'Primul voluntariat', castigat: vol > 0, lipsa: 'Fă primele ore de voluntariat' },
        { icon: '💛', nume: 'Voluntariat complet', castigat: vol >= 20, lipsa: `Mai ai ${formatHours(Math.max(0, 20 - vol))} ore de voluntariat` },
        { icon: '🧠', nume: 'Hackathon terminat', castigat: hk >= 20,
          lipsa: total >= 90 && vol >= 20 ? 'Poți intra la următoarea sesiune' : 'De la 90 de ore, din care 20 de voluntariat' },
        { icon: '🎓', nume: 'Certificat', castigat: !!cert, lipsa: 'La 120 de ore (100 activități + 20 voluntariat)' }
    ];
    if (isFacilitator) {
        for (let i = speciale.length - 1; i >= 0; i--) {
            if (!speciale[i].castigat && /Hackathon|Certificat/.test(speciale[i].nume)) speciale.splice(i, 1);
        }
        speciale.unshift({ icon: '🧑‍🏫', nume: 'Facilitator', castigat: true, lipsa: '' });
    }

    const deOre = insigneDeOre(total);
    const castigateOre = deOre.filter(b => total >= b.ore);
    const urmatoare = deOre.filter(b => total < b.ore).slice(0, 2);

    const tile = (b, castigat, sub) => `
        <div class="insigna${castigat ? ' insigna--ok' : ''}" title="${escapeHtml(b.nume)}">
            <div class="insigna-icon" aria-hidden="true">${castigat ? b.icon : '🔒'}</div>
            <div class="insigna-nume">${escapeHtml(b.nume)}</div>
            <div class="insigna-sub">${escapeHtml(sub)}</div>
        </div>`;

    const tiles = [
        ...castigateOre.map(b => tile(b, true, `${b.ore} ore`)),
        ...speciale.filter(b => b.castigat).map(b => tile(b, true, 'câștigată')),
        ...urmatoare.map(b => tile(b, false, `mai ai ${formatHours(b.ore - total)} ore`)),
        ...speciale.filter(b => !b.castigat).map(b => tile(b, false, b.lipsa))
    ];
    const nr = castigateOre.length + speciale.filter(b => b.castigat).length;

    host.innerHTML = `
        <div class="insigne-cap">
            <h3>🏅 Insignele mele</h3>
            <span class="insigne-nr">${nr} ${nr === 1 ? 'câștigată' : 'câștigate'}</span>
        </div>
        <p class="insigne-nota">Orele nu se opresc la 120: poți rămâne în asociație cât vrei, iar insignele continuă.</p>
        <div class="insigne-grila">${tiles.join('')}</div>`;
}
window.renderInsigne = renderInsigne;
