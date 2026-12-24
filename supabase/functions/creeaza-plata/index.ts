const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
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
const TARIF_LUNAR = 100;
const ORIGINI = (Deno.env.get('APP_ORIGINS') ?? '')
  .split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

function raspuns(status: number, body: unknown) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' },
  });
}

function antetServer(): Record<string, string> {
  const h: Record<string, string> = { apikey: SERVER_KEY, 'Content-Type': 'application/json' };
  if (SERVER_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SERVER_KEY}`;
  return h;
}

function adaugaLuni(data: string, n: number) {
  const [y, m] = data.split('-').map(Number);
  const total = y * 12 + (m - 1) + n;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}-01`;
}

function numeLuna(data: string, cuAn: boolean) {
  const d = new Date(`${data}T12:00:00Z`);
  return d.toLocaleDateString('ro-RO', cuAn ? { month: 'long', year: 'numeric', timeZone: 'UTC' } : { month: 'long', timeZone: 'UTC' });
}

function eticheta(start: string, luni: number) {
  if (luni === 1) return numeLuna(start, true);
  const ultima = adaugaLuni(start, luni - 1);
  const acelasiAn = start.slice(0, 4) === ultima.slice(0, 4);
  return `${numeLuna(start, !acelasiAn)} – ${numeLuna(ultima, true)}`;
}

function lunaCurenta() {
  const azi = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Bucharest', year: 'numeric', month: '2-digit' }).format(new Date());
  return `${azi.slice(0, 7)}-01`;
}

function adresaInapoi(ceruta: unknown, origineCerere: string | null) {
  let url: URL;
  try {
    url = new URL(String(ceruta || ''));
  } catch {
    return null;
  }
  const origine = url.origin;
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origine);
  if (url.protocol !== 'https:' && !local) return null;
  if (ORIGINI.length ? !ORIGINI.includes(origine) : origine !== origineCerere) return null;
  const cale = url.pathname.replace(/[^/]*$/, '');
  return { pagina: `${origine}${url.pathname}`, folder: `${origine}${cale}` };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return raspuns(405, { eroare: 'Metodă nepermisă' });

  if (!STRIPE_KEY || !SUPABASE_URL || !SERVER_KEY) {
    return raspuns(503, { cod: 'neconfigurat', eroare: 'Plata cu cardul nu este încă pornită.' });
  }

  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const cheiePublica = req.headers.get('apikey') ?? '';
  if (!token || !cheiePublica) return raspuns(401, { eroare: 'Nu ești autentificat.' });

  const resUser = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: cheiePublica, Authorization: `Bearer ${token}` },
  });
  if (!resUser.ok) return raspuns(401, { eroare: 'Nu ești autentificat.' });
  const user = await resUser.json();
  const email = String(user?.email ?? '').trim().toLowerCase();
  if (!email || !user?.id) return raspuns(401, { eroare: 'Nu ești autentificat.' });

  let corp: Record<string, unknown> = {};
  try {
    corp = await req.json();
  } catch {
    corp = {};
  }
  const inapoi = adresaInapoi(corp.inapoi, req.headers.get('origin'));
  if (!inapoi) return raspuns(400, { eroare: 'Adresa aplicației nu este permisă.' });
  const pentruParinte = corp.pentru === 'parinte';

  const resVol = await fetch(
    `${SUPABASE_URL}/rest/v1/Voluntari?select=Email,Privilegii&Email=ilike.*${encodeURIComponent(email)}*`,
    { headers: antetServer() },
  );
  if (!resVol.ok) return raspuns(500, { eroare: 'Nu am putut verifica contul.' });
  const voluntar = (await resVol.json()).find(
    (v: { Email?: string }) => String(v.Email ?? '').trim().toLowerCase() === email,
  );
  if (!voluntar) return raspuns(403, { eroare: 'Contul tău nu este încă în lista de membri.' });
  if (['owner', 'facilitator'].includes(String(voluntar.Privilegii ?? '').trim().toLowerCase())) {
    return raspuns(400, { eroare: 'Fondatorii și facilitatorii nu plătesc cotizație.' });
  }

  const resPer = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_cotizatie_urmatoarea`, {
    method: 'POST',
    headers: antetServer(),
    body: JSON.stringify({ p_email: email }),
  });
  if (!resPer.ok) return raspuns(500, { eroare: 'Nu am putut calcula perioada.' });
  const start = String(await resPer.json()).slice(0, 10);
  if (start > adaugaLuni(lunaCurenta(), 6)) {
    return raspuns(400, { cod: 'platit', eroare: 'Ai cotizația plătită pentru următoarele luni.' });
  }
  const suma = corp.suma === undefined ? 300 : corp.suma;
  if (typeof suma !== 'number' || suma < TARIF_LUNAR || suma > 12 * TARIF_LUNAR || suma % TARIF_LUNAR !== 0) {
    return raspuns(400, { eroare: 'Alege între 100 și 1200 lei, în multipli de 100 lei.' });
  }
  const luni = suma / TARIF_LUNAR;
  const perioada = eticheta(start, luni);

  const p = new URLSearchParams();
  p.set('mode', 'payment');
  p.set('locale', 'ro');
  p.set('customer_email', email);
  p.set('client_reference_id', user.id);
  p.set('line_items[0][quantity]', '1');
  p.set('line_items[0][price_data][currency]', 'ron');
  p.set('line_items[0][price_data][unit_amount]', String(suma * 100));
  p.set('line_items[0][price_data][product_data][name]', `Cotizație AUSF – ${luni === 1 ? '1 lună' : luni + ' luni'}`);
  p.set('line_items[0][price_data][product_data][description]', `Perioada: ${perioada}`);
  p.set('payment_intent_data[description]', `Cotizație AUSF ${perioada} – ${email}`);
  p.set('payment_intent_data[metadata][email]', email);
  p.set('metadata[aplicatie]', 'ausf-cotizatie');
  p.set('metadata[email]', email);
  p.set('metadata[user_id]', user.id);
  p.set('metadata[luni]', String(luni));
  p.set('success_url', pentruParinte
    ? `${inapoi.folder}plata-ok.html`
    : `${inapoi.pagina}?plata=ok&sesiune={CHECKOUT_SESSION_ID}`);
  p.set('cancel_url', pentruParinte
    ? `${inapoi.folder}plata-ok.html?anulat=1`
    : `${inapoi.pagina}?plata=anulata`);

  const resStripe = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${STRIPE_KEY}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: p,
  });
  const sesiune = await resStripe.json();
  if (!resStripe.ok || !sesiune?.url) {
    console.error('Stripe a refuzat crearea plății', resStripe.status, sesiune?.error?.message);
    return raspuns(502, { eroare: 'Plata nu a putut fi pornită. Încearcă din nou.' });
  }

  return raspuns(200, { url: sesiune.url, perioada, suma, test: STRIPE_KEY.startsWith('sk_test_') });
});
