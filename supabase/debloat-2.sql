begin;

drop index if exists public.activitati_facilitator_idx;
drop index if exists public.feedback_activitate_idx;

create or replace function public.ausf_notif_participari()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  r   public."Participari";
  loc text;
begin
  r := case when tg_op = 'DELETE' then old else new end;
  loc := coalesce(nullif(trim(r."ActivityName"), ''), 'activitate');

  if tg_op = 'UPDATE' then
    if coalesce(old."Status", '') <> 'Approved' and new."Status" = 'Approved' then
      perform public.ausf_notifica(new."VolunteerEmail", 'ore', 'Ore aprobate',
        format('Ți s-au aprobat %s ore la %s.', public.ausf_ore_text(new."Hours"), loc), 'total-hours');
    end if;
    if coalesce(old."Organiser Aproved", '') <> 'Absent' and coalesce(new."Organiser Aproved", '') = 'Absent' then
      perform public.ausf_notifica(new."VolunteerEmail", 'ore', 'Absent',
        format('La %s apari ca absent. S-au scăzut 2 ore.', loc), 'total-hours');
    end if;
    return new;
  end if;

  if coalesce(old."Status", '') = 'Pending'
     and public.ausf_my_email() <> ''
     and lower(trim(coalesce(old."VolunteerEmail", ''))) <> public.ausf_my_email()
     and (old."ActivityId" is null or exists (select 1 from public."Activitati" a where a.id = old."ActivityId")) then
    perform public.ausf_notifica(old."VolunteerEmail", 'ore', 'Cerere respinsă',
      format('Cererea de %s ore la %s a fost respinsă.', public.ausf_ore_text(old."Hours"), loc), 'total-hours');
  end if;
  return old;
end;
$$;

create or replace function public.ausf_push_aboneaza(p_endpoint text, p_p256dh text, p_auth text)
returns void language plpgsql security definer set search_path = public as $$
declare
  eu text := public.ausf_my_email();
begin
  if eu = '' then
    raise exception 'Trebuie să fii logat.';
  end if;
  delete from public.push_abonamente where endpoint = p_endpoint;
  insert into public.push_abonamente (email, endpoint, p256dh, auth)
  values (eu, p_endpoint, p_p256dh, p_auth);
  delete from public.push_abonamente
  where email = eu
    and id not in (select id from public.push_abonamente where email = eu order by creat_la desc limit 10);
end;
$$;

commit;
