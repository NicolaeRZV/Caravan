// Trimite pe telefon notificările din tabelul „notificari” care n-au plecat încă.
// O cheamă baza de date după fiecare notificare nouă (vezi supabase/notificari.sql).
// Nu primește nimic de la cine o cheamă: oricine ar chema-o, trimite doar ce e deja în tabel.
import webpush from 'npm:web-push@3.6.7';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL') ?? '';
function cheieServer() {
  try {
    const chei = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}');
    const cheie = chei.default ?? Object.values(chei)[0];
    if (typeof cheie === 'string' && cheie) return cheie;
    return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  } catch {
    return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
  }
}
const SERVER_KEY = cheieServer();

// Cheia publică e aceeași cu cea din js/notificari.js. Cheia privată stă doar în Supabase (Secrets).
const VAPID_PUBLIC = 'BNxeoUQpGYVupfCuH4WP9ESOQdpfNCHmZY58WKUk0KmEH-0d-nns4vP7EiNXI-cDnskRUA-y1lb95oyz-yf_-SM';
// Dacă la lipire au intrat și spații sau alt text, păstrăm doar cheia (43 de caractere).
const VAPID_PRIVATE = (() => {
  const brut = (Deno.env.get('VAPID_PRIVATE_KEY') ?? '').replace(/=+/g, '');
  const gasite = brut.match(/[A-Za-z0-9_-]{43}/g);
  return gasite ? gasite[gasite.length - 1] : '';
})();
const VAPID_SUBJECT = Deno.env.get('VAPID_SUBJECT') ?? 'https://www.stropdefericire.ro';

function raspuns(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function antetServer(extra: Record<string, string> = {}): Record<string, string> {
  const h: Record<string, string> = { apikey: SERVER_KEY, 'Content-Type': 'application/json', ...extra };
  if (SERVER_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SERVER_KEY}`;
  return h;
}

type Notificare = { id: number; email: string; titlu: string; text: string; tab: string | null };
type Abonament = { id: number; email: string; endpoint: string; p256dh: string; auth: string };

// Le „ia” pe toate cele netrimise dintr-o singură mișcare, ca două apeluri deodată să nu le trimită de două ori.
async function iaNetrimise(): Promise<Notificare[]> {
  const deLa = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/notificari?push_trimis=eq.false&creat_la=gte.${encodeURIComponent(deLa)}&select=id,email,titlu,text,tab`,
    { method: 'PATCH', headers: antetServer({ Prefer: 'return=representation' }), body: JSON.stringify({ push_trimis: true }) },
  );
  if (!res.ok) throw new Error(`notificari ${res.status} ${await res.text()}`);
  return await res.json();
}

async function abonamente(emailuri: string[]): Promise<Abonament[]> {
  const lista = emailuri.map((e) => `"${e.replace(/"/g, '')}"`).join(',');
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/push_abonamente?email=in.(${encodeURIComponent(lista)})&select=id,email,endpoint,p256dh,auth`,
    { headers: antetServer() },
  );
  if (!res.ok) throw new Error(`push_abonamente ${res.status} ${await res.text()}`);
  return await res.json();
}

async function stergeAbonament(id: number) {
  await fetch(`${SUPABASE_URL}/rest/v1/push_abonamente?id=eq.${id}`, { method: 'DELETE', headers: antetServer() });
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return raspuns(405, { eroare: 'Metodă nepermisă' });
  if (!SUPABASE_URL || !SERVER_KEY || !VAPID_PRIVATE) return raspuns(503, { eroare: 'Funcția nu este configurată.' });
  try {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC, VAPID_PRIVATE);
  } catch (e) {
    console.error('Cheia VAPID_PRIVATE_KEY nu e bună', (e as Error)?.message);
    return raspuns(503, { eroare: 'Cheia pentru notificări nu e bună.' });
  }

  try {
    const notificari = await iaNetrimise();
    if (!notificari.length) return raspuns(200, { trimise: 0 });

    const subs = await abonamente([...new Set(notificari.map((n) => n.email))]);
    const pePersoana = new Map<string, Abonament[]>();
    subs.forEach((s) => pePersoana.set(s.email, [...(pePersoana.get(s.email) ?? []), s]));

    const sarcini: Array<() => Promise<void>> = [];
    const deSters = new Set<number>();
    let trimise = 0;
    for (const n of notificari) {
      for (const s of pePersoana.get(n.email) ?? []) {
        sarcini.push(async () => {
          try {
            await webpush.sendNotification(
              { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
              JSON.stringify({ id: n.id, titlu: n.titlu, text: n.text, tab: n.tab }),
              { TTL: 24 * 3600, urgency: 'normal' },
            );
            trimise++;
          } catch (e) {
            const cod = (e as { statusCode?: number })?.statusCode;
            if (cod === 404 || cod === 410) deSters.add(s.id);
            else console.error('Notificarea nu a plecat', cod, (e as Error)?.message);
          }
        });
      }
    }
    for (let i = 0; i < sarcini.length; i += 20) {
      await Promise.all(sarcini.slice(i, i + 20).map((f) => f()));
    }
    for (const id of deSters) await stergeAbonament(id);
    return raspuns(200, { notificari: notificari.length, trimise, sterse: deSters.size });
  } catch (e) {
    console.error('Eroare la trimitere', e);
    return raspuns(500, { eroare: 'Eroare la trimitere' });
  }
});
