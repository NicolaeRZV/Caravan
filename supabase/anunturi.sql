-- =====================================================================
--  Caravan / AUSF – Anunțuri de la fondatoare (prima pagină)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Creează un tabel nou; nu modifică și nu șterge date existente.
-- =====================================================================
--
--  • Toți membrii logați citesc anunțurile.
--  • Doar fondatorii (Owner) le scriu, le modifică și le șterg.
--  • „pana_la” e opțional: după această zi anunțul nu mai apare.
-- =====================================================================

begin;

create table if not exists public.anunturi (
  id        bigint generated always as identity primary key,
  text      text not null check (char_length(trim(text)) between 3 and 600),
  pana_la   date,
  autor     text not null default public.ausf_my_email(),
  creat_la  timestamptz not null default now()
);

create index if not exists anunturi_creat_la_idx on public.anunturi (creat_la desc);

alter table public.anunturi enable row level security;

drop policy if exists ausf_anunturi_select on public.anunturi;
create policy ausf_anunturi_select on public.anunturi
  for select to authenticated
  using (true);

drop policy if exists ausf_anunturi_insert on public.anunturi;
create policy ausf_anunturi_insert on public.anunturi
  for insert to authenticated
  with check (public.ausf_is_owner() and lower(autor) = public.ausf_my_email());

drop policy if exists ausf_anunturi_update on public.anunturi;
create policy ausf_anunturi_update on public.anunturi
  for update to authenticated
  using (public.ausf_is_owner())
  with check (public.ausf_is_owner());

drop policy if exists ausf_anunturi_delete on public.anunturi;
create policy ausf_anunturi_delete on public.anunturi
  for delete to authenticated
  using (public.ausf_is_owner());

revoke all on public.anunturi from anon;
grant select, insert, update, delete on public.anunturi to authenticated;

commit;
