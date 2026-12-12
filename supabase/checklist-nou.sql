-- Pasul 23 – Checklistul nou „Checklist AUSF” (18 sarcini)
--
-- Prima sarcină („Am CV-ul pus la punct…”) rămâne, cu bifele ei.
-- Celelalte sarcini vechi se șterg (cu bifele lor), cu acordul fondatorilor.
-- Activitățile legate de o sarcină ștearsă rămân, doar fără legătura la checklist.
-- „Am ținut cel puțin 2 discursuri…” se bifează de 2 ori (o dată după fiecare discurs).

begin;

do $$
begin
  if not exists (
    select 1 from public."ChecklistACTIVITYS"
    where "CHECKLISTactivitate NAME" = 'Am CV-ul pus la punct și știu cum să mă prezint la un interviu de angajare'
  ) then
    raise exception 'Nu găsesc prima sarcină; nu schimb nimic.';
  end if;
end $$;

update public."Activitati"
   set "SpecialChecklistName" = null
 where "SpecialChecklistName" is not null
   and "SpecialChecklistName" <> 'Am CV-ul pus la punct și știu cum să mă prezint la un interviu de angajare';

delete from public."ChecklistACTIVITYS"
 where "CHECKLISTactivitate NAME" <> 'Am CV-ul pus la punct și știu cum să mă prezint la un interviu de angajare';

insert into public."ChecklistACTIVITYS" ("CHECKLISTactivitate NAME", "Finisshed list", "In progress", "Required 2") values
  ('Am ținut cel puțin 2 discursuri în fața unui public format din mai mult de 15 persoane', '', '', true),
  ('Am facilitat o activitate și am trecut printr-un proces de mentorat', '', '', false),
  ('Am inițiat și am organizat o activitate', '', '', false),
  ('Am făcut o prezentare în Canva', '', '', false),
  ('Am editat un videoclip și o fotografie în cadrul unei activități AUSF', '', '', false),
  ('Știu să calculez un buget', '', '', false),
  ('Am card și știu să fac plăți online', '', '', false),
  ('Am vorbit cu minim 5 necunoscuți cât timp am fost în Școala pentru Viață AUSF', '', '', false),
  ('Am o idee mai clară asupra viitoarei mele cariere', '', '', false),
  ('Mi-am făcut 2 prieteni noi în AUSF', '', '', false),
  ('Am gătit o rețetă nouă', '', '', false),
  ('Știu care sunt drepturile mele ca cetățean român', '', '', false),
  ('Știu cum pot să îmi micșorez amprenta de carbon asupra mediului', '', '', false),
  ('Știu să acord primul ajutor', '', '', false),
  ('Știu să prioritizez', '', '', false),
  ('Am mai multă încredere în mine', '', '', false),
  ('M-am distrat alături de AUSF', '', '', false);

commit;
