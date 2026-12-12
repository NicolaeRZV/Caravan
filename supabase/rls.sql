begin;

create or replace function public.ausf_my_email()
returns text
language sql stable
as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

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

create or replace function public.ausf_list_items(t text)
returns text[]
language sql immutable
as $$
  select coalesce(array_agg(distinct lower(trim(x))), '{}')
  from unnest(string_to_array(coalesce(t, ''), ',')) as x
  where trim(x) <> ''
$$;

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

create or replace function public.ausf_only_columns_changed(old_row jsonb, new_row jsonb, allowed text[])
returns boolean
language sql immutable
as $$
  select (old_row - allowed) = (new_row - allowed)
$$;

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

  -- Singura excepție: penalizarea „nu a venit”, pusă de ausf_penalizare_absenta.
  -- Exact −2 la OreVoluntariat (poate deveni negativ). OreNeaprobate poate scădea
  -- odată cu orele rămase în așteptare. Rangul, emailul și celelalte coloane, nu.
  -- Flagul e local tranzacției și nu poate fi setat din cererea elevului.
  if coalesce(current_setting('ausf.penalizare_absenta', true), '') <> ''
     and coalesce(new."OreVoluntariat", 0) = coalesce(old."OreVoluntariat", 0) - 2
     and public.ausf_only_columns_changed(
          to_jsonb(old), to_jsonb(new),
          array['OreVoluntariat','OreNeaprobate']
        )
  then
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

alter table public."Activitati" enable row level security;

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

create or replace function public.ausf_participari_guard()
returns trigger
language plpgsql
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;

  -- Absența (valoarea Absent) o poate scrie doar ausf_penalizare_absenta,
  -- împreună cu Status = Declined, o singură dată, cât timp e în așteptare.
  if coalesce(current_setting('ausf.penalizare_absenta', true), '') = old.id::text then
    if old."Status" is distinct from 'Pending'
       or coalesce(old."Organiser Aproved", '') = 'Absent'
       or new."Status" is distinct from 'Declined'
       or coalesce(new."Organiser Aproved", '') is distinct from 'Absent'
       or not public.ausf_only_columns_changed(
            to_jsonb(old), to_jsonb(new),
            array['Organiser Aproved','OrganiserApproved','Status']
          )
    then
      raise exception 'Penalizarea de absență nu este permisă.'
        using errcode = '42501';
    end if;
    return new;
  end if;

  if coalesce(new."Organiser Aproved", '') = 'Absent' then
    raise exception 'Absența se marchează cu penalizarea de 2 ore.'
      using errcode = '42501';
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

-- Organizatorul (același care poate respinge prezența) sau un fondator marchează
-- „nu a venit”. Orele aprobate scad cu 2, o singură dată pe participare:
-- ausf_ore_calculate numără fiecare rând Absent o dată, iar triggerul de ore
-- rescrie OreVoluntariat. Dacă acel trigger nu e prezent, scăderea de exact −2
-- trece prin excepția din ausf_voluntari_guard.
create or replace function public.ausf_penalizare_absenta(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  part record;
  me text := public.ausf_my_email();
  ore_inainte numeric;
  ore_dupa numeric;
  gasit boolean;
begin
  if p_id is null then
    raise exception 'Lipsește participarea.' using errcode = '22023';
  end if;

  select * into part
  from public."Participari"
  where id = p_id
  for update;

  if not found then
    raise exception 'Participarea nu există.' using errcode = '23503';
  end if;

  if not public.ausf_is_owner()
     and lower(trim(coalesce(part."Organiser", ''))) is distinct from me then
    raise exception 'Doar organizatorul activității poate marca absența.'
      using errcode = '42501';
  end if;

  if coalesce(trim(part."VolunteerEmail"), '') = '' then
    raise exception 'Participarea nu are un voluntar.' using errcode = '23514';
  end if;

  if coalesce(part."Organiser Aproved", '') = 'Absent' then
    select coalesce("OreVoluntariat", 0) into ore_dupa
    from public."Voluntari"
    where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));
    return jsonb_build_object('ore', coalesce(ore_dupa, 0), 'aplicat', false);
  end if;

  if part."ActivityId" is null then
    raise exception 'Penalizarea este pentru absența de la o activitate.'
      using errcode = '42501';
  end if;

  if part."Status" is distinct from 'Pending'
     or coalesce(part."Organiser Aproved", 'Pending') not in ('Pending', 'pending') then
    raise exception 'Poți marca „nu a venit” doar pentru o înscriere în așteptare.'
      using errcode = '42501';
  end if;

  perform set_config('ausf.penalizare_absenta', p_id::text, true);

  select coalesce("OreVoluntariat", 0) into ore_inainte
  from public."Voluntari"
  where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));
  gasit := found;

  update public."Participari"
     set "Organiser Aproved" = 'Absent',
         "Status" = 'Declined'
   where id = p_id;

  begin
    perform public.ausf_ore_reimprospateaza(part."VolunteerEmail");
  exception
    when undefined_function then
      null;
  end;

  select coalesce("OreVoluntariat", 0) into ore_dupa
  from public."Voluntari"
  where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));

  if gasit and ore_dupa is not distinct from ore_inainte then
    update public."Voluntari"
       set "OreVoluntariat" = coalesce("OreVoluntariat", 0) - 2,
           "OreNeaprobate" = greatest(0, coalesce("OreNeaprobate", 0) - coalesce(part."Hours", 0))
     where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));
    select coalesce("OreVoluntariat", 0) into ore_dupa
    from public."Voluntari"
    where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));
  end if;

  return jsonb_build_object('ore', coalesce(ore_dupa, 0), 'aplicat', true);
end;
$$;

revoke all on function public.ausf_penalizare_absenta(bigint) from public, anon;
grant execute on function public.ausf_penalizare_absenta(bigint) to authenticated;

drop trigger if exists ausf_participari_guard on public."Participari";
create trigger ausf_participari_guard
  before update on public."Participari"
  for each row execute function public.ausf_participari_guard();

commit;
