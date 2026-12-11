-- Anulează supabase/rls.sql (revine la situația de dinainte: FĂRĂ protecție).
-- Folosește doar dacă ceva nu merge după rulare și ai nevoie urgent de aplicație.
begin;

drop trigger if exists ausf_voluntari_guard on public."Voluntari";
drop trigger if exists ausf_activitati_guard on public."Activitati";
drop trigger if exists ausf_checklist_guard on public."ChecklistACTIVITYS";
drop trigger if exists ausf_participari_guard on public."Participari";
drop trigger if exists ausf_participari_before_insert on public."Participari";

drop policy if exists ausf_voluntari_select on public."Voluntari";
drop policy if exists ausf_voluntari_insert on public."Voluntari";
drop policy if exists ausf_voluntari_update on public."Voluntari";
drop policy if exists ausf_voluntari_delete on public."Voluntari";
drop policy if exists ausf_activitati_select on public."Activitati";
drop policy if exists ausf_activitati_insert on public."Activitati";
drop policy if exists ausf_activitati_update on public."Activitati";
drop policy if exists ausf_activitati_delete on public."Activitati";
drop policy if exists ausf_checklist_select on public."ChecklistACTIVITYS";
drop policy if exists ausf_checklist_insert on public."ChecklistACTIVITYS";
drop policy if exists ausf_checklist_update on public."ChecklistACTIVITYS";
drop policy if exists ausf_checklist_delete on public."ChecklistACTIVITYS";
drop policy if exists ausf_participari_select on public."Participari";
drop policy if exists ausf_participari_insert on public."Participari";
drop policy if exists ausf_participari_update on public."Participari";
drop policy if exists ausf_participari_delete on public."Participari";

alter table public."Voluntari" disable row level security;
alter table public."Activitati" disable row level security;
alter table public."ChecklistACTIVITYS" disable row level security;
alter table public."Participari" disable row level security;

commit;
