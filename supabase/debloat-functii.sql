-- =====================================================================
--  Caravan / AUSF – Curățenie în codul funcțiilor din baza de date
--  Rulat o dată în Supabase → SQL Editor (13 dec. 2026). Nu-l mai rula.
--  Nu modifică date și nu schimbă regulile: doar scoate comentarii și cod
--  care nu se mai execută niciodată.
-- =====================================================================
--
--  1. ausf_activitati_guard, ausf_hk_before_update, ausf_participari_guard,
--     ausf_voluntari_guard: fără comentarii în cod.
--  2. ausf_penalizare_absenta: scoase recalcularea manuală a orelor și
--     „planul B” cu −2 ore. Orele se recalculează deja singure (triggerul de
--     pe Participari + ausf_ore_calculate, care scade 2 ore la fiecare absență),
--     așa că planul B nu ajungea niciodată să ruleze.
--  3. ausf_voluntari_guard: scoasă excepția pentru planul B de mai sus
--     (era singurul care o folosea).
--  4. ausf_sef_pe folosește ausf_list_items; ausf_lista_dep (o copie) e ștearsă.
--  5. ausf_participari_guard și ausf_voluntari_guard primesc search_path fix,
--     ca celelalte funcții.
-- =====================================================================

begin;

create or replace function public.ausf_activitati_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if jwt_role not in ('authenticated', 'anon')
     and (jwt_role = '' or jwt_role = 'service_role' or current_user::text in ('postgres', 'supabase_admin')) then
    return new;
  end if;
  if public.ausf_is_owner() then
    return new;
  end if;
  if public.ausf_sef_pe(old."Departament") and public.ausf_sef_pe(new."Departament") then
    if public.ausf_adauga_pe_altii(old."Participanti", new."Participanti") then
      raise exception 'Doar fondatorii pot adăuga alți participanți.' using errcode = '42501';
    end if;
    new."FacilitatorEmail" := coalesce(old."FacilitatorEmail", public.ausf_my_email());
    return new;
  end if;
  if not public.ausf_only_columns_changed(to_jsonb(old), to_jsonb(new), array['Participanti'])
     or not public.ausf_only_self_changed(old."Participanti", new."Participanti") then
    raise exception 'Te poți înscrie sau retrage doar pe tine.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.ausf_hk_before_update()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.ausf_is_owner() then
    if new.status = 'Finalizat' and old.status <> 'Finalizat' then
      new.finalizat_la := now();
    end if;
    return new;
  end if;
  if old.status = 'Finalizat'
     or new.status not in ('Inscris', 'Retras')
     or (to_jsonb(old) - 'status') <> (to_jsonb(new) - 'status') then
    raise exception 'Poți doar să te retragi de la hackathon.' using errcode = '42501';
  end if;
  if new.status = 'Inscris' and old.status = 'Retras'
     and not exists (select 1 from public.hackathoane where id = new.hackathon_id and inscrieri_deschise) then
    raise exception 'Înscrierile la acest hackathon nu sunt deschise.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.ausf_participari_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if coalesce(current_setting('ausf.penalizare_absenta', true), '') = old.id::text then
    if old."Status" is distinct from 'Pending'
       or coalesce(old."Organiser Aproved", '') = 'Absent'
       or new."Status" is distinct from 'Declined'
       or coalesce(new."Organiser Aproved", '') is distinct from 'Absent'
       or not public.ausf_only_columns_changed(
            to_jsonb(old), to_jsonb(new), array['Organiser Aproved','OrganiserApproved','Status']) then
      raise exception 'Penalizarea de absență nu este permisă.' using errcode = '42501';
    end if;
    return new;
  end if;
  if coalesce(new."Organiser Aproved", '') = 'Absent' then
    raise exception 'Absența se marchează cu penalizarea de 2 ore.' using errcode = '42501';
  end if;
  if not public.ausf_only_columns_changed(
       to_jsonb(old), to_jsonb(new), array['Organiser Aproved','OrganiserApproved']) then
    raise exception 'Poți doar confirma sau respinge prezența.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.ausf_voluntari_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if jwt_role not in ('authenticated', 'anon')
     and (jwt_role = '' or jwt_role = 'service_role' or current_user::text in ('postgres', 'supabase_admin')) then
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
       array['NumeComplet','Telefon','Disponibilitate','Departament','OreNeaprobate','OreNeaprobateV2']) then
    raise exception 'Nu ai voie să modifici orele aprobate, rangul sau emailul.' using errcode = '42501';
  end if;
  return new;
end;
$$;

create or replace function public.ausf_penalizare_absenta(p_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  part record;
  me text := public.ausf_my_email();
  ore_dupa numeric;
begin
  if p_id is null then
    raise exception 'Lipsește participarea.' using errcode = '22023';
  end if;
  select * into part from public."Participari" where id = p_id for update;
  if not found then
    raise exception 'Participarea nu există.' using errcode = '23503';
  end if;
  if not public.ausf_is_owner() and lower(trim(coalesce(part."Organiser", ''))) is distinct from me then
    raise exception 'Doar organizatorul activității poate marca absența.' using errcode = '42501';
  end if;
  if coalesce(trim(part."VolunteerEmail"), '') = '' then
    raise exception 'Participarea nu are un voluntar.' using errcode = '23514';
  end if;
  if coalesce(part."Organiser Aproved", '') <> 'Absent' then
    if part."ActivityId" is null then
      raise exception 'Penalizarea este pentru absența de la o activitate.' using errcode = '42501';
    end if;
    if part."Status" is distinct from 'Pending'
       or coalesce(part."Organiser Aproved", 'Pending') not in ('Pending', 'pending') then
      raise exception 'Poți marca „nu a venit” doar pentru o înscriere în așteptare.' using errcode = '42501';
    end if;
    perform set_config('ausf.penalizare_absenta', p_id::text, true);
    update public."Participari"
    set "Organiser Aproved" = 'Absent', "Status" = 'Declined'
    where id = p_id;
  end if;
  select coalesce("OreVoluntariat", 0) into ore_dupa
  from public."Voluntari"
  where lower(trim("Email")) = lower(trim(part."VolunteerEmail"));
  return jsonb_build_object(
    'ore', coalesce(ore_dupa, 0),
    'aplicat', coalesce(part."Organiser Aproved", '') <> 'Absent');
end;
$$;

create or replace function public.ausf_sef_pe(p_departamente text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.ausf_is_facilitator() and exists (
    select 1 from public."Voluntari" v
    where lower(trim(v."Email")) = public.ausf_my_email()
      and public.ausf_list_items(v."DepartamenteSef") && public.ausf_list_items(p_departamente)
  )
$$;

drop function if exists public.ausf_lista_dep(text);

commit;
