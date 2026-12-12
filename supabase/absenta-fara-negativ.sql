-- „Nu a venit (−2h)”: orele de activități nu mai pot coborî sub 0.
-- Nu schimbă date, doar înlocuiește funcția de calcul și recalculează contoarele.

begin;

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
           public.ausf_e_voluntariat("ActivityId", "ActivityName") as vol,
           coalesce("Organiser Aproved", '') = 'Absent' as absent
    from public."Participari"
    where lower(trim("VolunteerEmail")) = lower(trim(p_email))
  ),
  hk as (
    select coalesce(sum(ore_aprobate), 0)::numeric as ore
    from public.hackathon_inscrieri
    where lower(trim(email)) = lower(trim(p_email))
  )
  select
    greatest(0::numeric,
      coalesce(sum(ore) filter (where st = 'Approved' and not vol), 0) + (select ore from hk)
        - (2 * count(*) filter (where absent and not vol))::numeric),
    coalesce(sum(ore) filter (where st = 'Approved' and vol), 0),
    coalesce(sum(ore) filter (where st = 'Pending' and not vol), 0),
    coalesce(sum(ore) filter (where st = 'Pending' and vol), 0)
  from p
$$;

revoke all on function public.ausf_ore_calculate(text) from public, anon, authenticated;

update public."Voluntari" set "OreVoluntariat" = "OreVoluntariat"
where coalesce("OreVoluntariat", 0) < 0;

commit;
