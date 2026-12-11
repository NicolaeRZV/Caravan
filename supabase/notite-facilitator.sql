-- =====================================================================
--  Caravan / AUSF – Notițele fondatorilor + departamentul „Activism civic”
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor.
--  Nu șterge date. Partea 2 doar redenumește un departament.
-- =====================================================================

begin;

-- ---------- 1. Notițele fondatorilor ----------
-- Fiecare fondator își vede, adaugă, modifică și șterge doar notițele lui.
create table if not exists public.notite (
  id            bigint generated always as identity primary key,
  email         text not null default public.ausf_my_email(),
  text          text not null check (char_length(text) between 1 and 4000),
  creat_la      timestamptz not null default now(),
  actualizat_la timestamptz not null default now()
);

create index if not exists notite_email_idx on public.notite (lower(email));

alter table public.notite enable row level security;

drop policy if exists ausf_notite_select on public.notite;
create policy ausf_notite_select on public.notite
  for select to authenticated
  using (lower(email) = public.ausf_my_email() and public.ausf_is_owner());

drop policy if exists ausf_notite_insert on public.notite;
create policy ausf_notite_insert on public.notite
  for insert to authenticated
  with check (lower(email) = public.ausf_my_email() and public.ausf_is_owner());

drop policy if exists ausf_notite_update on public.notite;
create policy ausf_notite_update on public.notite
  for update to authenticated
  using (lower(email) = public.ausf_my_email() and public.ausf_is_owner())
  with check (lower(email) = public.ausf_my_email() and public.ausf_is_owner());

drop policy if exists ausf_notite_delete on public.notite;
create policy ausf_notite_delete on public.notite
  for delete to authenticated
  using (lower(email) = public.ausf_my_email() and public.ausf_is_owner());

-- Emailul e mereu al celui logat; data modificării se pune singură.
create or replace function public.ausf_notite_guard()
returns trigger language plpgsql as $$
begin
  if tg_op = 'INSERT' then
    new.email := public.ausf_my_email();
    new.creat_la := now();
  else
    new.email := old.email;
    new.creat_la := old.creat_la;
  end if;
  new.actualizat_la := now();
  return new;
end;
$$;

drop trigger if exists ausf_notite_guard on public.notite;
create trigger ausf_notite_guard
  before insert or update on public.notite
  for each row execute function public.ausf_notite_guard();

-- ---------- 2. „Activitati ciclism” devine „Activism civic” ----------
-- Aplicația citește oricum numele vechi ca „Activism civic”; asta doar curăță datele din Voluntari.
update public."Voluntari"
   set "Departament" = 'Activism civic'
 where "Departament" = 'Activitati ciclism';

-- Activitățile vechi cu „Activitati ciclism” rămân așa în tabel (regula de protecție
-- a tabelului Activitati nu permite modificarea lor de aici); aplicația le afișează
-- oricum ca „Activism civic”, iar la prima salvare primesc numele nou.

commit;
