begin;

insert into public."Voluntari" ("NumeComplet", "Email", "OreVoluntariat", "OreNeaprobate", "Privilegii")
select v.nume, v.email, 0, 0, 'Voluntar'
from (values
  ('Test Fondator', 'fondator@ausf.test'),
  ('Test Facilitator', 'facilitator@ausf.test'),
  ('Test Elev', 'elev@ausf.test')
) as v(nume, email)
where exists (select 1 from auth.users u where lower(u.email) = v.email)
  and not exists (select 1 from public."Voluntari" x where lower(trim(x."Email")) = v.email);

update public."Voluntari" set "Privilegii" = 'Owner', "NumeComplet" = 'Test Fondator'
where lower(trim("Email")) = 'fondator@ausf.test';

update public."Voluntari" set "Privilegii" = 'Facilitator', "NumeComplet" = 'Test Facilitator'
where lower(trim("Email")) = 'facilitator@ausf.test';

update public."Voluntari" set "NumeComplet" = 'Test Elev'
where lower(trim("Email")) = 'elev@ausf.test';

commit;
