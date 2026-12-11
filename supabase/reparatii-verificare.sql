-- =====================================================================
--  Caravan / AUSF – Reparații după verificarea din 12 dec. 2026
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Nu șterge date. Dacă apare o eroare, nu se schimbă nimic (totul e
--  într-o singură tranzacție).
-- =====================================================================
--
--  1. Orele cu jumătate („1,5 ore”) nu se puteau salva: coloanele de ore
--     erau numere întregi. Acum acceptă o zecimală. Orele existente rămân
--     exact la fel (5 devine 5,0).
--  2. Un elev își putea trece singur „prezență confirmată” la o activitate,
--     punându-se pe el responsabil. Acum, la trimitere, confirmarea pornește
--     mereu „În așteptare” și nimeni nu-și poate fi propriul responsabil.
--  3. Regula de creare a rândului din Voluntari e aceeași ca în
--     ore-calculate.sql: fără condiții pe ore. Orele nu se pot trimite oricum:
--     triggerul ausf_voluntari_ore le recalculează din cereri la fiecare
--     salvare. (O versiune anterioară cerea „0 ore” și bloca elevii care aveau
--     deja cereri aprobate; reparat în voluntari-insert.sql.)
-- =====================================================================

begin;

-- ---------- 1. Ore cu zecimale ----------
-- Regula de înscriere din Voluntari folosește coloana OreVoluntariat, așa că
-- o scoatem pe durata schimbării și o punem la loc (punctul 3).
drop policy if exists ausf_voluntari_insert on public."Voluntari";

alter table public."Participari"
  alter column "Hours" type numeric(6,1) using "Hours"::numeric;

alter table public."Voluntari"
  alter column "OreVoluntariat"  type numeric(7,1) using "OreVoluntariat"::numeric,
  alter column "OreNeaprobate"   type numeric(7,1) using "OreNeaprobate"::numeric,
  alter column "OreNeaprobateV2" type numeric(7,1) using "OreNeaprobateV2"::numeric,
  alter column "OreAprobateV2"   type numeric(7,1) using "OreAprobateV2"::numeric;

-- ---------- 3. Regula de creare a rândului din Voluntari ----------
-- Fără condiții pe ore: le stabilește triggerul ausf_voluntari_ore.
create policy ausf_voluntari_insert on public."Voluntari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (
      lower(trim("Email")) = public.ausf_my_email()
      and coalesce("Privilegii", 'Voluntar') = 'Voluntar'
    )
  );

-- ---------- 2. Confirmarea prezenței nu se poate trece de elev ----------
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

  -- Cererea pornește mereu „În așteptare”, oricum ar fi trimisă.
  new."Status" := 'Pending';

  if new."ActivityId" is not null then
    select "Nume", "Ore" into act from public."Activitati" where id = new."ActivityId";
    if not found then
      raise exception 'Activitatea nu există.' using errcode = '23503';
    end if;
    new."Hours" := act."Ore";
    new."ActivityName" := act."Nume";

    -- Prezența o confirmă responsabilul, nu elevul.
    if lower(trim(coalesce(new."Organiser", ''))) = public.ausf_my_email() then
      raise exception 'Nu îți poți confirma singur prezența. Cere-i unui fondator să adauge orele.'
        using errcode = '42501';
    end if;
    new."Organiser Aproved" := 'Pending';
  else
    -- Voluntariatul nu are responsabil: merge direct la fondatori.
    new."Organiser" := null;
    new."Organiser Aproved" := null;
  end if;
  return new;
end;
$$;

revoke all on function public.ausf_participari_before_insert() from public, anon, authenticated;

commit;
