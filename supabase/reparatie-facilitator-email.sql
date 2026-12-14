-- =====================================================================
--  Caravan / AUSF – repară adăugarea activităților (14 dec. 2026)
-- =====================================================================
--  Coloana "FacilitatorEmail" din tabelul Activitati lipsea (ștearsă sau
--  redenumită din dashboard). Regulile ausf_activitati_before_insert și
--  ausf_activitati_guard o folosesc, așa că ORICE activitate nouă era
--  refuzată cu: record "new" has no field "FacilitatorEmail".
--
--  Ce face: pune coloana la loc și o completează pentru activitățile
--  existente din numele organizatorului (Voluntari.NumeComplet → Email).
--  Nu șterge și nu modifică nimic altceva. Coloana "FacilitatorTelefon"
--  rămâne cum e.
-- =====================================================================

begin;

alter table public."Activitati" add column if not exists "FacilitatorEmail" text;

update public."Activitati" a
set "FacilitatorEmail" = lower(trim(v."Email"))
from public."Voluntari" v
where a."FacilitatorEmail" is null
  and coalesce(trim(a."Organizatori"), '') <> ''
  and lower(trim(v."NumeComplet")) = lower(trim(a."Organizatori"));

commit;
