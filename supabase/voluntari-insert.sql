-- =====================================================================
--  Caravan / AUSF – Reparație: regula de creare a rândului din Voluntari
--  Rulat o dată în Supabase → SQL Editor. Nu modifică și nu șterge date.
-- =====================================================================
--
--  reparatii-verificare.sql (rulat după ore-calculate.sql) pusese la loc
--  condiția „OreVoluntariat = 0 și OreAprobateV2 = 0”. Cum triggerul
--  ausf_voluntari_ore calculează orele din cereri înainte de verificare,
--  un elev cu cereri deja aprobate, dar fără rând în Voluntari, nu și-ar mai
--  fi putut crea rândul. Regula revine la forma din ore-calculate.sql.
--  Siguranța rămâne: orele trimise de aplicație sunt oricum înlocuite cu
--  cele calculate, iar rangul nou poate fi doar „Voluntar”.
-- =====================================================================

begin;

drop policy if exists ausf_voluntari_insert on public."Voluntari";
create policy ausf_voluntari_insert on public."Voluntari"
  for insert to authenticated
  with check (
    public.ausf_is_owner()
    or (
      lower(trim("Email")) = public.ausf_my_email()
      and coalesce("Privilegii", 'Voluntar') = 'Voluntar'
    )
  );

commit;
