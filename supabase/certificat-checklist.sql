-- După hackathon.sql și ore-calculate.sql. Verifică înscrierile noi,
-- reînscrierile și emiterea. Certificatele existente rămân valabile.
begin;

create or replace function public.ausf_checklist_complet(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public."ChecklistACTIVITYS") and not exists (
    select 1 from public."ChecklistACTIVITYS" c
    where not exists (
      select 1 from unnest(string_to_array(c."Finisshed list", ',')) as t(email)
      where trim(t.email) <> '' and lower(trim(t.email)) = lower(trim(p_email))
    )
  )
$$;

create or replace function public.ausf_hackathon_finalizat(p_email text)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(sum(ore_aprobate), 0) >= 20
  from public.hackathon_inscrieri
  where status = 'Finalizat' and lower(trim(email)) = lower(trim(p_email))
$$;

create or replace function public.ausf_verifica_parcurs()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  ore record;
begin
  if tg_table_name = 'hackathon_inscrieri' then
    if new.status <> 'Inscris' then return new; end if;
    if tg_op = 'UPDATE' and old.status = 'Inscris' and old.email = new.email
       and old.hackathon_id = new.hackathon_id then return new; end if;
  end if;
  if not public.ausf_checklist_complet(new.email) then
    raise exception 'Checklistul trebuie să fie complet.';
  end if;
  select * into ore from public.ausf_ore_calculate(new.email);
  if tg_table_name = 'certificate' then
    if not public.ausf_hackathon_finalizat(new.email) then
      raise exception 'Hackathonul trebuie să fie finalizat.';
    end if;
    if ore.ore_activitati + ore.ore_voluntariat < 120 then
      raise exception 'Certificatul necesită 120 de ore aprobate.';
    end if;
    new.ore_total := ore.ore_activitati + ore.ore_voluntariat;
  else
    if ore.ore_voluntariat < 20 or ore.ore_activitati + ore.ore_voluntariat < 90 then
      raise exception 'Ai nevoie de 90 de ore aprobate, inclusiv 20 de voluntariat.';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.ausf_checklist_complet(text) from public, anon, authenticated;
revoke all on function public.ausf_hackathon_finalizat(text) from public, anon, authenticated;
revoke all on function public.ausf_verifica_parcurs() from public, anon, authenticated;

drop trigger if exists ausf_certificat_checklist on public.certificate;
create trigger ausf_certificat_checklist before insert or update of email on public.certificate
  for each row execute function public.ausf_verifica_parcurs();

-- Se execută după ausf_hk_before_insert, care setează emailul elevului.
drop trigger if exists ausf_hk_parcurs on public.hackathon_inscrieri;
create trigger ausf_hk_parcurs before insert or update of status, email, hackathon_id on public.hackathon_inscrieri
  for each row execute function public.ausf_verifica_parcurs();
commit;
