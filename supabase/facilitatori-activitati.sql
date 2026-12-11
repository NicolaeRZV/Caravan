-- =====================================================================
--  Caravan / AUSF – Facilitatorii organizează activități (Etapa 6)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, după facilitatori.sql.
--  Nu șterge date. Adaugă o coloană nouă, goală, în Activitati.
--
--  Facilitator = rândul din Voluntari are Privilegii = 'Facilitator'.
--   • poate crea activități (apar direct elevilor);
--   • își poate modifica și șterge DOAR activitățile lui;
--   • vede participanții activităților lui, cu numărul de telefon
--     (funcția ausf_participantii_mei; nimeni altcineva nu primește telefoanele).
--  Fondatorii pot în continuare totul.
--
--  Legătura activitate → facilitator: coloana nouă "FacilitatorEmail".
--  La activitățile create de un facilitator se pune singură (emailul lui).
--  Pentru activitățile mai vechi contează și „Organizatori”, dacă acolo e
--  scris exact numele sau emailul facilitatorului.
-- =====================================================================

begin;

alter table public."Activitati" add column if not exists "FacilitatorEmail" text;
create index if not exists activitati_facilitator_idx on public."Activitati" (lower("FacilitatorEmail"));

-- Numele meu complet (din Voluntari), pentru potrivirea cu „Organizatori”.
create or replace function public.ausf_my_name()
returns text language sql stable security definer set search_path = public as $$
  select lower(trim("NumeComplet")) from public."Voluntari"
  where lower(trim("Email")) = public.ausf_my_email()
  limit 1
$$;

-- E activitatea mea (ca facilitator)?
create or replace function public.ausf_e_activitatea_mea(p_facilitator_email text, p_organizatori text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.ausf_is_facilitator() and (
       lower(trim(coalesce(p_facilitator_email, ''))) = public.ausf_my_email()
    or lower(trim(coalesce(p_organizatori, ''))) = public.ausf_my_email()
    or (public.ausf_my_name() <> '' and lower(trim(coalesce(p_organizatori, ''))) = public.ausf_my_name())
  )
$$;

-- ---------- Reguli pe Activitati ----------
drop policy if exists ausf_activitati_insert on public."Activitati";
create policy ausf_activitati_insert on public."Activitati"
  for insert to authenticated
  with check (public.ausf_is_owner() or public.ausf_is_facilitator());

drop policy if exists ausf_activitati_delete on public."Activitati";
create policy ausf_activitati_delete on public."Activitati"
  for delete to authenticated
  using (
    public.ausf_is_owner()
    or public.ausf_e_activitatea_mea("FacilitatorEmail", "Organizatori")
  );

-- La creare de către un facilitator: activitatea e a lui.
create or replace function public.ausf_activitati_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.ausf_is_owner() then
    new."FacilitatorEmail" := nullif(lower(trim(coalesce(new."FacilitatorEmail", ''))), '');
    return new;
  end if;
  new."FacilitatorEmail" := public.ausf_my_email();
  return new;
end;
$$;

drop trigger if exists ausf_activitati_before_insert on public."Activitati";
create trigger ausf_activitati_before_insert
  before insert on public."Activitati"
  for each row execute function public.ausf_activitati_before_insert();

-- La modificare: fondatorii orice; facilitatorul orice la activitatea lui
-- (dar nu o poate „da” altcuiva); ceilalți doar se înscriu / se retrag.
create or replace function public.ausf_activitati_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if public.ausf_is_owner() then
    return new;
  end if;
  if public.ausf_e_activitatea_mea(old."FacilitatorEmail", old."Organizatori") then
    new."FacilitatorEmail" := coalesce(old."FacilitatorEmail", public.ausf_my_email());
    return new;
  end if;
  if not public.ausf_only_columns_changed(to_jsonb(old), to_jsonb(new), array['Participanti'])
     or not public.ausf_only_self_changed(old."Participanti", new."Participanti") then
    raise exception 'Te poți înscrie sau retrage doar pe tine.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------- Participanții activităților mele, cu telefon ----------
-- Fiecare facilitator primește doar activitățile lui. (Fondatorii sunt și ei
-- „facilitatori” pentru activitățile unde apar ca organizatori; telefoanele
-- tuturor le văd oricum în tab-ul Voluntari.)
create or replace function public.ausf_participantii_mei()
returns table (
  activitate_id   bigint,
  activitate      text,
  data            date,
  ora             text,
  locatie         text,
  nume            text,
  email           text,
  telefon         text
)
language sql stable security definer set search_path = public as $$
  with mele as (
    select a.id, a."Nume", a."Data", a."Ora Organizarii", a."Locatie", a."Participanti"
    from public."Activitati" a
    where public.ausf_e_activitatea_mea(a."FacilitatorEmail", a."Organizatori")
  ),
  p as (
    select m.*, trim(x) as cine
    from mele m
    cross join lateral unnest(string_to_array(coalesce(m."Participanti", ''), ',')) as x
    where trim(x) <> ''
  )
  select m.id, m."Nume", m."Data", m."Ora Organizarii", m."Locatie",
         coalesce(nullif(trim(v."NumeComplet"), ''), p.cine)::text,
         lower(trim(coalesce(v."Email", case when p.cine like '%@%' then p.cine end)))::text,
         v."Telefon"::text
  from mele m
  left join p on p.id = m.id
  left join lateral (
    select * from public."Voluntari" v
    where lower(trim(v."Email")) = lower(p.cine) or lower(trim(v."NumeComplet")) = lower(p.cine)
    order by (lower(trim(v."Email")) = lower(p.cine)) desc
    limit 1
  ) v on true
  order by m."Data" desc nulls last, m.id, 6
$$;

revoke all on function public.ausf_participantii_mei() from public, anon;
grant execute on function public.ausf_participantii_mei() to authenticated;

revoke all on function public.ausf_activitati_before_insert() from public, anon, authenticated;
revoke all on function public.ausf_activitati_guard() from public, anon, authenticated;
revoke all on function public.ausf_e_activitatea_mea(text, text) from public, anon;
grant execute on function public.ausf_e_activitatea_mea(text, text) to authenticated;
revoke all on function public.ausf_my_name() from public, anon;
grant execute on function public.ausf_my_name() to authenticated;

commit;
