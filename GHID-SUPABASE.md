# Ghid: securizarea bazei de date Supabase (Etapa 1)

Aplicația trimite acum la fiecare cerere „legitimația" utilizatorului logat. Ca serverul să o și **folosească**, trebuie activate regulile de acces (RLS). Pașii de mai jos îi faci tu, o singură dată, în pagina Supabase. Durează cam 10 minute.

> **Înainte să începi:** pașii 1 și 2 se pot face oricând. Pasul 3 (regulile) schimbă cine are voie să facă ce. Dacă ceva nu merge după el, pasul 5 îl anulează.

## Pasul 1 – Confirmarea emailului (recomandat)

Fără confirmare, cineva își poate face cont cu adresa altcuiva.

1. Intră pe https://supabase.com/dashboard și deschide proiectul.
2. În meniul din stânga: **Authentication** → **Sign In / Providers** (la unele versiuni: **Providers** → **Email**).
3. Activează **Confirm email**, apoi apasă **Save**.

Elevii care au deja cont nu sunt afectați.

## Pasul 2 – Adresele pentru linkurile din email

Ca linkurile din emailuri (confirmare cont, parolă uitată) să ducă înapoi în aplicație:

1. **Authentication** → **URL Configuration**.
2. La **Site URL** scrie adresa unde e publicată aplicația (de exemplu `https://ausf.ro/caravan/login.html`).
3. La **Redirect URLs** apasă **Add URL** și adaugă:
   - adresa aplicației urmată de `/login.html`
   - adresa aplicației urmată de `/reset.html`
4. **Save**.

## Pasul 3 – Regulile de acces (RLS)

1. În meniul din stânga: **SQL Editor** → **New query**.
2. Deschide fișierul `supabase/rls.sql` din proiect, copiază **tot** textul și lipește-l în editor.
3. Apasă **Run** (sau Cmd + Enter).
4. Trebuie să apară **Success. No rows returned**. Dacă apare o eroare roșie, nu s-a schimbat nimic: copiază eroarea și trimite-mi-o.

## Pasul 4 – Verificare

1. Intră în aplicație cu un cont de **fondator** (Owner): tab-ul „Voluntari" trebuie să arate toți voluntarii.
2. Intră cu un cont de **test de elev**, nu cu contul unui elev real: vezi activitățile, te poți înscrie și vezi doar orele tale.

## Pasul 5 – Dacă ceva nu merge

Nu dezactiva protecția: aplicația are nevoie de ea ca să meargă corect. Notează ce nu merge (ce ai apăsat și ce mesaj a apărut) și spune-mi; reparăm regula respectivă.

(Fișierul vechi de anulare, `rls-anulare.sql`, a fost scos: nu mai anula tot ce s-a adăugat între timp și ar fi lăsat datele neprotejate.)

## Pasul 6 – Cotizația (Etapa 2)

Rulează-l **după** pasul 3.

1. **SQL Editor** → **New query**.
2. Copiază tot conținutul fișierului `supabase/cotizatii.sql`, lipește-l și apasă **Run**.
3. Trebuie să apară **Success**. Fișierul creează:
   - tabelul **Cotizatii** (îl vezi în **Table Editor**);
   - spațiul privat **dovezi-plati** pentru poze și PDF-uri (îl vezi în **Storage**).
4. Verificare: cu un cont de test de elev, în tab-ul „Cotizație” trimite o plată cu o poză oarecare. Cu contul de fondator, plata apare la „Plăți de verificat”: apasă **Vezi dovada**, apoi **Confirmă**. Elevul trebuie să vadă acum „La zi, plătit până pe …”.

Dovezile **nu sunt publice**. Le pot deschide doar elevul care le-a încărcat și fondatorii, printr-un link valabil 5 minute.

## Telefonul (deja făcut)

Coloana `Telefon` din Voluntari era de tip număr: pierdea zeroul din față și refuza numerele scrise cu spații. Acum e text (fișierul `supabase/telefon-text.sql`, deja rulat). Aplicația salvează numărul curățat, de exemplu „0712 345 678” sau „+40 712 345 678” devin „0712345678”.

## Pasul 7 – Data voluntariatului

Ca data voluntariatului să fie salvată separat (utilă la export și rapoarte):

1. **SQL Editor** → **New query**.
2. Copiază conținutul fișierului `supabase/participari-data.sql`, lipește-l și apasă **Run**.
3. Trebuie să apară **Success**. Se adaugă doar o coloană nouă, goală (`DataActivitate`), în tabelul **Participari**. Datele existente nu sunt atinse.

Până rulezi pasul acesta, aplicația merge oricum: pune data în numele cererii (de exemplu „Voluntariat Extern · Filarmonica Ploiești · 6 dec. 2026”).

## Pasul 8 – Hackathon și certificat (Etapa 3)

Rulează-l **după** pasul 3.

1. **SQL Editor** → **New query**.
2. Copiază tot conținutul fișierului `supabase/hackathon.sql`, lipește-l și apasă **Run**.
3. Trebuie să apară **Success**. În **Table Editor** apar trei tabele noi: **hackathoane**, **hackathon_inscrieri** și **certificate**.
4. Verificare, cu contul de fondator, în tab-ul „Hackathon”:
   - creează o sesiune de test și apasă **Deschide înscrierile**;
   - cu un cont de test de elev care are cel puțin 90 de ore, apasă **Mă înscriu**; cu unul sub 90 de ore, butonul trebuie să fie inactiv;
   - ca fondator, trece orele (de exemplu 20) și apasă **Finalizează**: orele se adaugă automat la activitățile elevului;
   - la elevii cu 120+ ore apare **Emite certificatul**: marchează că elevul a primit certificatul (modelul oficial îl fac fondatoarele).
5. La final șterge sesiunea de test din **Table Editor → hackathoane** (se șterg și înscrierile ei; orele trecute de test se scad automat).

Ce verifică serverul, nu doar aplicația: înscrierea doar cât e deschisă și doar de la 90 de ore; elevul nu-și poate trece singur ore; certificatele le emit doar fondatorii.

## Pasul 9 – Notițele fondatorilor și „Activism civic”

Fișierul `supabase/notite-facilitator.sql` face două lucruri:
- creează tabelul **notite**, unde fiecare fondator își scrie idei în tab-ul „Ale mele” (le vede doar el);
- redenumește departamentul „Activitati ciclism” în „Activism civic” la voluntari (la activități, aplicația afișează oricum numele nou).

1. Supabase → **SQL Editor** → **New query**.
2. Copiază tot fișierul `supabase/notite-facilitator.sql`, lipește-l și apasă **Run**. Dacă apare avertismentul „destructive operations”, e din cauza liniilor „drop policy if exists”; apasă **Run query**.
3. Trebuie să apară **Success**. În **Table Editor** apare tabelul **notite**.

Tab-ul „Ale mele” a fost scos din aplicație pe 24 dec. 2026, iar codul lui pe 25 dec. 2026. Tabelul **notite** rămâne în bază, cu notițele scrise.

Rangul **Facilitator** nu are nevoie de nimic în Supabase: apare direct în lista de ranguri din tab-ul Voluntari.

## Pasul 10 – Lista de participanți pentru facilitatori

Fișierul `supabase/facilitatori.sql` le permite facilitatorilor (rang **Facilitator**) și fondatorilor să vadă, în tab-ul **Participanți**, ce a bifat fiecare elev în checklist. Facilitatorii primesc doar numele, emailul și rangul elevilor, fără telefon sau ore. Fișierul nu modifică și nu șterge date.

1. Supabase → **SQL Editor** → **New query**.
2. Copiază tot fișierul `supabase/facilitatori.sql`, lipește-l și apasă **Run**.
3. Trebuie să apară **Success**.

Ca cineva să fie facilitator, fondatorul îi schimbă rangul în **Facilitator** din tab-ul Voluntari. Tab-ul „Participanți” îi apare după ce se reconectează.

## Pasul 11 – Istoricul aprobărilor și statisticile (Etapa 4)

Fișierul [supabase/istoric-statistici.sql](supabase/istoric-statistici.sql) adaugă:
- un **istoric** în care Supabase notează singur cine a aprobat sau a respins ore, cine a confirmat o cotizație, cine a finalizat un hackathon sau a emis un certificat, și când;
- funcția pentru tab-ul **Statistici** al fondatorilor.

Nu modifică și nu șterge date existente. Se rulează o singură dată:
1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot conținutul fișierului și apasă **Run**. Dacă apare avertismentul „destructive operations”, apasă **Run query**: e din cauza comenzilor „drop trigger/policy if exists”, care privesc doar regulile noi.
3. Verificare: intră în aplicație cu un cont de fondator → tab-ul **Statistici**. Trebuie să apară cifrele de sus și graficul. Istoricul e gol la început și se umple de la prima aprobare.

Exportul CSV (butoanele de jos din tab-ul Statistici) merge și fără acest pas, cu excepția „Istoric aprobări”.

## Pasul 12 – Curățenie de securitate (deja făcut, 12 dec. 2026)

Fișierul [supabase/curatenie-securitate.sql](supabase/curatenie-securitate.sql) a fost rulat. Nu a modificat date. A făcut trei lucruri:
- a închis tabelul nefolosit „Role Permisions”, care era deschis oricui;
- a fixat „search_path” la funcțiile ausf_, adică fiecare funcție caută tabelele doar în locul corect;
- a oprit apelarea directă a funcțiilor de tip trigger, care trebuie să pornească doar singure.

Rezultat în Supabase → **Advisors → Security Advisor**: 0 erori (înainte 1) și 29 de avertismente (înainte 58). Avertismentele rămase sunt intenționate sau fără risc:
- „RLS Policy Always True” la Activități și Checklist: un trigger verifică fiecare modificare;
- „GraphQL”: aplicația nu folosește GraphQL;
- „Signed-in users can execute”: funcții de care aplicația are nevoie.

## Pasul 13 – Reparații după verificare (deja făcut, 12 dec. 2026)

Fișierul [supabase/reparatii-verificare.sql](supabase/reparatii-verificare.sql) nu șterge date. Repară trei lucruri:
- **orele cu jumătate** (de exemplu 1,5 ore) se pot salva; înainte dădeau eroare, pentru că coloanele de ore acceptau doar numere întregi. Orele existente rămân la fel;
- un elev **nu-și mai poate trece singur prezența confirmată** la o activitate (se putea, dacă se trecea pe el ca responsabil). Important acum, când fondatorii au butonul „Aprobă tot”;
- regula de creare a contului în Voluntari (orele unui cont nou le pune oricum baza de date, vezi pasul 14).

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**. La avertismentul „destructive operations” apasă **Run query**: e din cauza schimbării tipului coloanelor de ore (din număr întreg în număr cu o zecimală), nu se pierde nimic.
3. Trebuie să apară **Success**.

## Pasul 14 – Orele se calculează din cereri (deja făcut, 12 dec. 2026)

Fișierul [supabase/ore-calculate.sql](supabase/ore-calculate.sql) a fost rulat:
- **Contoarele de ore** din Voluntari (OreVoluntariat, OreAprobateV2, OreNeaprobate, OreNeaprobateV2) sunt calculate de baza de date din cereri (Participari) și din orele de hackathon, la fiecare schimbare. Nu mai pot ajunge să nu se potrivească.
- **Orele pot avea zecimale** (ex. 1,5 ore).
- **Hackathonul**: înscrierea cere minim 90 de ore aprobate în total, **din care minim 20 de voluntariat**.

**Important pentru fondatori:** dacă scrieți ore direct în coloanele de ore din Table Editor, ele sunt înlocuite la următoarea schimbare cu valoarea calculată. Pentru ore vechi (de ex. din Vic), adăugați în **Participari** un rând cu:
- `VolunteerEmail` = emailul elevului;
- `ActivityName` = „Ore transferate din Vic” (pentru activități) sau „Voluntariat Extern · Ore transferate din Vic” (pentru voluntariat);
- `Hours` = numărul de ore, `Status` = `Approved`.

## Pasul 15 – Reparație la regula contului nou (deja făcut, 12 dec. 2026)

Pasul 13 fusese rulat după pasul 14 și pusese la loc o condiție veche: un elev își putea crea rândul în Voluntari doar dacă avea 0 ore. Cum orele sunt acum calculate din cereri, un elev cu ore deja aprobate, dar fără rând în Voluntari, ar fi fost blocat. Fișierul [supabase/voluntari-insert.sql](supabase/voluntari-insert.sql) a refăcut regula fără această condiție. Nu a modificat date, iar orele tot nu pot fi trimise de elev: baza de date le recalculează la fiecare salvare.

## Pasul 16 – Facilitatorii organizează activități (deja făcut, 12 dec. 2026)

Fișierul [supabase/facilitatori-activitati.sql](supabase/facilitatori-activitati.sql) nu șterge date. Adaugă în **Activitati** o coloană nouă, goală, `FacilitatorEmail`, și reguli noi:
- un **facilitator** (în Voluntari, `Privilegii` = `Facilitator`) poate **crea** activități, care apar direct elevilor;
- își poate **modifica și șterge doar activitățile lui**;
- vede **participanții activităților lui, cu telefonul** (tab-ul Participanți → „Activitățile mele”). Alți elevi nu văd telefoane.

Rulare: Supabase → **SQL Editor** → **New query** → lipește tot fișierul → **Run**. La avertismentul „destructive operations” apasă **Run query**: vine de la „drop policy/trigger if exists”, care înlocuiește doar regulile pentru activități.

Cum faci pe cineva facilitator: în aplicație, tab-ul **Voluntari** → rangul persoanei → **Facilitator** (sau în Table Editor → Voluntari → coloana `Privilegii`).

Pentru activitățile create **înainte** de acest pas, facilitatorul le vede ca fiind ale lui doar dacă în „Organizatori” e scris exact numele lui complet sau emailul lui.

## Pasul 17 – Orele activităților cu zecimale (deja făcut, 12 dec. 2026)

Fișierul [supabase/activitati-ore.sql](supabase/activitati-ore.sql) a trecut coloana `Ore` din **Activitati** de la număr întreg la număr cu o zecimală, ca o activitate să poată avea de exemplu 2,5 ore. Orele existente au rămas la fel. Nu a șters nimic.

## Pasul 18 – Securitate 2 (deja făcut, 12 dec. 2026)

Fișierul [supabase/securitate-2.sql](supabase/securitate-2.sql) nu modifică date. Face două lucruri:
- un elev poate afla emailul doar pentru facilitatori și fondatori, nu pentru alți elevi (fondatorii și facilitatorii pot căuta pe oricine);
- doar fondatorii pot trece alți oameni ca participanți la o activitate. Facilitatorul poate scoate participanți și se poate trece pe el.

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**.
3. Trebuie să apară **Success**.

## Pasul 19 – Curățenie în baza de date (deja făcut, 12 dec. 2026)

Fișierul [supabase/curatenie-baza.sql](supabase/curatenie-baza.sql) **șterge definitiv** lucruri care nu se pot recupera:
- tabelul gol „Role Permisions”;
- funcția nefolosită `ausf_my_approved_hours`;
- coloanele goale „Suma Plata”, „Data Plata” și „UUID” din **Voluntari**;
- cele 12 participări de test la activități care nu mai există.

Mai adaugă o regulă nouă: când se șterge o activitate, se șterg și participările ei „în așteptare”. Cele aprobate sau respinse rămân.

Dacă numărul participărilor de test nu mai e 12, fișierul se oprește și nu schimbă nimic.

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**.
3. Supabase te avertizează că sunt operații distructive: apasă **Run query**.
4. Trebuie să apară **Success**.

## Pasul 20 – Hackathon fără limită de sus în statistici (deja făcut, 12 dec. 2026)

Fișierul [supabase/statistici-hackathon.sql](supabase/statistici-hackathon.sql) nu schimbă date. Înlocuiește doar funcția de statistici: la „pot intra la hackathon” erau numărați doar elevii sub 120 de ore. Acum sunt numărați toți cei cu 90+ ore, din care 20 de voluntariat, care n-au terminat încă un hackathon, oricâte ore au peste.

Înscrierea la hackathon din Supabase nu avea limită de sus, deci nu trebuie schimbată.

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**.
3. Trebuie să apară **Success**.

## Pasul 21 – Plata cotizației cu cardul (Stripe)

**Stare (12 dec. 2026):** B și C sunt făcute. SQL-ul a rulat („Success”), iar cele două funcții sunt puse, cu verificarea JWT oprită. Până se pun cheile de la pasul D, funcția de plată răspunde „Plata cu cardul nu este încă pornită”. Rămân de făcut A, D, E și F.

Elevul apasă **„Plătește cu cardul”** în Cotizație și plătește pe pagina Stripe (card, Apple Pay, Google Pay). Plata apare singură ca **„Confirmată”**, cu eticheta **💳 Card** și butonul **„Vezi chitanța”**. Poate trimite și linkul de plată unui părinte. Plata prin transfer cu dovadă rămâne.

Ce intră în joc:
- [supabase/plati-card.sql](supabase/plati-card.sql) – nu șterge date. Adaugă la **Cotizatii** trei coloane goale (`metoda`, `stripe_session_id`, `chitanta_url`) și două funcții pe care doar serverul le poate folosi. Elevii nu pot trece singuri o plată ca „Card” sau „Confirmată”.
- [supabase/functions/creeaza-plata](supabase/functions/creeaza-plata/index.ts) – pornește plata. Suma (300 lei) și perioada le calculează serverul, nu telefonul.
- [supabase/functions/stripe-webhook](supabase/functions/stripe-webhook/index.ts) – primește confirmarea de la Stripe, verifică semnătura și salvează plata.
- În aplicație, butonul e ascuns până când `COTIZATIE_CARD_ACTIVA` din `js/cotizatie.js` devine `true`. Pentru probă, deschide aplicația cu `?testcard=1` la sfârșitul adresei.

**Cheile Stripe nu se pun niciodată în cod sau în chat.** Le lipește doar o fondatoare, în Supabase → Edge Functions → Secrets.

### A. Contul Stripe (o fondatoare)
1. Intră pe **stripe.com** → **Start now** și fă contul pe emailul asociației.
2. Rămâi la început în **modul de test** (comutatorul **Test mode / Sandbox** din dreapta sus). În modul de test nu se mișcă bani reali.
3. **Settings → Business → Public details**: numele „Asociația Un Strop de Fericire” și logo-ul. Apar pe pagina de plată și pe chitanță.

### B. SQL-ul (o singură dată) – făcut
Supabase → **SQL Editor** → **New query** → lipește tot [supabase/plati-card.sql](supabase/plati-card.sql) → **Run** → trebuie să apară **Success**.

### C. Cele două funcții – făcut
Pentru fiecare dintre `creeaza-plata` și `stripe-webhook`:
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Numele exact al funcției, apoi lipește conținutul fișierului `index.ts` → **Deploy**.
3. În pagina funcției → **Details**: oprește **Verify JWT** / **Enforce JWT verification**. Funcțiile verifică singure cine le cheamă.

### D. Cheile secrete
1. Stripe → **Developers → API keys** → copiază **Secret key** (`sk_test_...`).
2. Stripe → **Developers → Webhooks** → **Add endpoint**:
   - adresa: `https://gtkxleuxhjcmxagfctgb.supabase.co/functions/v1/stripe-webhook`
   - evenimentele: `checkout.session.completed` și `checkout.session.async_payment_succeeded`
   - după salvare copiază **Signing secret** (`whsec_...`).
3. Supabase → **Edge Functions → Secrets** → adaugă:
   - `STRIPE_SECRET_KEY` = cheia `sk_test_...`
   - `STRIPE_WEBHOOK_SECRET` = `whsec_...`
   - `APP_ORIGINS` = adresa aplicației, fără nimic după domeniu (de ex. `https://nume.github.io`)

### E. Proba cu bani de test
Deschide aplicația cu `?testcard=1`, intră cu un cont de elev și plătește cu cardul de test **4242 4242 4242 4242**, orice dată din viitor, orice CVC. Plata trebuie să apară „Confirmată”, cu „💳 Card” și „Vezi chitanța”.

### F. Trecerea la bani reali
1. Stripe → **Activate account**: datele asociației (CUI, IBAN, reprezentantul legal). Banii ajung automat în IBAN-ul asociației.
2. **Settings → Customer emails** → pornește **Successful payments**, ca elevii să primească chitanța pe email.
3. Ieși din modul de test și refă pasul D cu cheia `sk_live_...` și un webhook nou (are alt `whsec_...`).
4. Abia apoi `COTIZATIE_CARD_ACTIVA` devine `true`, iar butonul apare tuturor elevilor.

De întrebat contabilul: dacă chitanța Stripe e suficientă pentru cotizații sau trebuie emisă și o chitanță a asociației. Dacă returnați bani din Stripe, ștergeți plata și din aplicație (o fondatoare o poate șterge).

## Pasul 22 – Departamente și facilitatori șefi (deja făcut, 12 dec. 2026)

Fișier: `supabase/departamente-sefi.sql`. A fost rulat întâi o probă care s-a anulat singură (11 verificări, toate corecte), apoi de-adevăratelea.

- Departamentele sunt: DIY, Fun, STEAM, Activism civic, Book Club, Cooking. „Minte sănătoasă” a devenit „Cooking”.
- Un facilitator poate fi în mai multe departamente. Coloana nouă `DepartamenteSef` din `Voluntari` ține departamentele la care e șef.
- Activități noi pot pune în calendar doar fondatorii și șefii de departament, și doar în departamentul lor. Tot ei le pot modifica și șterge.
- Facilitatorii simpli văd toate activitățile și confirmă prezența unde sunt responsabili, dar nu mai adaugă activități.
- Departamentele și șefia le schimbă doar fondatorii, din tab-ul Voluntari, pe cardul fiecărui facilitator.
- Elevii nu au departament.

## Pasul 23 – Checklistul nou „Checklist AUSF” (deja făcut, 12 dec. 2026)

Fișier: `supabase/checklist-nou.sql`. Întâi a rulat o probă care s-a anulat singură, apoi de-adevăratelea.

- Checklistul are acum cele 18 sarcini din „Checklist AUSF – Școala pentru Viață”.
- „Am CV-ul pus la punct…” era deja acolo și și-a păstrat bifele. Celelalte 10 sarcini vechi au fost șterse, cu bifele lor, cu acordul fondatorilor.
- „Am ținut cel puțin 2 discursuri…” se bifează de 2 ori: prima bifă arată „1 din 2”.
- O sarcină nouă se adaugă din tab-ul Checklist (doar fondatorii).

## Pasul 24 – Curățenie în codul funcțiilor (deja făcut, 13 dec. 2026)

Fișier: [supabase/debloat-functii.sql](supabase/debloat-functii.sql). Nu modifică date și nu schimbă regulile:
- scoate comentariile din codul a 4 funcții;
- scoate „planul B” de la „Nu a venit (−2h)”, care nu mai rula niciodată;
- șterge funcția `ausf_lista_dep`, care era o copie a lui `ausf_list_items`.

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**. Dacă apare avertismentul de operații distructive, apasă **Run query**.
3. Trebuie să apară **Success**.

## Pasul 25 – „Nu a venit (−2h)”: orele nu scad sub 0 (deja făcut, 13 dec. 2026)

Fișierul [supabase/absenta-fara-negativ.sql](supabase/absenta-fara-negativ.sql) nu șterge date. Schimbă doar calculul orelor: absențele scad în continuare câte 2 ore din activități, dar totalul de activități nu mai coboară sub 0. Înainte, un elev cu 0 ore marcat absent ajungea la −2.

## Pasul 27 – Feedback după activități (steluțe) (deja făcut, 13 dec. 2026)

Fișierul [supabase/feedback.sql](supabase/feedback.sql) adaugă tabelul **feedback**. Nu modifică și nu șterge date.
- Elevul dă feedback (steluțe pentru activitate și pentru echipă, plus „Ce ai schimba?”) doar la activitățile la care a fost înscris și care au avut deja loc. Un singur feedback pe activitate, pe care îl poate modifica.
- Fondatorii văd toate părerile, cu numele elevului.
- Facilitatorii văd părerile de la activitățile lor, **fără nume**.

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**. La avertismentul „destructive operations” apasă **Run query**: e din cauza liniilor „drop policy/trigger if exists”, care privesc doar regulile noi.
3. Trebuie să apară **Success**.

Până la rulare, butoanele de feedback nu apăreau în aplicație.

## Pasul 26 – Anunțuri de la fondatoare (deja făcut, 13 dec. 2026)

Fișierul [supabase/anunturi.sql](supabase/anunturi.sql) creează un tabel nou, `anunturi`, și nu atinge datele existente. Toți membrii logați citesc anunțurile; doar fondatoarele le publică și le șterg. Anunțurile apar sus pe prima pagină (Activități).

1. Supabase → **SQL Editor** → **New query**.
2. Lipește tot fișierul și apasă **Run**. La avertismentul de operații distructive (vine de la „drop policy if exists”) apasă **Run query**.
3. Trebuie să apară **Success**.

## Pasul 28 – Conturile le fac fondatoarele (deja făcut, 13 dec. 2026)

Elevii nu își mai fac singuri cont, deci nu se mai trimit emailuri de confirmare (Supabase trimite doar 2 pe oră). Fondatoarea lipește lista de la înscriere în **Administrare → Conturi**, alege o parolă de început pentru toată sesiunea și apasă **Creează conturile**. La prima intrare, elevul e obligat să-și aleagă o parolă a lui. Dacă își uită parola, fondatoarea apasă **Resetează parola** pe cardul lui din Voluntari.

Ce intră în joc:
- funcția [supabase/functions/conturi](supabase/functions/conturi/index.ts): verifică întâi că cine o cheamă e fondatoare, apoi creează conturile (confirmate, fără email) și rândurile din Voluntari, sau resetează o parolă. Parolele fondatoarelor nu se pot reseta de aici.
- în Supabase, înscrierea liberă e oprită: **Authentication → Sign In / Providers → Allow new users to sign up** = oprit. Conturile create de funcție merg în continuare.

Pași:
1. Supabase → **Edge Functions** → **Deploy a new function** → **Via Editor**, numele `conturi`, lipește `index.ts` → **Deploy**.
2. În pagina funcției → **Settings**: oprește **Verify JWT with legacy secret** → **Save changes**.
3. **Authentication → Sign In / Providers**: oprește **Allow new users to sign up** → **Save**.

## Pasul 29 – Notificări în aplicație și pe telefon (fără email)

Sus, lângă poză, e un clopoțel cu notificările fiecăruia. Din **Contul meu → Notificări** fiecare pornește notificările pe telefon și alege ce primește: ore aprobate sau respinse, anunțuri noi, activități noi, cotizație și certificat. Fondatoarele nu primesc notificări pentru cererile de verificat.

Pe iPhone, notificările merg doar dacă aplicația e pusă pe ecranul principal (Safari → Partajare → „Adaugă pe ecranul principal”), pe iOS 16.4 sau mai nou. Pe Android merg direct din Chrome.

Ce intră în joc:
- [supabase/notificari.sql](supabase/notificari.sql): tabelele `notificari`, `notificari_setari`, `push_abonamente` și regulile care pun singure notificările (deja rulat, 13 dec. 2026);
- funcția [supabase/functions/trimite-notificare](supabase/functions/trimite-notificare/index.ts): trimite pe telefon notificările care n-au plecat încă; o cheamă baza de date după fiecare notificare nouă (deja pusă, cu **Verify JWT** oprit);
- o pereche de chei pentru notificări: cea publică e în cod (`js/notificari.js` și funcție), cea secretă stă doar în Supabase.

Singurul pas manual: **Edge Functions → Secrets → Add new secret**, numele `VAPID_PRIVATE_KEY`, valoarea primită de la Claude → **Save**. Fără ea, clopoțelul merge, dar pe telefon nu pleacă nimic.

## Reparație – adăugarea activităților (deja făcut, 14 dec. 2026)

Coloana **FacilitatorEmail** din tabelul Activitati fusese ștearsă sau redenumită din dashboard (în locul ei a apărut „FacilitatorTelefon”). Fără ea, nicio activitate nouă nu se putea adăuga. Fișierul [supabase/reparatie-facilitator-email.sql](supabase/reparatie-facilitator-email.sql) o pune la loc.

**Nu șterge și nu redenumi coloanele din Table Editor**: regulile de securitate depind de ele.

## Pasul 30 – Condițiile pentru Hackathon, certificat și facilitator (deja făcut, 25 dec. 2026)

Fișierele [certificat-checklist.sql](supabase/certificat-checklist.sql), [reguli-facilitatori.sql](supabase/reguli-facilitatori.sql) și [statistici-hackathon.sql](supabase/statistici-hackathon.sql) au fost rulate în această ordine, după o probă care s-a anulat singură. Nu au modificat date. Serverul verifică acum aceleași condiții ca aplicația:
- **înscrierea la Hackathon**: 90 de ore aprobate, din care 20 de voluntariat, și checklist complet;
- **certificatul**: 120 de ore aprobate, Hackathon finalizat (minimum 20 de ore) și checklist complet;
- **rolul de facilitator**: Hackathon finalizat și certificat emis. Facilitatorii existenți rămân;
- **cotizația**: pentru facilitatori nu se mai pot trimite dovezi de plată;
- **statisticile**: „gata de certificat” numără doar elevii care îndeplinesc toate condițiile, iar facilitatorii nu mai apar la restanțe.

## Pasul 31 – „Confirmă prezența” se salvează (deja făcut, 25 dec. 2026)

Fișierul [supabase/responsabil-activitate.sql](supabase/responsabil-activitate.sql) adaugă în **Activitati** coloana goală `Responsabil`, care lipsea. Nu modifică datele existente. Aplicația păstrează în ea emailul persoanei care confirmă prezența. Dacă e goală, confirmă organizatorul.

## Pasul 32 – Curățenie în drepturi și indecși (deja făcut, 26 dec. 2026)

Fișierul [supabase/debloat-3.sql](supabase/debloat-3.sql) nu modifică date:
- șterge doi indecși nefolosiți, din `Activitati` și `feedback`;
- scoate drepturile fără cont de pe 11 tabele;
- închide apelarea directă a celor 6 funcții care pornesc notificările;
- fixează `search_path` la `ausf_ore_text`.

## Ce face fiecare regulă (pe scurt)

| Tabel | Elev | Responsabil activitate | Fondator |
|---|---|---|---|
| Voluntari | vede și modifică doar rândul lui (nu orele aprobate și nici rangul) | la fel | tot |
| Activitati | vede tot; se poate înscrie sau retrage doar pe el | la fel; șeful de departament adaugă, modifică și șterge activitățile departamentului lui | tot |
| ChecklistACTIVITYS | vede tot; își bifează doar sarcinile lui | la fel | tot |
| Participari | vede cererile lui; trimite ore spre aprobare | confirmă sau respinge prezența la activitățile lui | tot |
| Cotizatii | vede și trimite doar plățile lui; poate șterge o plată cât e „În verificare”; plățile cu cardul le salvează doar serverul | la fel | vede tot, confirmă sau respinge |
| hackathoane | vede sesiunile | la fel | creează, deschide/închide înscrierile |
| hackathon_inscrieri | se înscrie (de la 90 de ore, din care 20 de voluntariat, cu checklist complet, cât e deschis) sau se retrage; vede doar înscrierile lui | la fel | vede tot, trece orele |
| certificate | vede doar certificatul lui | la fel | emite certificate |
| notite | nu vede nimic | nu vede nimic | fiecare fondator își vede doar notițele lui |
| feedback | dă și modifică feedbackul lui, după activitățile la care a fost | facilitatorul vede părerile activităților lui, fără nume | vede tot, cu nume |
| Lista de participanți (funcție) | nu vede nimic | facilitatorii văd nume, email și rang | tot |

Fără cont nu se mai poate citi nimic, nici numerele de telefon.

## Ce rămâne de făcut mai târziu

- Cheia `service_role` (cea secretă) nu trebuie pusă niciodată în aplicație.

### Facilitatori

SQL-ul e rulat (pasul 30). **Rămâne de făcut:** republică funcția `creeaza-plata` pentru a aplica scutirea și la plățile cu cardul.

Promovarea necesită Hackathonul finalizat și certificatul emis. Facilitatorii existenți își păstrează rangul și istoricul plăților. Orele facilitate se calculează din durata activităților încheiate din calendar, separat de orele aprobate.
