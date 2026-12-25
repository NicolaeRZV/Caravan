# Caravan · Plan de lucru pentru AUSF

Bifează sarcinile pe măsură ce sunt terminate. Dacă vrei să alegi ce lucrăm data viitoare, poți indica numerele, de exemplu **P03 + P06**.

## Punctul de plecare

În cod există autentificare și recuperarea parolei, înscrieri la activități, aprobarea orelor, roluri și departamente, checklist, insigne, hackathon și evidența certificatelor, cotizații cu dovezi, statistici și exporturi CSV, feedback, anunțuri, notificări și instalarea aplicației pe telefon. Documentul AUSF descrie o versiune mai veche. Analiza interfeței a folosit date fictive. Configurația activă din Supabase, notificările pe telefoane reale și fluxul complet de plată cu cardul rămân de verificat.

## Prioritate mare · Reguli și interfață

- [ ] **P01 · Regula certificatului.** Confirmați cu fondatoarele împărțirea orelor pentru certificat și condiția de finalizare a hackathonului. Aplicați aceeași regulă la mesajele elevului, lista fondatoarelor, emitere și statistici. Acum totalul de 120 poate declanșa mesajul prea devreme. Păstrați modelul de certificat al asociației. *Stare, 25 dec. 2026: serverul, aplicația și statisticile folosesc aceeași regulă (120 de ore, Hackathon finalizat, checklist complet). Rămâne confirmarea fondatoarelor.*
- [ ] **P02 · Verificarea orelor.** Testați aprobarea, respingerea, corecțiile, orele în așteptare și calculul orelor de hackathon la activități. Elevii continuă să adune ore după 120. Testați înscrierea la hackathon de la pragul actual de 90 de ore, inclusiv 20 de voluntariat, și peste 120 de ore. Confirmați pragul cu fondatoarele, deoarece documentul vechi menționează aproximativ 100.
- [ ] **P03 · Prima pagină pe telefon.** Reduceți rezumatul verde la o bară scurtă și o propoziție despre următorul pas. Arătați imediat următoarea activitate la care elevul e înscris și începutul listei de activități. Mutați progresul detaliat în Parcurs. La 390 px lățime, prima activitate cere acum derulare.
- [x] **P04 · Orele mele.** Folosiți un cerc lizibil pentru total, două bare pentru activități și voluntariat și un rând separat pentru orele în așteptare. Folosiți formatul românesc „68 ore”. Istoricul este grupat pe luni. Graficul lunar rămâne opțional.
- [ ] **P05 · Panou pentru fondatoare.** Afișați cererile de ore, cotizațiile de verificat, certificatele eligibile și activitățile de azi. Fiecare indicator deschide lista respectivă. Păstrați statisticile generale și distribuția pe departamente în Administrare.
- [ ] **P06 · Pagina facilitatorului.** Puneți sus următoarea activitate, cu acces la participanți, prezență, contact și feedback. Afișați istoricul separat și ascundeți „Organizez” pentru rolurile care nu îl folosesc.
- [ ] **P07 · Cardurile activităților.** Evidențiați data, intervalul, locația și înscrierea. Folosiți etichete „Astăzi” și „Mâine”, descriere la apăsare și accente discrete pe departamente. Identitatea rămâne verde și galben AUSF. Exemple de accente sunt albastru pentru STEAM, portocaliu pentru DIY și mov pentru Minte sănătoasă.
- [ ] **P08 · Accesibilitate și limbaj.** Permiteți mărirea intenționată a paginii și verificați separat zoomul accidental la formulare. Testați contrastul, tastatura și zonele de apăsare. Evaluați denumirile „Fondatoare”, „Obiectivele mele”, „Înscrierile mele”, „Restrânge” și „Activități disponibile”.

## Activități și organizare

- [x] **P09 · Calendar săptămânal și filtre.** Filtrați după zi și departament. Păstrați o listă ușor de folosit pe mobil.
- [ ] **P10 · Capacitate și listă de așteptare.** Afișați locurile disponibile și anunțați următoarea persoană când se eliberează un loc. Testați două înscrieri simultane la ultimul loc.
- [ ] **P11 · Activități suprapuse.** Avertizați elevul când are deja o înscriere în același interval.
- [ ] **P12 · Calendar personal.** Adăugați opțiunea de salvare în Apple Calendar și Google Calendar.
- [ ] **P13 · Prezență.** Revizuiți întâi fluxul manual. Evaluați ulterior un cod QR temporar, cu confirmare sau corecție de către facilitator.
- [ ] **P14 · Activități recurente.** Permiteți duplicarea unui atelier sau programarea unei serii, cu editarea unei singure apariții.
- [ ] **P15 · Schimbări de program.** Evidențiați când se schimbă ora, locul sau când se anulează o activitate. Notificați persoanele înscrise.
- [ ] **P16 · Erori și liste goale.** Diferențiați „Nu sunt activități disponibile” de „Lista nu s-a putut încărca”. Oferiți un buton „Încearcă din nou” și păstrați datele deja completate în formular. *Stare, 25 dec. 2026: făcut pentru listele de activități; rămân celelalte liste și formularele.*
- [ ] **P17 · Mesaj pregătit pentru grup.** Lăsați facilitatorul să copieze un anunț cu locul, ora și ce trebuie adus, fără a include lista de telefoane.

## Înainte de lansare

- [ ] **P18 · Acces și date.** Verificați în Supabase ce poate vedea și modifica fiecare rol, inclusiv accesul la dovezile încărcate. Confirmați recuperarea conturilor, copiile de siguranță și procedurile asociației pentru datele minorilor.
- [ ] **P19 · Cotizații.** Verificați perioada, scadența, încărcarea dovezii și confirmarea. Când fondatoarele pot relua plata cu cardul, testați fluxul complet în modul de test, inclusiv plată reușită și anulată.
- [ ] **P20 · Notificări și instalare.** Testați pe iPhone și Android, în browser și cu aplicația instalată. Verificați permisiunea, preferințele și deschiderea ecranului potrivit la apăsarea notificării.
- [ ] **P21 · Export și probă de lucru.** Verificați că CSV-urile cu voluntari, participări, cotizații și istoric se deschid corect. Parcurgeți cu un grup restrâns fluxul complet de la înscriere la prezență și aprobare. Notați punctele unde participanții au avut nevoie de explicații înainte de a decide trecerea de la Vic.
- [ ] **P22 · Actualizați ghidul proiectului.** Aliniați documentația cu regulile confirmate și marcați pașii Supabase verificați efectiv.

## Idei pentru mai târziu

- [ ] **P23 · Pașaportul de voluntar.** Extindeți insignele cu prima activitate, primul voluntariat extern, primul atelier facilitat, departamente explorate, hackathon și praguri peste 120 de ore. Progresul rămâne personal, fără clasament public.
- [ ] **P24 · Rezumat anual AUSF.** Arătați orele, activitățile, departamentele și momentele importante din an. O imagine distribuibilă ar fi opțională și fără informații personale sensibile.
- [ ] **P25 · Propune o activitate.** Elevii trimit idei, fondatoarele le aprobă pentru afișare, iar membrii își exprimă interesul.
- [ ] **P26 · Recomandări de parcurs.** Când elevului îi lipsesc ore de voluntariat, afișați oportunitățile relevante și numărul de ore pe care îl oferă.
- [ ] **P27 · Tur de bun venit.** Explicați la prima conectare cum găsești o activitate, unde vezi orele și cui îi scrii dacă apare o problemă. Turul poate fi sărit și redeschis.
- [ ] **P28 · Mod întunecat.** Respectați setarea telefonului și păstrați o opțiune manuală. Verificați contrastul insignei, graficelor și stărilor.
- [ ] **P29 · Ghid pentru facilitatorii noi.** O listă reutilizabilă cu pregătirea atelierului, materialele, prezența și feedbackul, disponibilă lângă activitatea organizată.
- [ ] **P30 · Rezumat săptămânal opțional.** O singură notificare cu activitățile din săptămâna următoare și eventualele schimbări relevante.

## Ordine propusă

1. Confirmați regulile certificatului și verificați orele (**P01–P02**).
2. Simplificați paginile pentru cele trei roluri și cardurile activităților (**P03–P08**).
3. Prioritizați calendarul și înscrierile, apoi îmbunătățirile pentru organizare (**P09–P17**).
4. Verificați accesul înainte de folosirea datelor reale și testați fluxurile de lansare (**P18–P22**).
5. Alegeți ideile de extindere după feedbackul grupului de test (**P23–P30**).
