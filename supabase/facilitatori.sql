-- =====================================================================
--  Caravan / AUSF – Lista de participanți pentru facilitatori
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, DUPĂ supabase/rls.sql.
--  Nu modifică și nu șterge date. Nu schimbă regulile tabelului Voluntari.
-- =====================================================================
--
--  Facilitatorii (Privilegii = 'Facilitator') și fondatorii pot vedea
--  checklistul fiecărui elev. Ca să știe cui aparține fiecare bifă, au nevoie
--  de lista cu nume și email. Funcția de mai jos dă DOAR nume, email și rang,
--  fără telefon sau alte date, și doar facilitatorilor și fondatorilor.
--  Ceilalți elevi primesc o listă goală.
-- =====================================================================

create or replace function public.ausf_is_facilitator()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (
    select 1 from public."Voluntari"
    where lower(trim("Email")) = public.ausf_my_email()
      and "Privilegii" in ('Facilitator', 'Owner')
  )
$$;

create or replace function public.ausf_participanti_lista()
returns table (nume text, email text, privilegii text)
language sql stable security definer
set search_path = public
as $$
  select coalesce(nullif(trim(v."NumeComplet"), ''), v."Email")::text,
         lower(trim(v."Email"))::text,
         coalesce(v."Privilegii", 'Voluntar')::text
  from public."Voluntari" v
  where public.ausf_is_facilitator()
    and coalesce(trim(v."Email"), '') <> ''
  order by 1
$$;

revoke all on function public.ausf_participanti_lista() from public, anon;
grant execute on function public.ausf_participanti_lista() to authenticated;
revoke all on function public.ausf_is_facilitator() from public, anon;
grant execute on function public.ausf_is_facilitator() to authenticated;
