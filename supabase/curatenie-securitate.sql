-- =====================================================================
--  Caravan / AUSF – Curățenie de securitate (după verificarea din 12 dec. 2026)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Nu modifică și nu șterge date. Repară avertismentele din Security Advisor:
--   1. tabelul nefolosit "Role Permisions" era deschis oricui (citire + scriere);
--   2. 11 funcții nu aveau „search_path” fixat;
--   3. funcțiile folosite doar de declanșatoare (triggere) puteau fi apelate direct.
-- =====================================================================

begin;

-- 1. "Role Permisions": nu e folosit de aplicație. Pornim protecția (RLS) fără
--    nicio regulă, deci nimeni din afară nu-l mai poate citi sau modifica.
--    Tabelul și conținutul lui rămân neatinse.
alter table public."Role Permisions" enable row level security;
revoke all on table public."Role Permisions" from anon, authenticated;

-- 2. search_path fix pentru toate funcțiile ausf_ care nu-l au.
--    (Fără el, o funcție ar putea folosi, din greșeală, un tabel cu același nume din altă schemă.)
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as semnatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ausf\_%'
      and (p.proconfig is null
           or not exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%'))
  loop
    execute format('alter function %s set search_path = public', f.semnatura);
  end loop;
end;
$$;

-- 3. Funcțiile de tip trigger nu trebuie apelate direct de nimeni.
--    Declanșatoarele continuă să meargă: Postgres verifică dreptul doar la crearea lor.
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as semnatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'ausf\_%'
      and p.prorettype = 'trigger'::regtype
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f.semnatura);
  end loop;
end;
$$;

commit;
