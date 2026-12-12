-- =====================================================================
--  Caravan / AUSF – Feedback după activități (steluțe + „ce ai schimba?”)
--  Se rulează O SINGURĂ DATĂ în Supabase → SQL Editor, după rls.sql și
--  facilitatori-activitati.sql. Nu modifică și nu șterge date existente.
-- =====================================================================
--
--  • Elevul dă feedback doar la activitățile la care a fost înscris și care
--    au avut deja loc. Un singur feedback pe activitate (îl poate modifica).
--  • Fondatorii văd tot, cu numele elevului.
--  • Facilitatorii văd feedbackul activităților lor FĂRĂ nume (anonim),
--    prin funcția ausf_feedback_activitati_mele(), ca elevii să fie sinceri.
-- =====================================================================

begin;

create table if not exists public.feedback (
  id               bigint generated always as identity primary key,
  activitate_id    bigint not null references public."Activitati"(id) on delete cascade,
  email            text not null default public.ausf_my_email(),
  nota_activitate  smallint not null check (nota_activitate between 1 and 5),
  nota_echipa      smallint not null check (nota_echipa between 1 and 5),
  ce_ai_schimba    text check (char_length(ce_ai_schimba) <= 500),
  creat_la         timestamptz not null default now(),
  actualizat_la    timestamptz not null default now(),
  unique (activitate_id, email)
);

create index if not exists feedback_activitate_idx on public.feedback (activitate_id);

alter table public.feedback enable row level security;

-- Poate da feedback cine a fost înscris la o activitate care a avut deja loc.
create or replace function public.ausf_pot_da_feedback(p_activitate_id bigint)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public."Activitati" a
    where a.id = p_activitate_id
      and a."Data" <= current_date
      and exists (
        select 1 from unnest(string_to_array(coalesce(a."Participanti", ''), ',')) as x
        where lower(trim(x)) = public.ausf_my_email()
           or (public.ausf_my_name() <> '' and lower(trim(x)) = public.ausf_my_name())
      )
  )
$$;

drop policy if exists ausf_feedback_select on public.feedback;
create policy ausf_feedback_select on public.feedback
  for select to authenticated
  using (lower(email) = public.ausf_my_email() or public.ausf_is_owner());

drop policy if exists ausf_feedback_insert on public.feedback;
create policy ausf_feedback_insert on public.feedback
  for insert to authenticated
  with check (lower(email) = public.ausf_my_email() and public.ausf_pot_da_feedback(activitate_id));

drop policy if exists ausf_feedback_update on public.feedback;
create policy ausf_feedback_update on public.feedback
  for update to authenticated
  using (lower(email) = public.ausf_my_email())
  with check (lower(email) = public.ausf_my_email());

drop policy if exists ausf_feedback_delete on public.feedback;
create policy ausf_feedback_delete on public.feedback
  for delete to authenticated
  using (public.ausf_is_owner());

-- Emailul e mereu al celui logat; activitatea nu se poate schimba după trimitere.
create or replace function public.ausf_feedback_guard()
returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.email := public.ausf_my_email();
    new.creat_la := now();
  else
    new.email := old.email;
    new.activitate_id := old.activitate_id;
    new.creat_la := old.creat_la;
  end if;
  new.ce_ai_schimba := nullif(trim(coalesce(new.ce_ai_schimba, '')), '');
  new.actualizat_la := now();
  return new;
end;
$$;

drop trigger if exists ausf_feedback_guard on public.feedback;
create trigger ausf_feedback_guard
  before insert or update on public.feedback
  for each row execute function public.ausf_feedback_guard();

-- Facilitatorii: feedbackul activităților lor, fără nume.
create or replace function public.ausf_feedback_activitati_mele()
returns table (
  activitate_id    bigint,
  nota_activitate  smallint,
  nota_echipa      smallint,
  ce_ai_schimba    text,
  creat_la         timestamptz
)
language sql stable security definer set search_path = public as $$
  select f.activitate_id, f.nota_activitate, f.nota_echipa, f.ce_ai_schimba, f.creat_la
  from public.feedback f
  join public."Activitati" a on a.id = f.activitate_id
  where public.ausf_is_owner()
     or public.ausf_e_activitatea_mea(a."FacilitatorEmail", a."Organizatori")
  order by f.creat_la desc
$$;

revoke all on function public.ausf_pot_da_feedback(bigint) from public, anon;
grant execute on function public.ausf_pot_da_feedback(bigint) to authenticated;
revoke all on function public.ausf_feedback_activitati_mele() from public, anon;
grant execute on function public.ausf_feedback_activitati_mele() to authenticated;
revoke all on function public.ausf_feedback_guard() from public, anon, authenticated;

commit;
