-- Adaugă data la care a avut loc voluntariatul (sau activitatea) în tabelul Participari.
-- Sigur: doar adaugă o coloană nouă, goală; nu modifică și nu șterge date.
-- Se rulează o singură dată în Supabase → SQL Editor.
alter table public."Participari"
  add column if not exists "DataActivitate" date;
