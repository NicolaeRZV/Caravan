-- =====================================================================
--  Caravan / AUSF – Cotizația (Etapa 2)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, DUPĂ supabase/rls.sql.
--  Creează: tabelul "Cotizatii", spațiul privat pentru dovezi ("dovezi-plati")
--  și regulile de acces. Nu modifică și nu șterge date existente.
-- =====================================================================
--
--  Cum funcționează:
--   • Elevul notează plata (suma, data, perioada de 3 luni) și încarcă dovada
--     (poză sau PDF). Plata apare „În verificare".
--   • Un fondator vede dovada și apasă Confirmă sau Respinge.
--   • Doar plățile confirmate contează la „la zi / restanță".
--   • Elevul își vede doar plățile lui; dovezile nu sunt publice.
-- =====================================================================

begin;

-- Aceleași funcții ca în rls.sql (repetate aici ca fișierul să meargă și singur).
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

-- ---------- Tabelul ----------
create table if not exists public."Cotizatii" (
  id              bigint generated always as identity primary key,
  user_id         uuid default auth.uid(),
  email           text not null default public.ausf_my_email(),
  suma            numeric(10,2) not null check (suma > 0 and suma <= 10000),
  data_platii     date not null default current_date,
  perioada_start  date not null,                     -- prima zi a primei luni plătite
  perioada_luni   integer not null default 3 check (perioada_luni between 1 and 12),
  dovada_path     text,                              -- fișierul din spațiul "dovezi-plati"
  nota            text check (char_length(nota) <= 300),
  status          text not null default 'In verificare'
                  check (status in ('In verificare', 'Confirmata', 'Respinsa')),
  motiv_respingere text,
  verificat_de    text,
  verificat_la    timestamptz,
  creat_la        timestamptz not null default now()
);

create index if not exists cotizatii_email_idx on public."Cotizatii" (lower(email));
create index if not exists cotizatii_status_idx on public."Cotizatii" (status);

alter table public."Cotizatii" enable row level security;

drop policy if exists ausf_cotizatii_select on public."Cotizatii";
create policy ausf_cotizatii_select on public."Cotizatii"
  for select to authenticated
  using (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_cotizatii_insert on public."Cotizatii";
create policy ausf_cotizatii_insert on public."Cotizatii"
  for insert to authenticated
  with check (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

-- Doar fondatorii confirmă sau resping.
drop policy if exists ausf_cotizatii_update on public."Cotizatii";
create policy ausf_cotizatii_update on public."Cotizatii"
  for update to authenticated
  using (public.ausf_is_owner()) with check (public.ausf_is_owner());

-- Elevul își poate șterge plata doar cât timp e „În verificare".
drop policy if exists ausf_cotizatii_delete on public."Cotizatii";
create policy ausf_cotizatii_delete on public."Cotizatii"
  for delete to authenticated
  using (
    public.ausf_is_owner()
    or (lower(email) = public.ausf_my_email() and status = 'In verificare')
  );

-- La adăugare de către elev: statusul e mereu „În verificare", emailul e al lui.
-- La confirmare de către fondator: se notează cine și când.
create or replace function public.ausf_cotizatii_guard()
returns trigger
language plpgsql
as $$
begin
  -- prima zi a lunii, ca perioadele să fie curate
  new.perioada_start := date_trunc('month', new.perioada_start)::date;

  if tg_op = 'INSERT' then
    if not public.ausf_is_owner() then
      new.email := public.ausf_my_email();
      new.user_id := auth.uid();
      new.status := 'In verificare';
      new.motiv_respingere := null;
      new.verificat_de := null;
      new.verificat_la := null;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      new.verificat_de := public.ausf_my_email();
      new.verificat_la := now();
    end if;
  end if;

  if new.status = 'Confirmata' and new.verificat_la is null then
    new.verificat_de := public.ausf_my_email();
    new.verificat_la := now();
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_cotizatii_guard on public."Cotizatii";
create trigger ausf_cotizatii_guard
  before insert or update on public."Cotizatii"
  for each row execute function public.ausf_cotizatii_guard();

-- ---------- Dovezile (Supabase Storage) ----------
-- Spațiu PRIVAT: fișierele se văd doar prin linkuri temporare, doar de proprietar și fondatori.
-- Maxim 5 MB, doar poze și PDF.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('dovezi-plati', 'dovezi-plati', false, 5242880,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Fiecare utilizator încarcă doar în folderul lui: "<id-utilizator>/fișier".
drop policy if exists ausf_dovezi_insert on storage.objects;
create policy ausf_dovezi_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'dovezi-plati'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists ausf_dovezi_select on storage.objects;
create policy ausf_dovezi_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'dovezi-plati'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.ausf_is_owner())
  );

drop policy if exists ausf_dovezi_delete on storage.objects;
create policy ausf_dovezi_delete on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'dovezi-plati'
    and ((storage.foldername(name))[1] = auth.uid()::text or public.ausf_is_owner())
  );

commit;
