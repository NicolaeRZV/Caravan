begin;

drop policy if exists ausf_voluntari_insert on public."Voluntari";

alter table public."Participari"
  alter column "Hours" type numeric(6,1) using "Hours"::numeric;

alter table public."Voluntari"
  alter column "OreVoluntariat"  type numeric(7,1) using "OreVoluntariat"::numeric,
  alter column "OreNeaprobate"   type numeric(7,1) using "OreNeaprobate"::numeric,
  alter column "OreNeaprobateV2" type numeric(7,1) using "OreNeaprobateV2"::numeric,
  alter column "OreAprobateV2"   type numeric(7,1) using "OreAprobateV2"::numeric;

create policy ausf_voluntari_insert on public."Voluntari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (
      lower(trim("Email")) = public.ausf_my_email()
      and coalesce("Privilegii", 'Voluntar') = 'Voluntar'
    )
  );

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

  new."Status" := 'Pending';

  if new."ActivityId" is not null then
    select "Nume", "Ore" into act from public."Activitati" where id = new."ActivityId";
    if not found then
      raise exception 'Activitatea nu există.' using errcode = '23503';
    end if;
    new."Hours" := act."Ore";
    new."ActivityName" := act."Nume";

    if lower(trim(coalesce(new."Organiser", ''))) = public.ausf_my_email() then
      raise exception 'Nu îți poți confirma singur prezența. Cere-i unui fondator să adauge orele.'
        using errcode = '42501';
    end if;
    new."Organiser Aproved" := 'Pending';
  else
    new."Organiser" := null;
    new."Organiser Aproved" := null;
  end if;
  return new;
end;
$$;

revoke all on function public.ausf_participari_before_insert() from public, anon, authenticated;

commit;
