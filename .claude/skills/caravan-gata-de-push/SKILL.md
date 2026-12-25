---
name: caravan-gata-de-push
description: Pregătește proiectul Caravan pentru push - verifică ce s-a modificat (și din alte sesiuni), conflictele, versiunile ?v= și sintaxa, face commit și spune clar dacă se poate da push. Folosește-l când utilizatorul întreabă „pot să dau push?”, „e totul salvat în Git?”, „verifică în Git”, „fă commit”, „nu mă lasă să dau push”, „am dat push, ce facem mai departe?” sau înainte de orice commit în Caravan.
---

# Caravan: gata de push

Utilizatorul nu e programator. Răspunde în română, scurt. El dă push din GitHub Desktop („Push origin”); tu nu dai push decât dacă o cere explicit în mesajul curent.

## 1. Vezi starea

```bash
git fetch
git status -sb
git diff --stat
git log --oneline origin/main..HEAD
git log --oneline HEAD..origin/main
```

- Dacă `git fetch` eșuează (lipsește autentificarea), spune că nu știi ce e nou pe GitHub și cere „Fetch origin” în GitHub Desktop.
- În același folder lucrează mai multe sesiuni Claude, iar Razvan dă push separat. Nu presupune că toate modificările sunt ale tale.

## 2. Verifică

```bash
python3 .claude/skills/caravan-gata-de-push/scripts/verifica.py
```

Scriptul doar citește. Caută conflicte nerezolvate, fișiere JS cu erori de sintaxă, chei secrete și fișiere schimbate fără `?v=` nou.

**De ce contează `?v=`:** `sw.js` dă fișierele cu `?v=` direct din cache. Fără număr nou, telefoanele rămân pe codul vechi. Crește numărul în toate paginile care încarcă fișierul (`index.html`, `login.html`, `reset.html`, `plata-ok.html`, `demo.html`) și folosește același număr peste tot. Apoi rulează scriptul din nou.

Dacă modificarea se vede pe ecran, verifică și în browser, la lățime de telefon.

## 3. Commit

- Fă commit doar dacă utilizatorul l-a cerut. „Pot să dau push?” cere o verificare; dacă au rămas modificări nesalvate, întreabă.
- Adaugă fișierele pe nume (`git add js/ore.js index.html`), nu cu `git add -A`.
- Pune doar modificările acestei sesiuni. Ce vine din altă parte intră doar dacă utilizatorul a cerut „tot, și din alte sesiuni”; altfel spune ce ai lăsat afară.
- Dacă un fișier conține și modificări ale altcuiva, spune asta înainte de commit.
- Mesaj scurt, în română, despre ce se schimbă pentru oameni.
- Nu pune în commit chei secrete, date reale ale elevilor sau fișiere de probă.

## 4. Dacă nu merge push-ul

- **Sunt commituri noi pe GitHub:** arată ce conțin, apoi `git pull --no-rebase`, după ce modificările locale sunt salvate în commit.
- **Conflict:** citește ambele variante și păstrează ce a vrut fiecare. Dacă se exclud, întreabă utilizatorul. La `?v=` alege un număr mai mare decât ambele. Reia pasul 2 după rezolvare.
- Nu folosi `push --force`, `reset --hard`, `checkout -- .` sau `stash drop` fără acord explicit: pot șterge munca altcuiva.

## 5. Răspunde

Începe cu verdictul: „Da, poți da push” sau „Nu încă, pentru că…”. Apoi, pe scurt:

- ce pleacă la push;
- ce a rămas nesalvat și al cui pare;
- dacă vreo modificare are nevoie de SQL sau de o funcție nouă în Supabase care nu a fost pusă (skillul `caravan-supabase`).

La „am dat push, ce facem mai departe?”, confirmă întâi că push-ul a ajuns, apoi propune un singur pas următor din `PLAN-CARAVAN.md`. Nu repropune ce a amânat deja utilizatorul.
