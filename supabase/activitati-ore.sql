-- =====================================================================
--  Caravan / AUSF – Orele unei activități pot avea zecimale (ex. 2,5)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Nu șterge date: orele existente rămân la fel (3 devine 3,0).
--  Înainte coloana Activitati."Ore" era număr întreg (smallint), deși
--  formularul permite jumătăți de oră, așa că 2,5 dădea eroare la salvare.
-- =====================================================================

begin;

alter table public."Activitati"
  alter column "Ore" type numeric(4,1);

commit;
