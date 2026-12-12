-- =====================================================================
--  Caravan / AUSF – Securitate 2 (după verificarea din 12 dec. 2026)
--  Rulat o dată în Supabase → SQL Editor (12 dec. 2026), după toate celelalte.
--  Nu modifică și nu șterge date.
-- =====================================================================
--
--  1. Emailul după nume: orice elev logat putea afla emailul oricărui membru
--     dacă îi știa numele. Acum elevii pot afla doar emailul facilitatorilor și
--     al fondatorilor (de care aplicația are nevoie când te înscrii la o
--     activitate). Fondatorii și facilitatorii pot căuta pe oricine, ca înainte.
--  2. Participanții unei activități: un facilitator putea trece pe oricine
--     la propria activitate și îi vedea apoi telefonul. Acum doar fondatorii
--     adaugă alți oameni; facilitatorul poate scoate participanți și se poate
--     trece pe el, ca oricine. (În aplicație, „Adaugă participant” e oricum
--     doar la fondatori.)
-- =====================================================================

begin;

-- ---------- 1. Emailul după nume ----------
create or replace function public.ausf_email_by_name(p_name text)
returns text
language sql stable security definer
set search_path = public
as $$
  select lower(trim(v."Email")) from public."Voluntari" v
  where lower(trim(v."NumeComplet")) = lower(trim(p_name))
    and (
      public.ausf_is_facilitator()
      or coalesce(v."Privilegii", '') in ('Facilitator', 'Owner')
    )
  limit 1
$$;

revoke all on function public.ausf_email_by_name(text) from public, anon;
grant execute on function public.ausf_email_by_name(text) to authenticated;

-- ---------- 2. Participanții adăugați de facilitatori ----------
-- Adevărat dacă în lista nouă a apărut cineva care nu era înainte și nu e
-- chiar utilizatorul (după email sau după nume).
create or replace function public.ausf_adauga_pe_altii(old_t text, new_t text)
returns boolean
language sql stable
set search_path = public
as $$
  select exists (
    select 1
    from unnest(public.ausf_list_items(new_t)) as n(v)
    where v not in (select unnest(public.ausf_list_items(old_t)))
      and lower(trim(v)) <> public.ausf_my_email()
      and lower(trim(v)) <> coalesce(public.ausf_my_name(), '')
  )
$$;

create or replace function public.ausf_activitati_before_insert()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if public.ausf_is_owner() then
    new."FacilitatorEmail" := nullif(lower(trim(coalesce(new."FacilitatorEmail", ''))), '');
    return new;
  end if;
  new."FacilitatorEmail" := public.ausf_my_email();
  -- Facilitatorul nu poate porni o activitate cu alți participanți deja trecuți.
  if public.ausf_adauga_pe_altii('', new."Participanti") then
    new."Participanti" := '';
  end if;
  return new;
end;
$$;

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
    if public.ausf_adauga_pe_altii(old."Participanti", new."Participanti") then
      raise exception 'Doar fondatorii pot adăuga alți participanți.'
        using errcode = '42501';
    end if;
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

-- ausf_adauga_pe_altii rămâne apelabilă: o folosește regula de mai sus, care
-- rulează cu drepturile utilizatorului. Răspunde doar adevărat/fals.
revoke all on function public.ausf_activitati_before_insert() from public, anon, authenticated;
revoke all on function public.ausf_activitati_guard() from public, anon, authenticated;

commit;
