-- =====================================================================
--  Caravan / AUSF – Curățenie în baza de date (12 dec. 2026)
--  Rulat o dată în Supabase → SQL Editor (12 dec. 2026). Nu-l mai rula.
--  ATENȚIE: șterge lucruri care nu se pot recupera (vezi mai jos).
--  Totul rulează într-o singură tranzacție: dacă ceva nu iese cum trebuie,
--  nu se schimbă nimic.
-- =====================================================================
--
--  1. Șterge tabelul „Role Permisions” (gol, nefolosit).
--  2. Șterge funcția ausf_my_approved_hours (nu o mai folosește nimic).
--  3. Șterge din Voluntari coloanele „Suma Plata” (0 la toți), „Data Plata”
--     și „UUID” (goale la toți). Cotizația e acum în tabelul Cotizatii.
--  4. Șterge participările de test la activități care nu mai există
--     (TR2, TEST2, TeRogSaMergi, Cook ștearsă) – 12 rânduri. Orele elevilor
--     se recalculează singure.
--  5. Regulă nouă: când se șterge o activitate, se șterg și participările ei
--     „în așteptare”. Cele aprobate sau respinse rămân (orele nu se pierd).
--
--  Nu atinge: voluntariatul extern (participări fără activitate legată),
--  extensia pg_cron, contul de login fără profil.
-- =====================================================================

begin;

-- 1
drop table if exists public."Role Permisions";

-- 2
drop function if exists public.ausf_my_approved_hours();

-- 3
alter table public."Voluntari"
  drop column if exists "Suma Plata",
  drop column if exists "Data Plata",
  drop column if exists "UUID";

-- 4 (se oprește dacă găsește alt număr de rânduri decât cel verificat)
do $$
declare n int;
begin
  select count(*) into n
  from public."Participari" p
  where p."ActivityId" is not null
    and not exists (select 1 from public."Activitati" a where a.id = p."ActivityId");
  if n <> 12 then
    raise exception 'Mă așteptam la 12 participări de test, am găsit %. Nu șterg nimic.', n;
  end if;

  delete from public."Participari" p
  where p."ActivityId" is not null
    and not exists (select 1 from public."Activitati" a where a.id = p."ActivityId");
end $$;

-- 5
create or replace function public.ausf_activitati_after_delete()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public."Participari"
  where "ActivityId" = old.id
    and "Status" = 'Pending';
  return null;
end;
$$;

revoke all on function public.ausf_activitati_after_delete() from public, anon, authenticated;

drop trigger if exists ausf_activitati_after_delete on public."Activitati";
create trigger ausf_activitati_after_delete
  after delete on public."Activitati"
  for each row execute function public.ausf_activitati_after_delete();

commit;
