-- După certificat-checklist.sql și cotizatii.sql. Rangurile existente rămân valabile.
begin;

create or replace function public.ausf_verifica_facilitator()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if lower(trim(coalesce(new."Privilegii", ''))) <> 'facilitator' then return new; end if;
  if tg_op = 'UPDATE' then
    if lower(trim(old."Privilegii")) = 'facilitator' then return new; end if;
  end if;
  if not public.ausf_hackathon_finalizat(new."Email") or not exists (
    select 1 from public.certificate c where lower(trim(c.email)) = lower(trim(new."Email"))
  ) then
    raise exception 'Pentru rolul de facilitator sunt necesare Hackathonul finalizat și certificatul emis.';
  end if;
  return new;
end;
$$;
revoke all on function public.ausf_verifica_facilitator() from public, anon, authenticated;
drop trigger if exists ausf_verifica_facilitator on public."Voluntari";
create trigger ausf_verifica_facilitator before insert or update of "Privilegii" on public."Voluntari"
  for each row execute function public.ausf_verifica_facilitator();

-- Dovezile noi sunt verificate după normalizarea adresei de către triggerul de cotizații.
drop policy if exists ausf_fara_cotizatie_facilitatori on public."Cotizatii";
create policy ausf_fara_cotizatie_facilitatori on public."Cotizatii"
  as restrictive for insert to authenticated
  with check (not exists (
    select 1 from public."Voluntari" v
    where lower(trim(v."Email")) = lower(trim("Cotizatii".email))
      and lower(trim(v."Privilegii")) = 'facilitator'
  ));

commit;
