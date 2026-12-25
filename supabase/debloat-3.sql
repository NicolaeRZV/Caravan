begin;

drop index if exists public.activitati_facilitator_idx;
drop index if exists public.feedback_activitate_idx;

revoke all on table
  public."Activitati", public."ChecklistACTIVITYS", public."Cotizatii",
  public."Participari", public."Voluntari", public.ausf_istoric,
  public.certificate, public.feedback, public.hackathoane,
  public.hackathon_inscrieri, public.notite
from anon;

revoke execute on function
  public.ausf_notif_participari(), public.ausf_notif_cotizatii(),
  public.ausf_notif_certificate(), public.ausf_notif_anunturi(),
  public.ausf_notif_activitati(), public.ausf_notificari_push()
from public, anon, authenticated;

alter function public.ausf_ore_text(numeric) set search_path = '';

commit;
