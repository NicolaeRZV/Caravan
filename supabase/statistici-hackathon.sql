-- Statistici: „pot intra la hackathon” nu mai are limită de sus.
-- Înainte erau numărați doar elevii sub 120 de ore. Acum: 90+ ore, din care 20 de voluntariat,
-- checklist complet, care n-au terminat încă un hackathon. „Gata de certificat” cere 120 de ore,
-- Hackathon finalizat și checklist complet, la fel ca emiterea. Rulează după certificat-checklist.sql.
-- Nu schimbă date, doar înlocuiește funcția.

begin;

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
           lower(trim(coalesce(v."Privilegii", ''))) <> 'facilitator' as plateste,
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
    'cotizatie_la_zi', (select count(*) from elevi where plateste and email in (select email from cotizatie_la_zi)),
    'cotizatie_restanta', (select count(*) from elevi where plateste and email not in (select email from cotizatie_la_zi)),
    'pot_intra_hackathon', (select count(*) from elevi where ore >= 90 and ore_vol >= 20 and public.ausf_checklist_complet(email)
                             and email not in (select lower(email) from public.hackathon_inscrieri
                                               where status = 'Finalizat' and coalesce(ore_aprobate, 0) >= 20)),
    'gata_de_certificat', (select count(*) from elevi where ore >= 120 and public.ausf_hackathon_finalizat(email)
                             and public.ausf_checklist_complet(email)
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
