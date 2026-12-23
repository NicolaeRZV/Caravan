// ExcelJS se încarcă local doar la prima descărcare.
async function incarcaExcel() {
    if (window.ExcelJS) return;
    await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'vendor/exceljs/exceljs.min.js';
        script.onload = resolve;
        script.onerror = reject;
        document.head.appendChild(script);
    });
}

const dataExcelRO = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
});

function dataExcel(valoare) {
    if (!valoare) return null;
    const zi = String(valoare);
    if (/^\d{4}-\d{2}-\d{2}$/.test(zi)) return zi;
    const data = new Date(zi);
    return Number.isNaN(data.getTime()) ? null : dataExcelRO.format(data);
}

function foaieExcel(registru, nume, antet, randuri) {
    const foaie = registru.addWorksheet(nume, { views: [{ state: 'frozen', ySplit: 1, xSplit: 1 }] });
    foaie.columns = antet.map(titlu => ({
        header: titlu, width: Math.max(titlu.length + 6, /nume|email|activitate|autor|detalii|text|motiv|sarcin/i.test(titlu) ? 34 : 18)
    }));
    foaie.addRows(randuri);
    foaie.autoFilter = { from: { row: 1, column: 1 }, to: { row: randuri.length + 1, column: antet.length } };
    foaie.eachRow((rand, nr) => {
        rand.alignment = { vertical: 'middle', wrapText: true };
        if (nr === 1) {
            rand.height = 30;
            rand.font = { bold: true, color: { argb: 'FFFFFFFF' } };
            rand.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF07473B' } };
        }
    });
}

function registruAsociatie(date, lipsa) {
    const registru = new ExcelJS.Workbook();
    const luni = new Map();
    const foi = [];
    const activitati = new Map(date.Activitati.map(a => [a.id, a]));
    const sesiuni = new Map(date.hackathoane.map(h => [h.id, h.nume]));

    function lunar(nume, tabel, camp, antet, valori, numara) {
        if (lipsa.includes(tabel)) return;
        const randuri = date[tabel].map(r => {
            const zi = dataExcel(r[camp]);
            const luna = zi ? zi.slice(0, 7) : 'Fără dată';
            if (!luni.has(luna)) luni.set(luna, { activitati: 0, ore: 0, lei: 0, certificate: 0 });
            if (numara) numara(luni.get(luna), r);
            return [luna, zi, ...valori(r)];
        });
        randuri.sort((a, b) => String(a[1] || 'Z').localeCompare(b[1] || 'Z'));
        foi.push([nume, ['Luna', 'Data', ...antet], randuri]);
    }

    lunar('Activități', 'Activitati', 'Data',
        ['ID', 'Activitate', 'Departament', 'Interval', 'Loc', 'Ore', 'Organizatori', 'Responsabil', 'Participanți', 'Sarcină', 'Descriere'],
        r => [r.id, r.Nume, r.Departament, r['Ora Organizarii'], r.Locatie, r.Ore, r.Organizatori, r.Responsabil, r.Participanti, r.SpecialChecklistName, r.Descriere],
        luna => luna.activitati++);

    for (const r of date.Participari) r.DataActivitate ||= activitati.get(r.ActivityId)?.Data;
    const cereri = ST_EXPORTURI.participari.coloane.filter(c => c.titlu !== 'Data');
    lunar('Cereri de ore', 'Participari', 'DataActivitate',
        [...cereri.map(c => c.titlu), 'Prezență', 'ID activitate'],
        r => [...cereri.map(c => c.val(r)), r[PARTICIPATION_ORGANISER_APPROVED_COLUMN_PRIMARY], r.ActivityId],
        (luna, r) => { if (r.Status === 'Approved') luna.ore += Number(r.Hours || 0); });

    const plati = ST_EXPORTURI.cotizatii.coloane.filter(c => c.titlu !== 'Data plății');
    lunar('Cotizații', 'Cotizatii', 'data_platii', plati.map(c => c.titlu), r => plati.map(c => c.val(r)),
        (luna, r) => { if (r.status === 'Confirmata') luna.lei += Number(r.suma || 0); });
    const istoric = ST_EXPORTURI.istoric.coloane.slice(1);
    lunar('Istoric aprobări', 'ausf_istoric', 'creat_la', istoric.map(c => c.titlu), r => istoric.map(c => c.val(r)));
    lunar('Hackathoane', 'hackathoane', 'data_start', ['ID', 'Nume', 'Sfârșit', 'Sezon', 'Înscrieri deschise'],
        r => [r.id, r.nume, r.data_sfarsit, r.sezon, r.inscrieri_deschise]);
    lunar('Înscrieri hackathon', 'hackathon_inscrieri', 'creat_la',
        ['Sesiune', 'Nume', 'Email', 'Stare', 'Ore aprobate', 'Finalizat la'],
        r => [sesiuni.get(r.hackathon_id) || r.hackathon_id, r.nume, r.email, r.status, r.ore_aprobate, dataExcel(r.finalizat_la)]);
    lunar('Certificate', 'certificate', 'data_emiterii', ['Nume', 'Email', 'Cod', 'Ore totale', 'Emis de'],
        r => [r.nume, r.email, r.cod, r.ore_total, r.emis_de], luna => luna.certificate++);
    lunar('Feedback', 'feedback', 'creat_la', ['Activitate', 'Email', 'Notă activitate', 'Notă echipă', 'Sugestii'],
        r => [activitati.get(r.activitate_id)?.Nume || r.activitate_id, r.email, r.nota_activitate, r.nota_echipa, r.ce_ai_schimba]);
    lunar('Anunțuri', 'anunturi', 'creat_la', ['Autor', 'Text', 'Până la'], r => [r.autor, r.text, r.pana_la]);

    const rezumat = Array.from(luni.keys()).sort().map(luna => {
        const r = luni.get(luna);
        return [luna, r.activitati, r.ore, r.lei, lipsa.includes('certificate') ? null : r.certificate];
    });
    foaieExcel(registru, 'Rezumat lunar', ['Luna', 'Activități', 'Ore aprobate din cereri', 'Cotizații confirmate (lei)', 'Certificate emise'], rezumat);
    for (const foaie of foi) foaieExcel(registru, ...foaie);

    const persoane = ST_EXPORTURI.voluntari.coloane;
    foaieExcel(registru, 'Voluntari la zi', persoane.map(c => c.titlu), date.Voluntari.map(r => persoane.map(c => c.val(r))));
    const sarcini = date.ChecklistACTIVITYS.map(r => ({
        nume: r[CHECKLIST_NAME_COLUMN],
        gata: new Set(String(r[CHECKLIST_FINISHED_COLUMN] || '').toLowerCase().split(',').map(e => e.trim())),
        partial: new Set(String(r[CHECKLIST_IN_PROGRESS_COLUMN] || '').toLowerCase().split(',').map(e => e.trim())),
        dubla: r[CHECKLIST_REQUIRED_2_COLUMN]
    }));
    const elevi = date.Voluntari.filter(v => profilEsteElev(v) && v.Email?.trim());
    const progres = elevi.map(v => {
        const email = v.Email.trim().toLowerCase();
        const stari = sarcini.map(s => s.gata.has(email) ? 'Da' : s.dubla && s.partial.has(email) ? '½' : 'Nu');
        return [v.NumeComplet, v.Email, stari.filter(stare => stare === 'Da').length, sarcini.length, ...stari];
    });
    foaieExcel(registru, 'Checklist la zi', ['Nume', 'Email', 'Bifate', 'Total', ...sarcini.map(s => s.nume || 'Sarcină')], progres);
    if (lipsa.length) foaieExcel(registru, 'Date indisponibile', ['Tabel indisponibil'], lipsa.map(t => [t]));
    return registru;
}

async function exportaExcel(buton) {
    if (!isOwner || buton.disabled) return;
    const text = buton.textContent;
    buton.disabled = true;
    buton.textContent = 'Se pregătește…';
    try {
        await incarcaExcel();
        const date = {};
        const lipsa = [];
        const obligatorii = ['Voluntari', 'ChecklistACTIVITYS', 'Activitati', 'Participari', 'Cotizatii'];
        const optionale = ['hackathoane', 'hackathon_inscrieri', 'certificate', 'ausf_istoric', 'feedback', 'anunturi'];
        await Promise.all([...obligatorii, ...optionale].map(async tabel => {
            try {
                date[tabel] = await stCitesteTot(tabel, 'id.asc');
            } catch (err) {
                if (!err.lipsa || obligatorii.includes(tabel)) throw err;
                date[tabel] = [];
                lipsa.push(tabel);
            }
        }));
        const registru = registruAsociatie(date, lipsa);
        const continut = await registru.xlsx.writeBuffer();
        const fisier = new Blob([continut], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        stDescarcaFisier(fisier, 'Caravan-' + ziuaDeAzi() + '.xlsx');
    } catch (err) {
        console.error('Export Excel:', err);
        alert('Exportul Excel a eșuat. Reîncearcă.');
    } finally {
        buton.disabled = false;
        buton.textContent = text;
    }
}
