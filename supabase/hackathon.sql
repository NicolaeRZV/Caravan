-- =====================================================================
--  Caravan / AUSF – Hackathon și certificat (Etapa 3)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, DUPĂ supabase/rls.sql.
--  Creează tabelele "hackathoane", "hackathon_inscrieri", "certificate"
--  și regulile lor. Nu modifică și nu șterge date existente.
-- =====================================================================
--
--  Cum funcționează:
--   • Fondatorii creează o sesiune de hackathon (început de primăvară sau de
--     toamnă) și deschid înscrierile.
--   • Un elev se poate înscrie doar cât înscrierile sunt deschise și doar dacă
--     are cel puțin 90 de ore aprobate (verificat aici, pe server).
--   • La final, fondatorul trece orele de hackathon (20–30). Ele se adaugă
--     automat la orele de ACTIVITĂȚI ale elevului (Voluntari.OreVoluntariat).
--   • Certificatul îl emit doar fondatorii; elevul îl poate vedea și tipări.
-- =====================================================================

begin;

-- Aceleași funcții ca în rls.sql (repetate ca fișierul să meargă și singur).
create or replace function public.ausf_my_email()
returns text language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.ausf_is_owner()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public."Voluntari"
    where lower(trim("Email")) = public.ausf_my_email() and "Privilegii" = 'Owner'
  )
$$;

-- Orele aprobate ale utilizatorului logat (activități + voluntariat).
create or replace function public.ausf_my_approved_hours()
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(coalesce("OreVoluntariat", 0)::numeric + coalesce("OreAprobateV2", 0)::numeric), 0)
  from public."Voluntari"
  where lower(trim("Email")) = public.ausf_my_email()
$$;

revoke all on function public.ausf_my_approved_hours() from public, anon;
grant execute on function public.ausf_my_approved_hours() to authenticated;

-- ---------- Tabele ----------
create table if not exists public.hackathoane (
  id                  bigint generated always as identity primary key,
  nume                text not null check (char_length(nume) between 3 and 120),
  sezon               text not null check (sezon in ('primavara', 'toamna')),
  data_start          date not null,
  data_sfarsit        date not null,
  inscrieri_deschise  boolean not null default false,
  creat_la            timestamptz not null default now(),
  check (data_sfarsit >= data_start)
);

create table if not exists public.hackathon_inscrieri (
  id            bigint generated always as identity primary key,
  hackathon_id  bigint not null references public.hackathoane(id) on delete cascade,
  email         text not null default public.ausf_my_email(),
  nume          text,
  status        text not null default 'Inscris'
                check (status in ('Inscris', 'Finalizat', 'Retras')),
  ore_aprobate  numeric(5,1) not null default 0 check (ore_aprobate between 0 and 40),
  finalizat_la  timestamptz,
  creat_la      timestamptz not null default now()
);

create unique index if not exists hackathon_inscrieri_unic
  on public.hackathon_inscrieri (hackathon_id, lower(email));

create table if not exists public.certificate (
  id             bigint generated always as identity primary key,
  email          text not null,
  nume           text not null,
  cod            text not null unique
                 default ('AUSF-' || to_char(now(), 'YYYY') || '-' || upper(substr(md5(random()::text || clock_timestamp()::text), 1, 6))),
  ore_total      numeric(6,1),
  data_emiterii  date not null default current_date,
  emis_de        text default public.ausf_my_email(),
  creat_la       timestamptz not null default now()
);

create unique index if not exists certificate_email_unic on public.certificate (lower(email));

-- ---------- Reguli: hackathoane ----------
alter table public.hackathoane enable row level security;

drop policy if exists ausf_hackathoane_select on public.hackathoane;
create policy ausf_hackathoane_select on public.hackathoane
  for select to authenticated using (true);

drop policy if exists ausf_hackathoane_write on public.hackathoane;
create policy ausf_hackathoane_write on public.hackathoane
  for all to authenticated
  using (public.ausf_is_owner()) with check (public.ausf_is_owner());

-- ---------- Reguli: hackathon_inscrieri ----------
alter table public.hackathon_inscrieri enable row level security;

drop policy if exists ausf_hk_inscrieri_select on public.hackathon_inscrieri;
create policy ausf_hk_inscrieri_select on public.hackathon_inscrieri
  for select to authenticated
  using (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_hk_inscrieri_insert on public.hackathon_inscrieri;
create policy ausf_hk_inscrieri_insert on public.hackathon_inscrieri
  for insert to authenticated
  with check (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_hk_inscrieri_update on public.hackathon_inscrieri;
create policy ausf_hk_inscrieri_update on public.hackathon_inscrieri
  for update to authenticated
  using (lower(email) = public.ausf_my_email() or public.ausf_is_owner())
  with check (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_hk_inscrieri_delete on public.hackathon_inscrieri;
create policy ausf_hk_inscrieri_delete on public.hackathon_inscrieri
  for delete to authenticated using (public.ausf_is_owner());

-- La înscriere (elev): sesiune deschisă, minim 90 de ore, fără ore trecute de el.
create or replace function public.ausf_hk_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  deschis boolean;
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  select inscrieri_deschise into deschis from public.hackathoane where id = new.hackathon_id;
  if not coalesce(deschis, false) then
    raise exception 'Înscrierile la acest hackathon nu sunt deschise.' using errcode = '42501';
  end if;
  if public.ausf_my_approved_hours() < 90 then
    raise exception 'Te poți înscrie la hackathon de la 90 de ore aprobate.' using errcode = '42501';
  end if;
  new.email := public.ausf_my_email();
  new.status := 'Inscris';
  new.ore_aprobate := 0;
  new.finalizat_la := null;
  return new;
end;
$$;

drop trigger if exists ausf_hk_before_insert on public.hackathon_inscrieri;
create trigger ausf_hk_before_insert
  before insert on public.hackathon_inscrieri
  for each row execute function public.ausf_hk_before_insert();

-- Elevul poate doar să se retragă (sau să revină) cât e „Inscris”; restul îl fac fondatorii.
create or replace function public.ausf_hk_before_update()
returns trigger language plpgsql as $$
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
  -- Revenirea după retragere: doar cât înscrierile sunt încă deschise.
  if new.status = 'Inscris' and old.status = 'Retras' and not exists (
       select 1 from public.hackathoane where id = new.hackathon_id and inscrieri_deschise
     ) then
    raise exception 'Înscrierile la acest hackathon nu sunt deschise.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_hk_before_update on public.hackathon_inscrieri;
create trigger ausf_hk_before_update
  before update on public.hackathon_inscrieri
  for each row execute function public.ausf_hk_before_update();

-- Orele de hackathon se adaugă (sau se scad) la orele de activități ale elevului.
create or replace function public.ausf_hk_sync_hours()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  delta numeric;
  who text;
begin
  if tg_op = 'DELETE' then
    delta := -old.ore_aprobate;
    who := old.email;
  else
    delta := new.ore_aprobate - coalesce(old.ore_aprobate, 0);
    who := new.email;
  end if;
  if delta <> 0 then
    update public."Voluntari"
       set "OreVoluntariat" = coalesce("OreVoluntariat", 0) + delta
     where lower(trim("Email")) = lower(trim(who));
  end if;
  return null;
end;
$$;

drop trigger if exists ausf_hk_sync_hours on public.hackathon_inscrieri;
create trigger ausf_hk_sync_hours
  after update of ore_aprobate or delete on public.hackathon_inscrieri
  for each row execute function public.ausf_hk_sync_hours();

-- ---------- Reguli: certificate ----------
alter table public.certificate enable row level security;

drop policy if exists ausf_certificate_select on public.certificate;
create policy ausf_certificate_select on public.certificate
  for select to authenticated
  using (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_certificate_write on public.certificate;
create policy ausf_certificate_write on public.certificate
  for all to authenticated
  using (public.ausf_is_owner()) with check (public.ausf_is_owner());

commit;
