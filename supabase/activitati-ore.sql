begin;

alter table public."Activitati"
  alter column "Ore" type numeric(4,1);

commit;
