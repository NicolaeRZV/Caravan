begin;

alter table public."Voluntari"
  alter column "Telefon" type text
  using case
    when "Telefon" is null then null
    when "Telefon"::text ~ '^7[0-9]{8}$' then '0' || "Telefon"::text
    else "Telefon"::text
  end;

commit;
