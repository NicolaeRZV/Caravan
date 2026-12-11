-- =====================================================================
--  Caravan / AUSF – reguli de acces (Row Level Security)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor (vezi GHID-SUPABASE.md).
--  Nu șterge și nu modifică date: doar adaugă reguli și funcții.
--  Pentru anulare: supabase/rls-anulare.sql
-- =====================================================================
--
--  Pe scurt, după rulare:
--   • Fără cont nu se poate citi sau scrie nimic.
--   • Un elev își vede doar rândul lui din Voluntari (nu telefoanele altora)
--     și nu-și poate modifica orele aprobate sau rangul.
--   • Un elev se poate adăuga/scoate doar PE EL din lista unei activități
--     și din checklist.
--   • Un elev poate trimite ore spre aprobare, dar nu le poate aproba.
--     La activități, numărul de ore e luat din activitate, nu din ce trimite el.
--   • Responsabilul unei activități poate doar confirma/respinge prezența.
--   • Fondatorii (Privilegii = 'Owner') pot face tot ce fac și acum.
-- =====================================================================

begin;

-- ---------- Funcții ajutătoare ----------

-- Emailul utilizatorului logat (din tokenul trimis de aplicație), cu litere mici.
create or replace function public.ausf_my_email()
returns text
language sql stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- Este utilizatorul logat fondator (Owner)?
-- SECURITY DEFINER: citește Voluntari ocolind RLS, altfel regula s-ar verifica pe ea însăși.
create or replace function public.ausf_is_owner()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public."Voluntari"
    where lower(trim("Email")) = public.ausf_my_email()
      and "Privilegii" = 'Owner'
  )
$$;

-- Lista "a, b, c" → mulțime de elemente curățate, cu litere mici.
create or replace function public.ausf_list_items(t text)
returns text[]
language sql immutable
as $$
  select coalesce(array_agg(distinct lower(trim(x))), '{}')
  from unnest(string_to_array(coalesce(t, ''), ',')) as x
  where trim(x) <> ''
$$;

-- Între lista veche și cea nouă diferă cel mult emailul meu? (adăugat sau scos)
create or replace function public.ausf_only_self_changed(old_t text, new_t text)
returns boolean
language sql stable
as $$
  with o as (select unnest(public.ausf_list_items(old_t)) v),
       n as (select unnest(public.ausf_list_items(new_t)) v),
       diff as (
         (select v from o except select v from n)
         union
         (select v from n except select v from o)
       )
  select not exists (select 1 from diff where v <> public.ausf_my_email())
$$;

-- Doar coloanele din "allowed" s-au schimbat între rândul vechi și cel nou?
create or replace function public.ausf_only_columns_changed(old_row jsonb, new_row jsonb, allowed text[])
returns boolean
language sql immutable
as $$
  select (old_row - allowed) = (new_row - allowed)
$$;

-- Găsește emailul unui voluntar după nume (pentru responsabilii salvați ca nume).
-- Întoarce DOAR emailul, nu și alte date.
create or replace function public.ausf_email_by_name(p_name text)
returns text
language sql stable security definer
set search_path = public
as $$
  select lower(trim("Email")) from public."Voluntari"
  where lower(trim("NumeComplet")) = lower(trim(p_name))
  limit 1
$$;

revoke all on function public.ausf_email_by_name(text) from public, anon;
grant execute on function public.ausf_email_by_name(text) to authenticated;
revoke all on function public.ausf_is_owner() from public, anon;
grant execute on function public.ausf_is_owner() to authenticated;

-- =====================================================================
--  Voluntari
-- =====================================================================
alter table public."Voluntari" enable row level security;

drop policy if exists ausf_voluntari_select on public."Voluntari";
create policy ausf_voluntari_select on public."Voluntari"
  for select to authenticated
  using (lower(trim("Email")) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_voluntari_insert on public."Voluntari";
create policy ausf_voluntari_insert on public."Voluntari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (
      lower(trim("Email")) = public.ausf_my_email()
      and coalesce("Privilegii", 'Voluntar') = 'Voluntar'
      and coalesce("OreVoluntariat", 0) = 0
    )
  );

drop policy if exists ausf_voluntari_update on public."Voluntari";
create policy ausf_voluntari_update on public."Voluntari"
  for update to authenticated
  using (lower(trim("Email")) = public.ausf_my_email() or public.ausf_is_owner())
  with check (lower(trim("Email")) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_voluntari_delete on public."Voluntari";
create policy ausf_voluntari_delete on public."Voluntari"
  for delete to authenticated
  using (public.ausf_is_owner());

-- Un voluntar nu-și poate schimba singur: orele aprobate, rangul, emailul.
-- Table Editor / SQL Editor (fără JWT de utilizator), service_role, postgres și
-- supabase_admin pot modifica orice coloană. Sesiunile din aplicație
-- (authenticated / anon) rămân restricționate.
create or replace function public.ausf_voluntari_guard()
returns trigger
language plpgsql
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if jwt_role not in ('authenticated', 'anon')
     and (
       jwt_role = ''
       or jwt_role = 'service_role'
       or current_user::text in ('postgres', 'supabase_admin')
     ) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  if public.ausf_is_owner() then
    return new;
  end if;
  if not public.ausf_only_columns_changed(
       to_jsonb(old), to_jsonb(new),
       array['NumeComplet','Telefon','Disponibilitate','Departament','OreNeaprobate','OreNeaprobateV2']
     ) then
    raise exception 'Nu ai voie să modifici orele aprobate, rangul sau emailul.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_voluntari_guard on public."Voluntari";
create trigger ausf_voluntari_guard
  before update on public."Voluntari"
  for each row execute function public.ausf_voluntari_guard();

-- =====================================================================
--  Activitati
-- =====================================================================
alter table public."Activitati" enable row level security;

-- Reguli vechi, create înainte de Caravan: erau pentru rolul "public" (inclusiv fără cont)
-- și permiteau oricui să adauge/șteargă activități. Le înlocuiesc regulile ausf_ de mai jos.
drop policy if exists "Owners can delete activitati" on public."Activitati";
drop policy if exists "Owners can insert activitati" on public."Activitati";
drop policy if exists "Voluntari can Update activitati" on public."Activitati";
drop policy if exists "Voluntari can select activitati" on public."Activitati";

drop policy if exists ausf_activitati_select on public."Activitati";
create policy ausf_activitati_select on public."Activitati"
  for select to authenticated using (true);

drop policy if exists ausf_activitati_insert on public."Activitati";
create policy ausf_activitati_insert on public."Activitati"
  for insert to authenticated with check (public.ausf_is_owner());

drop policy if exists ausf_activitati_update on public."Activitati";
create policy ausf_activitati_update on public."Activitati"
  for update to authenticated using (true) with check (true);

drop policy if exists ausf_activitati_delete on public."Activitati";
create policy ausf_activitati_delete on public."Activitati"
  for delete to authenticated using (public.ausf_is_owner());

-- Un voluntar poate modifica doar lista de participanți, și doar cu propriul email.
create or replace function public.ausf_activitati_guard()
returns trigger
language plpgsql
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if not public.ausf_only_columns_changed(to_jsonb(old), to_jsonb(new), array['Participanti'])
     or not public.ausf_only_self_changed(old."Participanti", new."Participanti") then
    raise exception 'Te poți înscrie sau retrage doar pe tine.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_activitati_guard on public."Activitati";
create trigger ausf_activitati_guard
  before update on public."Activitati"
  for each row execute function public.ausf_activitati_guard();

-- =====================================================================
--  ChecklistACTIVITYS
-- =====================================================================
alter table public."ChecklistACTIVITYS" enable row level security;

drop policy if exists ausf_checklist_select on public."ChecklistACTIVITYS";
create policy ausf_checklist_select on public."ChecklistACTIVITYS"
  for select to authenticated using (true);

drop policy if exists ausf_checklist_insert on public."ChecklistACTIVITYS";
create policy ausf_checklist_insert on public."ChecklistACTIVITYS"
  for insert to authenticated with check (public.ausf_is_owner());

drop policy if exists ausf_checklist_update on public."ChecklistACTIVITYS";
create policy ausf_checklist_update on public."ChecklistACTIVITYS"
  for update to authenticated using (true) with check (true);

drop policy if exists ausf_checklist_delete on public."ChecklistACTIVITYS";
create policy ausf_checklist_delete on public."ChecklistACTIVITYS"
  for delete to authenticated using (public.ausf_is_owner());

-- Un voluntar poate muta doar propriul email între "In progress" și "Finisshed list".
create or replace function public.ausf_checklist_guard()
returns trigger
language plpgsql
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if not public.ausf_only_columns_changed(to_jsonb(old), to_jsonb(new), array['Finisshed list','In progress'])
     or not public.ausf_only_self_changed(old."Finisshed list", new."Finisshed list")
     or not public.ausf_only_self_changed(old."In progress", new."In progress") then
    raise exception 'Poți bifa doar propriile sarcini.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_checklist_guard on public."ChecklistACTIVITYS";
create trigger ausf_checklist_guard
  before update on public."ChecklistACTIVITYS"
  for each row execute function public.ausf_checklist_guard();

-- =====================================================================
--  Participari
-- =====================================================================
alter table public."Participari" enable row level security;

drop policy if exists ausf_participari_select on public."Participari";
create policy ausf_participari_select on public."Participari"
  for select to authenticated
  using (
    lower(trim("VolunteerEmail")) = public.ausf_my_email()
    or lower(trim("Organiser")) = public.ausf_my_email()
    or public.ausf_is_owner()
  );

drop policy if exists ausf_participari_insert on public."Participari";
create policy ausf_participari_insert on public."Participari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (lower(trim("VolunteerEmail")) = public.ausf_my_email() and "Status" = 'Pending')
  );

drop policy if exists ausf_participari_update on public."Participari";
create policy ausf_participari_update on public."Participari"
  for update to authenticated
  using (lower(trim("Organiser")) = public.ausf_my_email() or public.ausf_is_owner())
  with check (lower(trim("Organiser")) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_participari_delete on public."Participari";
create policy ausf_participari_delete on public."Participari"
  for delete to authenticated using (public.ausf_is_owner());

-- La înscriere: orele și numele vin din activitate, nu din ce trimite elevul.
create or replace function public.ausf_participari_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  act record;
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if new."ActivityId" is not null then
    select "Nume", "Ore" into act from public."Activitati" where id = new."ActivityId";
    if not found then
      raise exception 'Activitatea nu există.' using errcode = '23503';
    end if;
    new."Hours" := act."Ore";
    new."ActivityName" := act."Nume";
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_participari_before_insert on public."Participari";
create trigger ausf_participari_before_insert
  before insert on public."Participari"
  for each row execute function public.ausf_participari_before_insert();

-- Responsabilul poate schimba doar coloana de confirmare a prezenței.
create or replace function public.ausf_participari_guard()
returns trigger
language plpgsql
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if not public.ausf_only_columns_changed(
       to_jsonb(old), to_jsonb(new), array['Organiser Aproved','OrganiserApproved']
     ) then
    raise exception 'Poți doar confirma sau respinge prezența.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_participari_guard on public."Participari";
create trigger ausf_participari_guard
  before update on public."Participari"
  for each row execute function public.ausf_participari_guard();

commit;
