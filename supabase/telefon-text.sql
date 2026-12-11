-- Coloana Voluntari.Telefon devine TEXT (era număr: pierdea zeroul din față
-- și refuza numerele scrise cu spații sau cu +40).
-- Numerele de mobil de 9 cifre care încep cu 7 își primesc înapoi zeroul: 7xxxxxxxx → 07xxxxxxxx.
-- Restul numerelor rămân exact cum sunt.
begin;

alter table public."Voluntari"
  alter column "Telefon" type text
  using case
    when "Telefon" is null then null
    when "Telefon"::text ~ '^7[0-9]{8}$' then '0' || "Telefon"::text
    else "Telefon"::text
  end;

commit;
