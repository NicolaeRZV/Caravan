-- =====================================================================
--  Caravan / AUSF – Istoricul aprobărilor și statisticile pentru fondatori
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, DUPĂ rls.sql,
--  cotizatii.sql și hackathon.sql.
--  Sigur: adaugă un tabel nou ("ausf_istoric") și funcții noi.
--  Nu modifică și nu șterge date existente.
-- =====================================================================
--
--  1) Istoricul: de fiecare dată când se aprobă / resping ore, se schimbă
--     orele aprobate sau rangul unui voluntar, se verifică o cotizație sau
--     se finalizează un hackathon, Supabase notează singur CINE, CÂND și CE.
--     Doar fondatorii îl pot citi. Nimeni nu-l poate modifica din aplicație.
--  2) Statisticile: o singură funcție, ausf_statistici(), pe care doar
--     fondatorii o pot apela. Doar citește date.
-- =====================================================================

begin;

-- ---------- 1. Istoricul ----------
create table if not exists public.ausf_istoric (
  id        bigint generated always as identity primary key,
  creat_la  timestamptz not null default now(),
  autor     text,                 -- emailul celui care a făcut schimbarea ('sistem' dacă e din SQL Editor)
  tabel     text not null,
  rand_id   bigint,
  actiune   text not null,        -- ex. 'Ore aprobate', 'Ore respinse', 'Rang schimbat'
  persoana  text,                 -- emailul voluntarului vizat
  detalii   jsonb not null default '{}'::jsonb
);

create index if not exists ausf_istoric_creat_idx on public.ausf_istoric (creat_la desc);
create index if not exists ausf_istoric_persoana_idx on public.ausf_istoric (lower(persoana));

alter table public.ausf_istoric enable row level security;

-- Doar fondatorii citesc. Nu există reguli de insert/update/delete:
-- rândurile le scriu doar funcțiile de mai jos.
drop policy if exists ausf_istoric_select on public.ausf_istoric;
create policy ausf_istoric_select on public.ausf_istoric
  for select to authenticated
  using (public.ausf_is_owner());

-- Scrie un rând în istoric. Dacă ceva nu merge, NU blochează operația principală.
create or replace function public.ausf_log(
  p_tabel text, p_rand bigint, p_actiune text, p_persoana text, p_detalii jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.ausf_istoric (autor, tabel, rand_id, actiune, persoana, detalii)
  values (
    coalesce(nullif(public.ausf_my_email(), ''), 'sistem'),
    p_tabel, p_rand, p_actiune, lower(p_persoana), coalesce(p_detalii, '{}'::jsonb)
  );
exception when others then
  raise warning 'ausf_log: %', sqlerrm;
end;
$$;

revoke all on function public.ausf_log(text, bigint, text, text, jsonb) from public, anon, authenticated;

-- Participari: aprobare / respingere / ștergere de ore
create or replace function public.ausf_ist_participari()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    if new."Status" is distinct from old."Status" then
      perform public.ausf_log('Participari', new.id,
        case new."Status"
          when 'Approved' then 'Ore aprobate'
          when 'Declined' then 'Ore respinse'
          else 'Status schimbat' end,
        new."VolunteerEmail",
        jsonb_build_object('activitate', new."ActivityName", 'ore', new."Hours",
                           'din', old."Status", 'in', new."Status"));
    elsif new."Hours" is distinct from old."Hours" then
      perform public.ausf_log('Participari', new.id, 'Ore modificate', new."VolunteerEmail",
        jsonb_build_object('activitate', new."ActivityName", 'din', old."Hours", 'in', new."Hours"));
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    perform public.ausf_log('Participari', old.id, 'Cerere ștearsă', old."VolunteerEmail",
      jsonb_build_object('activitate', old."ActivityName", 'ore', old."Hours", 'status', old."Status"));
    return old;
  end if;
  return null;
end;
$$;

drop trigger if exists ausf_ist_participari on public."Participari";
create trigger ausf_ist_participari
  after update or delete on public."Participari"
  for each row execute function public.ausf_ist_participari();

-- Voluntari: orele aprobate și rangul
create or replace function public.ausf_ist_voluntari()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new."OreVoluntariat" is distinct from old."OreVoluntariat" then
    perform public.ausf_log('Voluntari', new.id, 'Ore activități schimbate', new."Email",
      jsonb_build_object('din', old."OreVoluntariat", 'in', new."OreVoluntariat"));
  end if;
  if new."OreAprobateV2" is distinct from old."OreAprobateV2" then
    perform public.ausf_log('Voluntari', new.id, 'Ore voluntariat schimbate', new."Email",
      jsonb_build_object('din', old."OreAprobateV2", 'in', new."OreAprobateV2"));
  end if;
  if new."Privilegii" is distinct from old."Privilegii" then
    perform public.ausf_log('Voluntari', new.id, 'Rang schimbat', new."Email",
      jsonb_build_object('din', old."Privilegii", 'in', new."Privilegii"));
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_ist_voluntari on public."Voluntari";
create trigger ausf_ist_voluntari
  after update on public."Voluntari"
  for each row execute function public.ausf_ist_voluntari();

-- Cotizatii: confirmare / respingere
create or replace function public.ausf_ist_cotizatii()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    perform public.ausf_log('Cotizatii', new.id,
      case new.status when 'Confirmata' then 'Cotizație confirmată'
                      when 'Respinsa' then 'Cotizație respinsă'
                      else 'Cotizație schimbată' end,
      new.email,
      jsonb_build_object('suma', new.suma, 'perioada_start', new.perioada_start,
                         'luni', new.perioada_luni, 'motiv', new.motiv_respingere));
  elsif tg_op = 'DELETE' then
    perform public.ausf_log('Cotizatii', old.id, 'Cotizație ștearsă', old.email,
      jsonb_build_object('suma', old.suma, 'status', old.status));
    return old;
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_ist_cotizatii on public."Cotizatii";
create trigger ausf_ist_cotizatii
  after update or delete on public."Cotizatii"
  for each row execute function public.ausf_ist_cotizatii();

-- Hackathon: finalizare / ore de hackathon
create or replace function public.ausf_ist_hackathon()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status or new.ore_aprobate is distinct from old.ore_aprobate then
    perform public.ausf_log('hackathon_inscrieri', new.id,
      case when new.status = 'Finalizat' then 'Hackathon finalizat' else 'Hackathon: ' || new.status end,
      new.email,
      jsonb_build_object('hackathon_id', new.hackathon_id, 'ore', new.ore_aprobate,
                         'din', old.status, 'in', new.status));
  end if;
  return new;
end;
$$;

drop trigger if exists ausf_ist_hackathon on public.hackathon_inscrieri;
create trigger ausf_ist_hackathon
  after update on public.hackathon_inscrieri
  for each row execute function public.ausf_ist_hackathon();

-- Certificate emise
create or replace function public.ausf_ist_certificate()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  perform public.ausf_log('certificate', new.id, 'Certificat emis', new.email,
    jsonb_build_object('cod', new.cod, 'ore', new.ore_total));
  return new;
end;
$$;

drop trigger if exists ausf_ist_certificate on public.certificate;
create trigger ausf_ist_certificate
  after insert on public.certificate
  for each row execute function public.ausf_ist_certificate();

-- ---------- 2. Statisticile ----------
-- Un elev = orice rând din Voluntari care nu e Owner.
-- Ore totale = OreVoluntariat (activități + hackathon) + OreAprobateV2 (voluntariat).
create or replace function public.ausf_statistici()
returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  rez jsonb;
  luna date := date_trunc('month', current_date)::date;
begin
  if not public.ausf_is_owner() then
    raise exception 'Doar fondatorii pot vedea statisticile.';
  end if;

  with elevi as (
    select lower(trim(v."Email")) as email,
           coalesce(v."OreVoluntariat", 0) + coalesce(v."OreAprobateV2", 0) as ore,
           coalesce(v."OreAprobateV2", 0) as ore_vol,
           coalesce(nullif(trim(v."Departament"), ''), 'Nespecificat') as dept
    from public."Voluntari" v
    where coalesce(v."Privilegii", '') <> 'Owner'
  ),
  ore_aprobate as (
    select lower(trim(p."VolunteerEmail")) as email,
           coalesce(p."DataActivitate", a."Data") as zi,
           coalesce(p."Hours", 0) as ore
    from public."Participari" p
    left join public."Activitati" a on a.id = p."ActivityId"
    where p."Status" = 'Approved'
  ),
  cotizatie_la_zi as (
    select distinct lower(c.email) as email
    from public."Cotizatii" c
    where c.status = 'Confirmata'
      and c.perioada_start <= luna
      and (c.perioada_start + make_interval(months => c.perioada_luni))::date > luna
  )
  select jsonb_build_object(
    'generat_la', now(),
    'elevi_total', (select count(*) from elevi),
    'elevi_activi_60z', (select count(distinct email) from ore_aprobate
                          where zi >= current_date - 60 and email in (select email from elevi)),
    'ore_totale', (select coalesce(sum(ore), 0) from elevi),
    'ore_luna_asta', (select coalesce(sum(ore), 0) from ore_aprobate where zi >= luna and zi < luna + interval '1 month'),
    'cereri_ore_in_asteptare', (select count(*) from public."Participari" where "Status" = 'Pending'),
    'cotizatii_de_verificat', (select count(*) from public."Cotizatii" where status = 'In verificare'),
    'cotizatie_la_zi', (select count(*) from elevi where email in (select email from cotizatie_la_zi)),
    'cotizatie_restanta', (select count(*) from elevi where email not in (select email from cotizatie_la_zi)),
    -- hackathon: 90 de ore în total, din care minim 20 de voluntariat
    'pot_intra_hackathon', (select count(*) from elevi where ore >= 90 and ore_vol >= 20 and ore < 120),
    'gata_de_certificat', (select count(*) from elevi where ore >= 120
                             and email not in (select lower(email) from public.certificate)),
    'certificate_emise', (select count(*) from public.certificate),
    'progres', (
      select jsonb_build_array(
        jsonb_build_object('eticheta', '0–29 ore',   'nr', count(*) filter (where ore < 30)),
        jsonb_build_object('eticheta', '30–59 ore',  'nr', count(*) filter (where ore >= 30 and ore < 60)),
        jsonb_build_object('eticheta', '60–89 ore',  'nr', count(*) filter (where ore >= 60 and ore < 90)),
        jsonb_build_object('eticheta', '90–119 ore', 'nr', count(*) filter (where ore >= 90 and ore < 120)),
        jsonb_build_object('eticheta', '120+ ore',   'nr', count(*) filter (where ore >= 120))
      ) from elevi
    ),
    'ore_pe_luni', (
      select coalesce(jsonb_agg(jsonb_build_object('luna', to_char(m.luna, 'YYYY-MM'), 'ore', coalesce(o.ore, 0)) order by m.luna), '[]'::jsonb)
      from generate_series(luna - interval '11 months', luna, interval '1 month') as m(luna)
      left join (
        select date_trunc('month', zi) as luna, sum(ore) as ore
        from ore_aprobate where zi is not null group by 1
      ) o on o.luna = m.luna
    ),
    'departamente', (
      select coalesce(jsonb_agg(jsonb_build_object('nume', dept, 'nr', nr) order by nr desc), '[]'::jsonb)
      from (select dept, count(*) as nr from elevi group by dept) d
    )
  ) into rez;

  return rez;
end;
$$;

revoke all on function public.ausf_statistici() from public, anon;
grant execute on function public.ausf_statistici() to authenticated;

commit;
