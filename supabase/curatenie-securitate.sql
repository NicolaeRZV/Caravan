begin;

alter table public."Role Permisions" enable row level security;
revoke all on table public."Role Permisions" from anon, authenticated;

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
