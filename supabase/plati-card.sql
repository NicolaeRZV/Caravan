begin;

alter table public."Cotizatii"
  add column if not exists metoda text not null default 'dovada',
  add column if not exists stripe_session_id text,
  add column if not exists chitanta_url text;

alter table public."Cotizatii" drop constraint if exists cotizatii_metoda_check;
alter table public."Cotizatii" add constraint cotizatii_metoda_check
  check (metoda in ('dovada', 'card'));

alter table public."Cotizatii" drop constraint if exists cotizatii_stripe_session_unic;
alter table public."Cotizatii" add constraint cotizatii_stripe_session_unic
  unique (stripe_session_id);

alter table public."Cotizatii" drop constraint if exists cotizatii_chitanta_check;
alter table public."Cotizatii" add constraint cotizatii_chitanta_check
  check (chitanta_url is null or chitanta_url like 'https://pay.stripe.com/%');

create or replace function public.ausf_e_server()
returns boolean language sql stable set search_path = public as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role'
$$;

create or replace function public.ausf_cotizatii_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.perioada_start := date_trunc('month', new.perioada_start)::date;

  if tg_op = 'INSERT' then
    if not public.ausf_e_server() then
      new.metoda := 'dovada';
      new.stripe_session_id := null;
      new.chitanta_url := null;
      if not public.ausf_is_owner() then
        new.email := public.ausf_my_email();
        new.user_id := auth.uid();
        new.status := 'In verificare';
        new.motiv_respingere := null;
        new.verificat_de := null;
        new.verificat_la := null;
      end if;
    end if;
  elsif tg_op = 'UPDATE' then
    if not public.ausf_e_server() then
      new.metoda := old.metoda;
      new.stripe_session_id := old.stripe_session_id;
      new.chitanta_url := old.chitanta_url;
    end if;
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

create or replace function public.ausf_cotizatie_urmatoarea(p_email text)
returns date
language sql stable security definer set search_path = public as $$
  with pana as (
    select max((date_trunc('month', perioada_start) + make_interval(months => perioada_luni))::date) as p
    from public."Cotizatii"
    where lower(trim(email)) = lower(trim(p_email)) and status = 'Confirmata'
  ), luna as (
    select date_trunc('month', (now() at time zone 'Europe/Bucharest'))::date as l
  )
  select case
    when pana.p is null or pana.p <= (luna.l - interval '12 months')::date then luna.l
    else pana.p
  end
  from pana, luna
$$;

create or replace function public.ausf_inregistreaza_plata_card(
  p_email text, p_user_id uuid, p_suma numeric, p_luni integer,
  p_session text, p_chitanta text
)
returns bigint
language plpgsql security definer set search_path = public as $$
declare
  v_email text := lower(trim(p_email));
  v_id bigint;
begin
  if not public.ausf_e_server() then
    raise exception 'Doar serverul poate înregistra plăți cu cardul';
  end if;
  if v_email = '' or p_session is null or p_session = '' then
    raise exception 'Date lipsă pentru plata cu cardul';
  end if;

  perform pg_advisory_xact_lock(hashtext('ausf_cotizatie_' || v_email));

  select id into v_id from public."Cotizatii" where stripe_session_id = p_session;
  if found then
    return v_id;
  end if;

  insert into public."Cotizatii" (
    user_id, email, suma, data_platii, perioada_start, perioada_luni,
    metoda, stripe_session_id, chitanta_url, status, verificat_de, verificat_la
  ) values (
    p_user_id, v_email, p_suma, (now() at time zone 'Europe/Bucharest')::date,
    public.ausf_cotizatie_urmatoarea(v_email), coalesce(p_luni, 3),
    'card', p_session,
    case when p_chitanta like 'https://pay.stripe.com/%' then p_chitanta end,
    'Confirmata', 'Stripe', now()
  )
  returning id into v_id;
  return v_id;
end;
$$;

revoke all on function public.ausf_cotizatie_urmatoarea(text) from public, anon, authenticated;
revoke all on function public.ausf_inregistreaza_plata_card(text, uuid, numeric, integer, text, text) from public, anon, authenticated;
grant execute on function public.ausf_cotizatie_urmatoarea(text) to service_role;
grant execute on function public.ausf_inregistreaza_plata_card(text, uuid, numeric, integer, text, text) to service_role;

commit;
