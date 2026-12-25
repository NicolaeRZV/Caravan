// Acest fișier înlocuiește clientul Supabase exclusiv în cadrul izolat din demo.html.
const SUPABASE_URL = 'https://demo.invalid';
function memorieDemo() {
    const valori = new Map();
    return {getItem: k => valori.get(k) ?? null, setItem: (k,v) => valori.set(k,String(v)), removeItem: k => valori.delete(k)};
}
const localStorage = memorieDemo(), sessionStorage = memorieDemo();
const showLoading = () => {}, hideLoading = () => {};
const demo = (() => {
    const azi = new Date();
    const format = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    const zi = n => format(new Date(azi.getFullYear(),azi.getMonth(),azi.getDate()+n));
    const luna = n => format(new Date(azi.getFullYear(),azi.getMonth()+n,1));
    const acum = minute => new Date(+azi - minute*60000).toISOString();
    const db = {Voluntari:[], Activitati:[], Participari:[], Cotizatii:[], feedback:[], hackathon_inscrieri:[],
        certificate:[], ausf_istoric:[], notificari_setari:[], notificari:[], anunturi:[], notite:[]};
    function adauga(tabel, date) {
        const randuri = db[tabel];
        const rand = {id:(randuri.at(-1)?.id || 0)+1,creat_la:acum(0),...date};
        randuri.push(rand);
        return rand;
    }
    const departamente = ['DIY','Fun','STEAM','Activism civic','Book Club','Cooking'];
    const prenume = 'Mara Vlad Sofia Luca Irina Ștefan Daria Tudor Ilinca Rareș Ana David Bianca Radu Teodora Matei Ioana Victor Elena Andrei Sonia Mihai Clara Paul'.split(' ');
    const familii = 'Rusu Stan Avram Ionescu Dobre Munteanu Lupu Popa Marin Georgescu Oprea Ene Stoica Cristea Neagu Preda Pavel Șerban Stancu Barbu Popescu'.split(' ');
    function persoana(NumeComplet, Privilegii, Departament='', sef=false) {
        return adauga('Voluntari',{NumeComplet,Privilegii,Departament,DepartamenteSef:sef?Departament:'',
            Telefon:'07•• ••• '+String(db.Voluntari.length+101),Email:'profil'+(db.Voluntari.length+1)+'@example.invalid',Disponibilitate:'După-amiaza și în weekend'});
    }
    const owner = persoana('Cristina Pavel','Owner');
    persoana('Laura Mureșan','Owner');
    const echipa = ['Alexandra Moldovan','Dan Filip','Oana Matei','George Tudor','Eliza Moraru','Călin Sava','Paula Lungu','Maria Banu','Robert Ilie']
        .map((n,i)=>persoana(n,'Facilitator',departamente[i%6],i<6));
    const elevi = [...Array.from({length:72},(_,i)=>prenume[i%24]+' '+familii[(i*5)%21]),...configuratieDemo.nume]
        .map(n=>persoana(n,'Voluntar'));
    const eu = {owner,fac:echipa[0],elev:elevi[23],eligibil:elevi[14],inscris:elevi[9],finalizat:elevi[5],absolvent:elevi[0]}[configuratieDemo.rol];
    const sesiune = {user:{id:'demo-'+eu.id,email:eu.Email,user_metadata:{name:eu.NumeComplet}}};
    const titluri = [
        ['Atelier de linogravură','Colaj cu plante presate','Jurnale legate manual','Obiecte din lut'],
        ['Seară de improvizație','Jocuri de strategie','Vânătoare de indicii','Teatru fără scenariu'],
        ['Primul meu robot','Poduri din hârtie','Laborator de lumină','Orașul în miniatură'],
        ['Harta locurilor accesibile','Curățenie pe malul lacului','Dezbatere despre spații verzi','Schimb de rechizite'],
        ['Cărți pe nevăzute','Povești în șase cuvinte','Club de lectură în parc','Scrisori către autor'],
        ['Pâine cu maia','Gustări fără risipă','Rețete de familie','Paste de casă']
    ];
    const locuri = ['Atelierul creativ','Sala mare','Laboratorul STEAM','Centrul de tineret','Biblioteca','Bucătăria comunitară'];
    function ore(v,a,data,nume,h,status='Approved',prezenta='Acepted') {
        return adauga('Participari',{VolunteerEmail:v.Email,ActivityId:a?.id??null,ActivityName:nume,Hours:h,
            Status:status,DataActivitate:data,Organiser:a?.id===94?owner.Email:a?.FacilitatorEmail,'Organiser Aproved':prezenta,creat_la:data+'T17:00:00'});
    }
    const inceput = new Date(luna(-11)+'T12:00:00');
    for (let k=0;k<110;k++) {
        const trecut = k<96, d=k%6, f=echipa[k%18>=12 && d<3 ? d+6 : d];
        const data = trecut ? format(new Date(+inceput + k/96 * (azi-inceput))) : zi(1+Math.floor((k-96)*1.6));
        const grup = elevi.filter((v,i)=> k===i%80 || (i===23 && k%3===0 && !trecut)
            || (k*37+i*29)%97 < (i===14 || i===9 ? 29 : i<15 ? 54 : 6+(i*13)%39));
        const h = [2,3,2,4,3][k%5];
        const a = adauga('Activitati',{Nume:titluri[d][Math.floor(k/6)%4],Data:data,Ore:h,Locatie:locuri[d],
            Descriere:['Lucrăm în perechi și expunem creațiile la final. Materialele sunt incluse.','Ne împărțim în echipe la începutul întâlnirii.','Construim și testăm prototipuri în grupuri mici.','Pornim de la centru și lucrăm împreună în cartier.','Adu un fragment preferat pentru discuția de grup.','Gătim împreună și împărțim preparatele la final.'][d],
            'Ora Organizarii':'15:00 - '+(15+h)+':00',Departament:departamente[d],Organizatori:f.NumeComplet,
            Responsabil:k===93?owner.NumeComplet:f.NumeComplet,FacilitatorEmail:f.Email,Participanti:grup.map(v=>v.Email).join(', ')});
        if (!trecut) continue;
        grup.forEach((v,j)=>{
            const pending = (k>=94 || k===90 || k===93) && j<4;
            ore(v,a,data,a.Nume,h,pending?'Pending':'Approved',pending && (k===90 || k===93)?'Pending':'Acepted');
            if (j%3===0 || [0,5,9,14,23].includes(elevi.indexOf(v))) {
                adauga('feedback',{email:v.Email,activitate_id:a.id,nota_activitate:3+(k+j)%3,nota_echipa:4+j%2,
                    ce_ai_schimba:j===0?['Mai mult timp pentru întrebări.','Aș păstra echipele mici.','Mi-ar plăcea încă o întâlnire.'][k%3]:'',creat_la:data+'T19:00:00'});
            }
        });
    }
    Object.assign(ore(elevi[23], null, zi(-2), 'Voluntariat Extern · Biblioteca', 1.5, 'Declined'), {
        DataDecizie: zi(-1), MotivRespingere: 'Cererea a fost deja înregistrată.'
    });
    db.hackathoane = [{id:1,nume:'Idei pentru cartier',data_start:zi(-23),data_sfarsit:zi(-21),inscrieri_deschise:false},
        {id:2,nume:'Orașul tinerilor',data_start:zi(17),data_sfarsit:zi(19),inscrieri_deschise:true}];
    elevi.forEach((v,i)=>{
        const email=v.Email;
        for(let j=0;j<(i<15?6:1+i%6);j++) {
            const cerere = ore(v,null,zi(-12-j*37-i%9),j%2?'Voluntariat Intern · Pregătirea atelierelor':'Voluntariat Extern · Banca de alimente',4);
            if (i===23 && j===0) cerere.DataDecizie = zi(-16);
        }
        if(i%11===1) ore(v,null,zi(-1),'Voluntariat Intern · Inventar materiale',3,'Pending');
        if(i<14) adauga('hackathon_inscrieri',{email,nume:v.NumeComplet,hackathon_id:i<9?1:2,
            status:i<9?'Finalizat':'Inscris',ore_aprobate:i<9?20:0,creat_la:acum(i<9?45000:2100)});
        if(i<5) adauga('certificate',{email,nume:v.NumeComplet,cod:'DEMO-00'+(i+1),data_emiterii:zi(-1)});
        for (const start of [-6,-3,0]) {
            if(start===0 && i%10===8) continue;
            const verifica = start===0 && i%10===7;
            const luni = start===0?1+i%4:3;
            const data = start===0?zi(-i%6):luna(start);
            adauga('Cotizatii',{email,metoda:!verifica && (i+start)%3===0?'card':'dovada',suma:100*luni,perioada_start:luna(start),perioada_luni:luni,data_platii:data,
                creat_la:data+'T10:00:00',status:verifica?'In verificare':'Confirmata',verificat_de:verifica?null:owner.Email});
        }
    });
    const sarcini = [
        'Am CV-ul pus la punct și știu cum să mă prezint la un interviu de angajare',
        'Am ținut cel puțin 2 discursuri în fața unui public format din mai mult de 15 persoane',
        'Am facilitat o activitate și am trecut printr-un proces de mentorat',
        'Am inițiat și am organizat o activitate',
        'Am făcut o prezentare în Canva',
        'Am editat un videoclip și o fotografie în cadrul unei activități AUSF',
        'Știu să calculez un buget',
        'Am card și știu să fac plăți online',
        'Am vorbit cu minim 5 necunoscuți cât timp am fost în Școala pentru Viață AUSF',
        'Am o idee mai clară asupra viitoarei mele cariere',
        'Mi-am făcut 2 prieteni noi în AUSF',
        'Am gătit o rețetă nouă',
        'Știu care sunt drepturile mele ca cetățean român',
        'Știu cum pot să îmi micșorez amprenta de carbon asupra mediului',
        'Știu să acord primul ajutor',
        'Știu să prioritizez',
        'Am mai multă încredere în mine',
        'M-am distrat alături de AUSF',
    ];
    db.ChecklistACTIVITYS = sarcini.map((n,j)=>({
        id:j+1,'CHECKLISTactivitate NAME':n,'Required 2':j===1,
        'Finisshed list':elevi.filter((v,i)=>i<15 || (j+i)%18<4+i%14).map(v=>v.Email).join(','),
        'In progress':j===1?elevi.filter((v,i)=>i>=15 && (1+i)%18>=4+i%14).map(v=>v.Email).join(','):''
    }));
    db.Activitati[97].SpecialChecklistName = sarcini[9];
    db.Activitati[100].SpecialChecklistName = sarcini[12];
    db.Activitati[103].SpecialChecklistName = sarcini[1];
    // Activitate nouă, fără înscrieri.
    db.Activitati[108].Participanti = '';
    db.Activitati[108].Nume = 'Atelier de legătorie japoneză';
    // Refacem doar modificările făcute în această prezentare. Identitatea și
    // notificările aparțin fiecărui profil, tabelele asociației sunt comune.
    const schimbari = configuratieDemo.modificari || {};
    const personale = new Set(['notificari','notificari_setari']);
    const cheie = t => personale.has(t) ? t + '-' + eu.id : t;
    for (const t of Object.keys(db)) {
        const date = schimbari[cheie(t)];
        if (!Array.isArray(date) || ['ausf_istoric','anunturi','notite','notificari'].includes(t)) continue;
        if (t === 'Voluntari') {
            const dupaId = new Map(date.map(v=>[v.id,v]));
            db.Voluntari.forEach(v=>Object.assign(v,dupaId.get(v.id)));
        } else db[t] = date;
    }
    function salveaza(...tabele) {
        if (!configuratieDemo.origine) return;
        const t = Object.fromEntries(tabele.map(k=>[cheie(k),db[k]]));
        parent.postMessage({versiune:configuratieDemo.versiune,tabele:t},configuratieDemo.origine);
    }
    const persoane = new Map(db.Voluntari.map(v=>[v.Email,v]));
    function recalculeaza() {
        for(const v of persoane.values()) Object.assign(v,{OreVoluntariat:0,OreAprobateV2:0,OreNeaprobate:0,OreNeaprobateV2:0});
        for(const p of db.Participari) {
            const v=persoane.get(p.VolunteerEmail);
            if(v && p['Organiser Aproved']==='Absent') v.OreVoluntariat -= 2;
            if(!v || !['Approved','Pending'].includes(p.Status)) continue;
            const vol = /^Voluntariat (Intern|Extern)/.test(p.ActivityName);
            const camp = p.Status==='Approved' ? (vol?'OreAprobateV2':'OreVoluntariat') : (vol?'OreNeaprobateV2':'OreNeaprobate');
            v[camp]+=Number(p.Hours);
        }
        for(const i of db.hackathon_inscrieri) {
            const v = persoane.get(i.email);
            if(v && i.status==='Finalizat') v.OreVoluntariat += Number(i.ore_aprobate);
        }
        for(const v of persoane.values()) v.OreVoluntariat = Math.max(0,v.OreVoluntariat);
    }
    recalculeaza();
    const total = v=>v.OreVoluntariat+v.OreAprobateV2;
    function statistici() {
        const luni = Array.from({length:12},(_,i)=>({luna:luna(i-11).slice(0,7),ore:0}));
        const activi = new Set();
        for(const p of db.Participari) {
            if(p.Status!=='Approved') continue;
            const l=luni.find(m=>p.DataActivitate?.startsWith(m.luna));
            if(l) l.ore+=Number(p.Hours);
            if(p.DataActivitate>=zi(-60) && elevi.includes(persoane.get(p.VolunteerEmail))) activi.add(p.VolunteerEmail);
        }
        for(const i of db.hackathon_inscrieri.filter(r=>r.status==='Finalizat')) {
            const data = i.finalizat_la || db.hackathoane.find(a=>a.id===i.hackathon_id)?.data_sfarsit;
            const l = luni.find(m=>data?.startsWith(m.luna));
            if(l) l.ore+=Number(i.ore_aprobate);
        }
        const platit = new Set(db.Cotizatii.filter(p=>p.status==='Confirmata' && p.perioada_start<=luna(0)
            && p.perioada_start>luna(-p.perioada_luni)).map(p=>p.email));
        return {generat_la:acum(0),elevi_total:elevi.length,elevi_activi_60z:activi.size,
            ore_totale:db.Voluntari.reduce((s,v)=>s+total(v),0),ore_pe_luni:luni,ore_luna_asta:luni.at(-1).ore,
            cereri_ore_in_asteptare:db.Participari.filter(p=>p.Status==='Pending').length,
            cotizatii_de_verificat:db.Cotizatii.filter(p=>p.status==='In verificare').length,
            cotizatie_restanta:elevi.filter(v=>!platit.has(v.Email)).length,
            certificate_emise:db.certificate.length,
            gata_de_certificat:elevi.filter(v=>total(v)>=120 && !db.certificate.some(c=>c.email===v.Email)
                && db.hackathon_inscrieri.filter(i=>i.email===v.Email && i.status==='Finalizat').reduce((s,i)=>s+Number(i.ore_aprobate),0)>=20
                && db.ChecklistACTIVITYS.every(c=>String(c['Finisshed list']||'').split(',').some(e=>e.trim()===v.Email))).length,
            progres:[0,30,60,90,120].map(min=>({eticheta:(min===120?'120+':min+'–'+(min+29))+' ore',
                nr:elevi.filter(v=>total(v)>=min && (min===120||total(v)<min+30)).length}))};
    }
    function istoric(p,creat_la) {
        adauga('ausf_istoric',{autor:owner.Email,persoana:p.VolunteerEmail,actiune:p.Status==='Approved'?'Ore aprobate':'Ore respinse',
            detalii:{activitate:p.ActivityName,ore:p.Hours},creat_la});
    }
    db.Participari.filter(p=>p.Status==='Approved').sort((a,b)=>a.DataActivitate.localeCompare(b.DataActivitate))
        .slice(-80).forEach((p,i)=>istoric(p,acum(30+(80-i)*18)));
    db.Cotizatii.filter(p=>p.status==='Confirmata' && p.perioada_start===luna(0)).slice(0,12)
        .forEach((p,i)=>adauga('ausf_istoric',{autor:owner.Email,persoana:p.email,actiune:'Cotizație confirmată',detalii:{suma:p.suma},creat_la:acum(12+i*93)}));
    for (const [i,text] of ['Înscrierile la hackathonul „Orașul tinerilor” sunt deschise.','Colectăm cărți pentru biblioteca de la centru până vineri.'].entries())
        adauga('anunturi',{text,creat_la:acum(85+i*1450),pana_la:zi(6+i)});
    for (const [i,text] of ['Confirmă sala pentru hackathon și cele 6 mese de lucru.','De pregătit diplomele pentru grupa de absolvenți.','Verifică stocul de culori și hârtie pentru atelierul DIY.'].entries())
        adauga('notite',{text,creat_la:acum(210+i*1230),actualizat_la:acum(190+i*1230)});
    const alerte = [
        eu===owner?['Cereri de ore','Au sosit cereri noi de la voluntari.','volunteer-stats']:['Ore aprobate','Progresul tău a fost actualizat.','total-hours'],
        eu===owner?['Cotizații','Plăți noi de verificat.','payments']:['Activitate nouă',db.Activitati[96].Nume,'current-activities'],
        ...db.anunturi.map(a=>['Anunț nou',a.text,'anunturi']),
        ['Calendar','Programul săptămânii viitoare este disponibil.','current-activities']
    ];
    alerte.forEach(([titlu,text,tab],i)=>adauga('notificari',{titlu,text,tab,citita:i>1,creat_la:acum([12,52,85,1535,3000][i])}));
    if (eu === elevi[23]) {
        const aprobari = db.Participari.filter(p => p.VolunteerEmail === eu.Email && p.Status === 'Approved').slice(-3);
        aprobari.forEach((p, i) => adauga('notificari', {
            tip: 'ore', titlu: 'Ore aprobate', text: `${p.Hours} ore · ${p.ActivityName}`,
            tab: 'total-hours', lot_id: 'demo-ore', citita: i === 0, creat_la: acum(5)
        }));
        adauga('anunturi', {text: 'Atelierul de sâmbătă se ține în sala mare.', creat_la: acum(3000), pana_la: zi(2)});
    }
    if(eu===echipa[0]) adauga('notificari',{tip:'activitati',titlu:'Prezențe de confirmat',
        text:db.Activitati[90].Nume,tab:'my-activitys',citita:false,creat_la:acum(3)});
    if(db.certificate.some(c=>c.email===eu.Email)) adauga('notificari',{tip:'cotizatie',titlu:'Certificat emis',
        text:'Certificatul tău este disponibil în Parcurs și Profil.',tab:'certificat',citita:false,creat_la:acum(4)});
    for(const t of ['ausf_istoric','anunturi','notite','notificari']) {
        if(Array.isArray(schimbari[cheie(t)])) db[t]=schimbari[cheie(t)];
    }
    function participanti() {
        return db.Activitati.filter(a=>a.FacilitatorEmail===eu.Email).flatMap(a=>a.Participanti.split(',').map(e=>{
            const v=persoane.get(e.trim());
            return {activitate_id:a.id,activitate:a.Nume,data:a.Data,locatie:a.Locatie,ora:a['Ora Organizarii'],email:v?.Email,nume:v?.NumeComplet,telefon:v?.Telefon};
        }));
    }
    function corespunde(r,k,filtru) {
        const val=String(r[k.replaceAll('"','')]);
        if(filtru.startsWith('eq.')) return val===filtru.slice(3);
        if(filtru.startsWith('in.(')) return filtru.slice(4,-1).split(',').includes(val);
        if(filtru==='is.null') return r[k]==null;
        if(filtru.startsWith('ilike.')) return val.toLowerCase().includes(filtru.slice(6).replaceAll('*','').toLowerCase());
        return false;
    }
    function cerere(url,opt={}) {
        const {pathname,searchParams:q}=new URL(url);
        const t=pathname.split('/').pop();
        const json=Response.json.bind(Response);
        if(t==='ausf_statistici') return json(statistici());
        if(t==='ausf_participantii_mei') return json(participanti());
        if(t==='ausf_feedback_activitati_mele') return json(db.feedback.filter(f=>db.Activitati.some(a=>a.id===f.activitate_id && a.FacilitatorEmail===eu.Email)));
        if(t==='ausf_participanti_lista') {
            const filtru = q.get('email') || '';
            return json(db.Voluntari.filter(v=>filtru.includes(JSON.stringify(v.Email)))
                .map(v=>({email:v.Email,nume:v.NumeComplet})));
        }
        const metoda=opt.method||'GET';
        const corp=typeof opt.body==='string' ? JSON.parse(opt.body) : {};
        if(t==='ausf_email_by_name') {
            return json(db.Voluntari.find(v=>v.NumeComplet===corp.p_name)?.Email || null);
        }
        if(t==='ausf_penalizare_absenta') {
            const p=db.Participari.find(p=>p.id===corp.p_id && p.Organiser===eu.Email);
            if(!p) return json({},{status:404});
            const aplicat=p.Status==='Pending' && p['Organiser Aproved']==='Pending';
            if(aplicat) {
                Object.assign(p,{Status:'Declined','Organiser Aproved':'Absent',DataDecizie:zi(0)});
                recalculeaza();
                istoric(p,acum(0));
                salveaza('Participari','ausf_istoric');
            }
            return json({aplicat,ore:persoane.get(p.VolunteerEmail).OreVoluntariat});
        }
        if(!Object.hasOwn(db,t)) return json({message:'Indisponibil în prezentare.'},{status:403});
        if(metoda==='POST') {
            if(t==='Cotizatii') Object.assign(corp,{email:eu.Email,status:'In verificare',metoda:'dovada'});
            if(t==='certificate') Object.assign(corp,{cod:'DEMO-'+String(db.certificate.length+1).padStart(3,'0'),data_emiterii:zi(0)});
            if(t==='hackathon_inscrieri') Object.assign(corp,{status:'Inscris',ore_aprobate:0});
            if(t==='notificari_setari') db[t]=[];

            const noi=[corp].flat().map(x=>adauga(t,x));
            recalculeaza();
            salveaza(t);
            return json(noi);
        }
        let randuri=db[t].slice();
        if(t==='feedback' && eu!==owner) randuri=randuri.filter(r=>r.email===eu.Email);
        for(const [k,v] of q) {
            if(['order','offset','limit','select'].includes(k)) continue;
            if(k==='or') randuri=randuri.filter(r=>v.slice(1,-1).split(',').some(f=>{
                const i=f.indexOf('.');
                return corespunde(r,f.slice(0,i),f.slice(i+1));
            }));
            else randuri=randuri.filter(r=>corespunde(r,k,v));
        }
        if(metoda==='PATCH' || metoda==='DELETE') {
            if(![...q.keys()].some(k=>!['select','order','limit','offset'].includes(k)) && t!=='notificari') return json({},{status:403});
            if(metoda==='DELETE') db[t]=db[t].filter(r=>!randuri.includes(r));
            else randuri.forEach(r=>{
                Object.assign(r,corp);
                if(t==='Participari' && corp.Status) {
                    r.DataDecizie=zi(0);
                    istoric(r,acum(0));
                }
                if(t==='hackathon_inscrieri' && corp.status==='Finalizat') r.finalizat_la=acum(0);
                if(t==='Cotizatii' && corp.status) adauga('ausf_istoric',{autor:eu.Email,persoana:r.email,
                    actiune:corp.status==='Confirmata'?'Cotizație confirmată':'Cotizație respinsă',detalii:{suma:r.suma}});
            });
            recalculeaza();
            salveaza(t,...(['Cotizatii','Participari'].includes(t)?['ausf_istoric']:[]));
        }
        for(const criteriu of (q.get('order')||'').split(',').reverse()) {
            if(!criteriu) continue;
            const [k,sens]=criteriu.split('.');
            randuri.sort((a,b)=>(a[k]===b[k]?0:a[k]>b[k]?1:-1)*(sens==='desc'?-1:1));
        }
        const start=Number(q.get('offset'));
        return json(randuri.slice(start,start+Number(q.get('limit')||randuri.length)));
    }
    return {sesiune,cerere};
})();
function readSession(){return demo.sesiune;}
async function supaFetch(url,options){return demo.cerere(url,options);}
document.addEventListener('DOMContentLoaded',()=>{
    document.querySelectorAll('[data-cont-actiune="parola"],[data-cont-actiune="iesire"],.cont-item[href*="demo"]').forEach(el=>el.remove());
    if(configuratieDemo.rol==='owner' && document.getElementById('conturi-lista')) {
        const lista = document.getElementById('conturi-lista');
        lista.value = 'Amalia Dumitrescu, amalia@example.invalid\nDorin Sandu, dorin@example.invalid\nEva Dinu, eva@example.invalid';
        document.addEventListener('caravan-pornit',()=>lista.dispatchEvent(new Event('input')),{once:true});
    }
    const formular = document.getElementById('cotizatie-form');
    if(formular) {
        const dovada = formular.querySelector('.cot-dovada');
        dovada.className = 'form-hint';
        dovada.textContent = 'Dovadă simulată. Nu se încarcă fișiere și nu se transferă bani.';
        formular.querySelector('[type="submit"]').textContent = 'Simulează trimiterea';
    }
    document.addEventListener('click',e=>{
        if(e.target.closest('.vol-reseteaza')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert('Parolele nu se schimbă în prezentare.');
        }
        if(e.target.closest('a[href^="tel:"]')) e.preventDefault();
    },true);
    document.addEventListener('submit',e=>{
        if(e.target.matches('#cotizatie-form')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            if(!isOwner && !isFacilitator) trimiteCotizatieDemo();
        }
        if(e.target.matches('#profil-date-form,#conturi-form')) {
            e.preventDefault();
            e.stopImmediatePropagation();
            alert('Această operațiune este dezactivată în prezentare.');
        }
    },true);
});

async function trimiteCotizatieDemo() {
    const suma = cotSuma();
    if (!cotSumaValida(suma)) return cotMesaj('Alege o sumă în multipli de 100 lei.', true);
    const buton = document.querySelector('#cotizatie-form [type="submit"]');
    buton.disabled = true;
    try {
        await supaFetch(SUPABASE_URL+'/rest/v1/Cotizatii', {
            method:'POST',
            body:JSON.stringify({
                suma, perioada_luni:suma/COTIZATIE_TARIF,
                perioada_start:document.getElementById('cotizatie-perioada').value,
                data_platii:document.getElementById('cotizatie-data').value,
                nota:document.getElementById('cotizatie-nota').value.trim()
            })
        });
        await cotReincarca();
        cotMesaj('Plata simulată apare acum la fondatori, în lista de verificare.');
    } finally { buton.disabled = false; }
}
