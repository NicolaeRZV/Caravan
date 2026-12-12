-- Pasul 22 – Departamente și facilitatori șefi
--
-- Ce face:
-- 1. Un facilitator poate fi în mai multe departamente ("Departament" ține o
--    listă cu virgulă, ex.: "Fun, STEAM").
-- 2. Coloană nouă "DepartamenteSef": departamentele la care omul e șef.
-- 3. Doar fondatorii și șefii unui departament adaugă, modifică sau șterg
--    activitățile acelui departament. Ceilalți facilitatori nu mai pot adăuga
--    activități, dar văd tot și confirmă prezența la activitățile unde sunt
--    responsabili (asta nu se schimbă).
-- 4. Departamentele și șefia le schimbă doar fondatorii.
-- 5. „Minte sănătoasă” devine „Cooking”, în oameni și în activități.
-- Nu șterge nimic.

begin;

alter table public."Voluntari" add column if not exists "DepartamenteSef" text;

-- Lista de departamente dintr-un text cu virgulă, scrisă mic și fără spații.
create or replace function public.ausf_lista_dep(p text)
returns text[]
language sql immutable
set search_path = public
as $$
  select coalesce(array_agg(lower(trim(x))), '{}')
  from unnest(string_to_array(coalesce(p, ''), ',')) as t(x)
  where trim(x) <> ''
$$;

-- Adevărat dacă cel logat e facilitator și e șef la cel puțin unul dintre
-- departamentele date.
create or replace function public.ausf_sef_pe(p_departamente text)
returns boolean
language sql stable security definer
set search_path = public
as $$
  select public.ausf_is_facilitator() and exists (
    select 1 from public."Voluntari" v
    where lower(trim(v."Email")) = public.ausf_my_email()
      and public.ausf_lista_dep(v."DepartamenteSef") && public.ausf_lista_dep(p_departamente)
  )
$$;

revoke all on function public.ausf_lista_dep(text) from public, anon;
grant execute on function public.ausf_lista_dep(text) to authenticated;
revoke all on function public.ausf_sef_pe(text) from public, anon;
grant execute on function public.ausf_sef_pe(text) to authenticated;

-- Cine adaugă și cine șterge activități.
drop policy if exists ausf_activitati_insert on public."Activitati";
create policy ausf_activitati_insert on public."Activitati"
  for insert to authenticated
  with check (public.ausf_is_owner() or public.ausf_sef_pe("Departament"));

drop policy if exists ausf_activitati_delete on public."Activitati";
create policy ausf_activitati_delete on public."Activitati"
  for delete to authenticated
  using (public.ausf_is_owner() or public.ausf_sef_pe("Departament"));

-- Cine modifică activități: fondatorul; șeful, dacă activitatea e și rămâne
-- în departamentul lui; ceilalți doar se înscriu sau se retrag pe ei.
create or replace function public.ausf_activitati_guard()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  -- Editorul SQL din Supabase și serverul trec fără verificare.
  if jwt_role not in ('authenticated', 'anon')
     and (jwt_role = '' or jwt_role = 'service_role'
          or current_user::text in ('postgres', 'supabase_admin')) then
    return new;
  end if;
  if public.ausf_is_owner() then
    return new;
  end if;
  if public.ausf_sef_pe(old."Departament") and public.ausf_sef_pe(new."Departament") then
    if public.ausf_adauga_pe_altii(old."Participanti", new."Participanti") then
      raise exception 'Doar fondatorii pot adăuga alți participanți.'
        using errcode = '42501';
    end if;
    new."FacilitatorEmail" := coalesce(old."FacilitatorEmail", public.ausf_my_email());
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

revoke all on function public.ausf_activitati_guard() from public, anon, authenticated;

-- Departamentele și șefia le pune doar fondatorul.
create or replace function public.ausf_voluntari_departamente()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  jwt_role text := coalesce(auth.role(), '');
begin
  if jwt_role not in ('authenticated', 'anon')
     and (jwt_role = '' or jwt_role = 'service_role'
          or current_user::text in ('postgres', 'supabase_admin')) then
    return new;
  end if;
  if public.ausf_is_owner() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new."Departament" := null;
    new."DepartamenteSef" := null;
    return new;
  end if;
  if new."Departament" is distinct from old."Departament"
     or new."DepartamenteSef" is distinct from old."DepartamenteSef" then
    raise exception 'Departamentele le schimbă doar fondatorii.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function public.ausf_voluntari_departamente() from public, anon, authenticated;

drop trigger if exists ausf_voluntari_departamente on public."Voluntari";
create trigger ausf_voluntari_departamente
  before insert or update on public."Voluntari"
  for each row execute function public.ausf_voluntari_departamente();

-- „Minte sănătoasă” devine „Cooking”.
update public."Voluntari" v
   set "Departament" = (
     select string_agg(case when lower(trim(x)) in ('minte sanatoasa', 'minte sănătoasă') then 'Cooking' else trim(x) end, ', ' order by n)
     from unnest(string_to_array(v."Departament", ',')) with ordinality as t(x, n)
     where trim(x) <> '')
 where v."Departament" ilike '%minte s%';

update public."Activitati" a
   set "Departament" = (
     select string_agg(case when lower(trim(x)) in ('minte sanatoasa', 'minte sănătoasă') then 'Cooking' else trim(x) end, ', ' order by n)
     from unnest(string_to_array(a."Departament", ',')) with ordinality as t(x, n)
     where trim(x) <> '')
 where a."Departament" ilike '%minte s%';

commit;
