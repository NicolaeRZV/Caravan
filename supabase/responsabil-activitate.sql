begin;

alter table public."Activitati" add column if not exists "Responsabil" text;

commit;

notify pgrst, 'reload schema';
