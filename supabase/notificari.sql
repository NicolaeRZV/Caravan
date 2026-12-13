-- =====================================================================
--  Caravan / AUSF – Notificări (clopoțelul din aplicație + telefon)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Creează tabele noi și reguli noi; nu modifică și nu șterge date existente.
-- =====================================================================
--
--  • notificari: lista fiecărui membru; o vede și o citește doar el.
--    Nimeni nu scrie direct aici: notificările le pun regulile de mai jos.
--  • notificari_setari: ce vrea fiecare să primească (implicit: tot).
--  • push_abonamente: telefoanele pe care s-au pornit notificările.
--  • După fiecare notificare nouă, baza de date cheamă funcția
--    „trimite-notificare”, care o trimite pe telefon.
--
--  Când apare o notificare:
--    ore        – ore aprobate, cerere respinsă, absent („nu a venit”)
--    cotizatie  – plată confirmată sau respinsă, certificat emis
--    anunturi   – anunț nou (toți, mai puțin autoarea)
--    activitati – activitate nouă în calendar (toți, mai puțin cine a pus-o)
-- =====================================================================

begin;

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------
--  Tabele
-- ---------------------------------------------------------------------
create table if not exists public.notificari (
  id           bigint generated always as identity primary key,
  email        text not null,
  tip          text not null check (tip in ('ore', 'anunturi', 'activitati', 'cotizatie')),
  titlu        text not null check (char_length(titlu) <= 120),
  text         text not null check (char_length(text) <= 300),
  tab          text,
  citita       boolean not null default false,
  push_trimis  boolean not null default false,
  creat_la     timestamptz not null default now()
);

create index if not exists notificari_email_idx on public.notificari (email, creat_la desc);
create index if not exists notificari_netrimise_idx on public.notificari (creat_la) where not push_trimis;
create index if not exists notificari_creat_la_idx on public.notificari (creat_la);

create table if not exists public.notificari_setari (
  email        text primary key default public.ausf_my_email(),
  ore          boolean not null default true,
  anunturi     boolean not null default true,
  activitati   boolean not null default true,
  cotizatie    boolean not null default true,
  modificat_la timestamptz not null default now()
);

create table if not exists public.push_abonamente (
  id        bigint generated always as identity primary key,
  email     text not null,
  endpoint  text not null unique check (endpoint like 'https://%' and char_length(endpoint) <= 1000),
  p256dh    text not null check (char_length(p256dh) <= 200),
  auth      text not null check (char_length(auth) <= 100),
  creat_la  timestamptz not null default now()
);

create index if not exists push_abonamente_email_idx on public.push_abonamente (email);

-- ---------------------------------------------------------------------
--  Cine ce vede
-- ---------------------------------------------------------------------
alter table public.notificari enable row level security;
alter table public.notificari_setari enable row level security;
alter table public.push_abonamente enable row level security;

drop policy if exists ausf_notificari_select on public.notificari;
create policy ausf_notificari_select on public.notificari
  for select to authenticated using (email = public.ausf_my_email());

drop policy if exists ausf_notificari_update on public.notificari;
create policy ausf_notificari_update on public.notificari
  for update to authenticated
  using (email = public.ausf_my_email())
  with check (email = public.ausf_my_email());

drop policy if exists ausf_notificari_delete on public.notificari;
create policy ausf_notificari_delete on public.notificari
  for delete to authenticated using (email = public.ausf_my_email());

drop policy if exists ausf_notificari_setari_select on public.notificari_setari;
create policy ausf_notificari_setari_select on public.notificari_setari
  for select to authenticated using (email = public.ausf_my_email());

drop policy if exists ausf_notificari_setari_insert on public.notificari_setari;
create policy ausf_notificari_setari_insert on public.notificari_setari
  for insert to authenticated with check (email = public.ausf_my_email());

drop policy if exists ausf_notificari_setari_update on public.notificari_setari;
create policy ausf_notificari_setari_update on public.notificari_setari
  for update to authenticated
  using (email = public.ausf_my_email())
  with check (email = public.ausf_my_email());

drop policy if exists ausf_push_abonamente_select on public.push_abonamente;
create policy ausf_push_abonamente_select on public.push_abonamente
  for select to authenticated using (email = public.ausf_my_email());

revoke all on public.notificari from anon, authenticated;
grant select, delete on public.notificari to authenticated;
grant update (citita) on public.notificari to authenticated;

revoke all on public.notificari_setari from anon, authenticated;
grant select, insert, update on public.notificari_setari to authenticated;

revoke all on public.push_abonamente from anon, authenticated;
grant select on public.push_abonamente to authenticated;

-- ---------------------------------------------------------------------
--  Telefonul: pornire și oprire (prin funcții, ca un telefon să treacă
--  curat de la un cont la altul)
-- ---------------------------------------------------------------------
create or replace function public.ausf_push_aboneaza(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  eu text := public.ausf_my_email();
begin
  if eu = '' then
    raise exception 'Trebuie să fii logat.';
  end if;
  delete from public.push_abonamente where endpoint = p_endpoint;
  insert into public.push_abonamente (email, endpoint, p256dh, auth)
  values (eu, p_endpoint, p_p256dh, p_auth);
  -- cel mult 10 dispozitive pe cont
  delete from public.push_abonamente
  where email = eu
    and id not in (select id from public.push_abonamente where email = eu order by creat_la desc limit 10);
end;
$$;

create or replace function public.ausf_push_dezaboneaza(p_endpoint text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.push_abonamente
  where endpoint = p_endpoint and email = public.ausf_my_email();
$$;

revoke execute on function public.ausf_push_aboneaza(text, text, text) from public, anon;
revoke execute on function public.ausf_push_dezaboneaza(text) from public, anon;
grant execute on function public.ausf_push_aboneaza(text, text, text) to authenticated;
grant execute on function public.ausf_push_dezaboneaza(text) to authenticated;

-- ---------------------------------------------------------------------
--  Punerea unei notificări (doar din regulile bazei de date)
-- ---------------------------------------------------------------------
create or replace function public.ausf_vrea_notificarea(p_email text, p_tip text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((
    select case p_tip
             when 'ore' then s.ore
             when 'anunturi' then s.anunturi
             when 'activitati' then s.activitati
             when 'cotizatie' then s.cotizatie
             else true
           end
    from public.notificari_setari s
    where s.email = p_email
  ), true);
$$;

create or replace function public.ausf_notifica(p_email text, p_tip text, p_titlu text, p_text text, p_tab text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  e text := lower(trim(coalesce(p_email, '')));
begin
  if e = '' or not public.ausf_vrea_notificarea(e, p_tip) then
    return;
  end if;
  insert into public.notificari (email, tip, titlu, text, tab)
  values (e, p_tip, left(p_titlu, 120), left(p_text, 300), p_tab);
end;
$$;

create or replace function public.ausf_notifica_toti(p_tip text, p_titlu text, p_text text, p_tab text, p_fara text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.notificari (email, tip, titlu, text, tab)
  select e, p_tip, left(p_titlu, 120), left(p_text, 300), p_tab
  from (
    select distinct lower(trim(v."Email")) as e
    from public."Voluntari" v
    where coalesce(trim(v."Email"), '') <> ''
  ) membri
  where e <> lower(trim(coalesce(p_fara, '')))
    and public.ausf_vrea_notificarea(e, p_tip);
end;
$$;

create or replace function public.ausf_ore_text(p numeric)
returns text
language sql
immutable
as $$
  select replace(trim_scale(coalesce(p, 0))::text, '.', ',');
$$;

revoke execute on function public.ausf_vrea_notificarea(text, text) from public, anon, authenticated;
revoke execute on function public.ausf_notifica(text, text, text, text, text) from public, anon, authenticated;
revoke execute on function public.ausf_notifica_toti(text, text, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
--  Ore: aprobate, absent, cerere respinsă
-- ---------------------------------------------------------------------
create or replace function public.ausf_notif_participari()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r   public."Participari";
  loc text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  loc := coalesce(nullif(trim(r."ActivityName"), ''), 'activitate');

  if tg_op = 'UPDATE' then
    if coalesce(old."Status", '') <> 'Approved' and new."Status" = 'Approved' then
      perform public.ausf_notifica(new."VolunteerEmail", 'ore', 'Ore aprobate',
        format('Ți s-au aprobat %s ore la %s.', public.ausf_ore_text(new."Hours"), loc), 'total-hours');
    end if;
    if coalesce(old."Organiser Aproved", '') <> 'Absent' and coalesce(new."Organiser Aproved", '') = 'Absent' then
      perform public.ausf_notifica(new."VolunteerEmail", 'ore', 'Absent',
        format('La %s apari ca absent. S-au scăzut 2 ore.', loc), 'total-hours');
    end if;
    return new;
  end if;

  -- O cerere ștearsă de altcineva (nu de elev) înseamnă că a fost respinsă.
  -- Nu și când se șterge toată activitatea.
  if coalesce(old."Status", '') = 'Pending'
     and public.ausf_my_email() <> ''
     and lower(trim(coalesce(old."VolunteerEmail", ''))) <> public.ausf_my_email()
     and (old."ActivityId" is null or exists (select 1 from public."Activitati" a where a.id = old."ActivityId")) then
    perform public.ausf_notifica(old."VolunteerEmail", 'ore', 'Cerere respinsă',
      format('Cererea de %s ore la %s a fost respinsă.', public.ausf_ore_text(old."Hours"), loc), 'total-hours');
  end if;
  return old;
end;
$$;

drop trigger if exists ausf_notif_participari on public."Participari";
create trigger ausf_notif_participari
  after update or delete on public."Participari"
  for each row execute function public.ausf_notif_participari();

-- ---------------------------------------------------------------------
--  Cotizație și certificat
-- ---------------------------------------------------------------------
create or replace function public.ausf_notif_cotizatii()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if old.status is distinct from new.status then
    if new.status = 'Confirmata' then
      perform public.ausf_notifica(new.email, 'cotizatie', 'Cotizație confirmată',
        format('Plata de %s lei a fost confirmată.', public.ausf_ore_text(new.suma)), 'payments');
    elsif new.status = 'Respinsa' then
      perform public.ausf_notifica(new.email, 'cotizatie', 'Plată respinsă',
        format('Plata de %s lei a fost respinsă.', public.ausf_ore_text(new.suma))
          || coalesce(' Motiv: ' || nullif(trim(new.motiv_respingere), ''), ''), 'payments');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_notif_cotizatii on public."Cotizatii";
create trigger ausf_notif_cotizatii
  after update on public."Cotizatii"
  for each row execute function public.ausf_notif_cotizatii();

create or replace function public.ausf_notif_certificate()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ausf_notifica(new.email, 'cotizatie', 'Certificat emis',
    'Certificatul tău AUSF a fost emis.', 'hackathon');
  return new;
end;
$$;

drop trigger if exists ausf_notif_certificate on public.certificate;
create trigger ausf_notif_certificate
  after insert on public.certificate
  for each row execute function public.ausf_notif_certificate();

-- ---------------------------------------------------------------------
--  Anunț nou și activitate nouă (pentru toți)
-- ---------------------------------------------------------------------
create or replace function public.ausf_notif_anunturi()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ausf_notifica_toti('anunturi', 'Anunț nou',
    case when char_length(new.text) > 140 then left(new.text, 139) || '…' else new.text end,
    'anunturi', new.autor);
  return new;
end;
$$;

drop trigger if exists ausf_notif_anunturi on public.anunturi;
create trigger ausf_notif_anunturi
  after insert on public.anunturi
  for each row execute function public.ausf_notif_anunturi();

create or replace function public.ausf_notif_activitati()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.ausf_notifica_toti('activitati', 'Activitate nouă',
    coalesce(nullif(trim(new."Nume"), ''), 'Activitate')
      || coalesce(', ' || to_char(new."Data", 'DD.MM.YYYY'), ''),
    'current-activities', public.ausf_my_email());
  return new;
end;
$$;

drop trigger if exists ausf_notif_activitati on public."Activitati";
create trigger ausf_notif_activitati
  after insert on public."Activitati"
  for each row execute function public.ausf_notif_activitati();

-- ---------------------------------------------------------------------
--  Trimiterea pe telefon: după fiecare notificare nouă, baza de date
--  cheamă funcția „trimite-notificare”. Nu trimite nicio cheie: funcția
--  trimite doar notificările din tabel care n-au plecat încă.
-- ---------------------------------------------------------------------
create or replace function public.ausf_notificari_push()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.notificari where creat_la < now() - interval '120 days';
  perform net.http_post(
    url := 'https://gtkxleuxhjcmxagfctgb.supabase.co/functions/v1/trimite-notificare',
    body := '{}'::jsonb,
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 10000
  );
  return null;
exception when others then
  raise warning 'Notificarea pe telefon nu a putut fi pornită: %', sqlerrm;
  return null;
end;
$$;

drop trigger if exists ausf_notificari_push on public.notificari;
create trigger ausf_notificari_push
  after insert on public.notificari
  for each statement execute function public.ausf_notificari_push();

commit;
