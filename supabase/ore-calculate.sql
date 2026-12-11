-- =====================================================================
--  Caravan / AUSF – Orele se calculează DIRECT din cereri (Etapa 5)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, după toate celelalte.
--
--  Înainte: orele erau ținute de două ori, în cereri (Participari) și în
--  contoarele din Voluntari (OreVoluntariat, OreNeaprobate, OreAprobateV2,
--  OreNeaprobateV2). Aplicația aduna / scădea la contoare; dacă o operație
--  se întrerupea, cele două nu mai băteau.
--  Acum: contoarele sunt recalculate de baza de date din cereri (+ orele de
--  hackathon), la fiecare schimbare. Orice valoare trimisă de aplicație în
--  contoare e înlocuită cu cea calculată. Aplicația nu trebuie schimbată.
--
--  Mai face:
--   • orele pot avea zecimale (ex. 1,5 ore de voluntariat), în cereri și contoare;
--   • regula hackathonului: minim 90 de ore aprobate ÎN TOTAL, din care
--     minim 20 de ore de VOLUNTARIAT.
--
--  Date: nu șterge nimic. Recalculează o dată contoarele tuturor voluntarilor
--  (un contor care nu se potrivea cu cererile primește valoarea corectă;
--  schimbarea apare în istoricul aprobărilor).
--
--  De știut: orele adăugate de mână direct în contoare (fără cerere) nu mai
--  rămân. Pentru ore vechi (ex. din Vic), adăugați o cerere aprobată, de ex.
--  ActivityName = 'Ore transferate din Vic', Status = 'Approved'.
-- =====================================================================

begin;

-- ---------- 1. Orele pot avea zecimale ----------
-- Regula de înscriere a voluntarului cerea OreVoluntariat = 0; nu mai e nevoie
-- (contoarele le pune baza de date), iar regula ar bloca schimbarea tipului.
drop policy if exists ausf_voluntari_insert on public."Voluntari";

alter table public."Participari" alter column "Hours" type numeric(6,1);
alter table public."Voluntari"
  alter column "OreVoluntariat"  type numeric(7,1),
  alter column "OreNeaprobate"   type numeric(7,1),
  alter column "OreAprobateV2"   type numeric(7,1),
  alter column "OreNeaprobateV2" type numeric(7,1);

create policy ausf_voluntari_insert on public."Voluntari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (
      lower(trim("Email")) = public.ausf_my_email()
      and coalesce("Privilegii", 'Voluntar') = 'Voluntar'
    )
  );

-- ---------- 2. Calculul ----------
-- Voluntariat = cerere fără activitate, cu numele „Voluntariat Intern/Extern…”
-- (aceeași regulă ca isVolunteeringEntry din script.js). Restul = activități.
create or replace function public.ausf_e_voluntariat(p_activity_id bigint, p_nume text)
returns boolean language sql immutable set search_path = public as $$
  select p_activity_id is null
     and coalesce(p_nume, '') ~ '^Voluntariat (Intern|Extern)([^[:alnum:]]|$)'
$$;

create or replace function public.ausf_ore_calculate(p_email text)
returns table (
  ore_activitati          numeric,
  ore_voluntariat         numeric,
  asteptare_activitati    numeric,
  asteptare_voluntariat   numeric
)
language sql stable security definer set search_path = public as $$
  with p as (
    select coalesce("Hours", 0)::numeric as ore, "Status" as st,
           public.ausf_e_voluntariat("ActivityId", "ActivityName") as vol
    from public."Participari"
    where lower(trim("VolunteerEmail")) = lower(trim(p_email))
  ),
  hk as (
    select coalesce(sum(ore_aprobate), 0)::numeric as ore
    from public.hackathon_inscrieri
    where lower(trim(email)) = lower(trim(p_email))
  )
  select
    coalesce(sum(ore) filter (where st = 'Approved' and not vol), 0) + (select ore from hk),
    coalesce(sum(ore) filter (where st = 'Approved' and vol), 0),
    coalesce(sum(ore) filter (where st = 'Pending' and not vol), 0),
    coalesce(sum(ore) filter (where st = 'Pending' and vol), 0)
  from p
$$;

-- Contoarele din Voluntari primesc mereu valorile calculate.
-- Numele „ausf_voluntari_ore” e ales ca să ruleze DUPĂ „ausf_voluntari_guard”
-- (Postgres rulează declanșatoarele în ordine alfabetică).
create or replace function public.ausf_voluntari_ore()
returns trigger language plpgsql security definer set search_path = public as $$
declare c record;
begin
  select * into c from public.ausf_ore_calculate(new."Email");
  new."OreVoluntariat"  := c.ore_activitati;
  new."OreAprobateV2"   := c.ore_voluntariat;
  new."OreNeaprobate"   := c.asteptare_activitati;
  new."OreNeaprobateV2" := c.asteptare_voluntariat;
  return new;
end;
$$;

drop trigger if exists ausf_voluntari_ore on public."Voluntari";
create trigger ausf_voluntari_ore
  before insert or update on public."Voluntari"
  for each row execute function public.ausf_voluntari_ore();

-- Reîmprospătează contoarele unui voluntar (rândul e „atins”, iar
-- declanșatorul de mai sus pune valorile calculate).
create or replace function public.ausf_ore_reimprospateaza(p_email text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if coalesce(trim(p_email), '') = '' then
    return;
  end if;
  update public."Voluntari"
     set "OreVoluntariat" = "OreVoluntariat"
   where lower(trim("Email")) = lower(trim(p_email));
end;
$$;

revoke all on function public.ausf_ore_reimprospateaza(text) from public, anon, authenticated;

-- După orice schimbare în cereri: recalculează pentru voluntarul vizat.
create or replace function public.ausf_participari_ore()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.ausf_ore_reimprospateaza(old."VolunteerEmail");
  end if;
  if tg_op in ('INSERT', 'UPDATE')
     and (tg_op = 'INSERT' or lower(trim(new."VolunteerEmail")) is distinct from lower(trim(old."VolunteerEmail"))) then
    perform public.ausf_ore_reimprospateaza(new."VolunteerEmail");
  end if;
  return null;
end;
$$;

drop trigger if exists ausf_participari_ore on public."Participari";
create trigger ausf_participari_ore
  after insert or update or delete on public."Participari"
  for each row execute function public.ausf_participari_ore();

-- Hackathon: în loc să adune diferența la OreVoluntariat, recalculează.
-- (Același nume de funcție, deci declanșatorul existent o folosește pe cea nouă.)
create or replace function public.ausf_hk_sync_hours()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.ausf_ore_reimprospateaza(old.email);
  end if;
  if tg_op = 'INSERT' or (tg_op = 'UPDATE' and lower(new.email) is distinct from lower(old.email)) then
    perform public.ausf_ore_reimprospateaza(new.email);
  end if;
  return null;
end;
$$;

-- ---------- 3. Regula hackathonului ----------
-- Minim 90 de ore aprobate în total, din care minim 20 de voluntariat.
create or replace function public.ausf_hk_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  deschis boolean;
  c record;
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  select inscrieri_deschise into deschis from public.hackathoane where id = new.hackathon_id;
  if not coalesce(deschis, false) then
    raise exception 'Înscrierile la acest hackathon nu sunt deschise.' using errcode = '42501';
  end if;
  select * into c from public.ausf_ore_calculate(public.ausf_my_email());
  if c.ore_voluntariat < 20 then
    raise exception 'Pentru hackathon ai nevoie de minim 20 de ore de voluntariat aprobate (ai %).', c.ore_voluntariat
      using errcode = '42501';
  end if;
  if c.ore_activitati + c.ore_voluntariat < 90 then
    raise exception 'Te poți înscrie la hackathon de la 90 de ore aprobate în total (ai %).', c.ore_activitati + c.ore_voluntariat
      using errcode = '42501';
  end if;
  new.email := public.ausf_my_email();
  new.status := 'Inscris';
  new.ore_aprobate := 0;
  new.finalizat_la := null;
  return new;
end;
$$;

-- ---------- 4. Funcțiile de tip trigger nu se apelează direct ----------
revoke all on function public.ausf_voluntari_ore() from public, anon, authenticated;
revoke all on function public.ausf_participari_ore() from public, anon, authenticated;
revoke all on function public.ausf_hk_sync_hours() from public, anon, authenticated;
revoke all on function public.ausf_hk_before_insert() from public, anon, authenticated;
revoke all on function public.ausf_ore_calculate(text) from public, anon, authenticated;

-- ---------- 5. Recalculare o dată pentru toți ----------
update public."Voluntari" set "OreVoluntariat" = "OreVoluntariat";

commit;
