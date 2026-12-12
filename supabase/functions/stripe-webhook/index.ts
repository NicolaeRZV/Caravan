const STRIPE_KEY = Deno.env.get('STRIPE_SECRET_KEY') ?? '';
const WEBHOOK_SECRET = Deno.env.get('STRIPE_WEBHOOK_SECRET') ?? '';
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
const TOLERANTA_SECUNDE = 300;

function antetServer(): Record<string, string> {
  const h: Record<string, string> = { apikey: SERVER_KEY, 'Content-Type': 'application/json' };
  if (SERVER_KEY.startsWith('eyJ')) h.Authorization = `Bearer ${SERVER_KEY}`;
  return h;
}

function hex(buf: ArrayBuffer) {
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function egale(a: string, b: string) {
  if (a.length !== b.length) return false;
  let dif = 0;
  for (let i = 0; i < a.length; i++) dif |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return dif === 0;
}

async function semnaturaValida(corp: string, antet: string | null) {
  if (!antet || !WEBHOOK_SECRET) return false;
  const parti = antet.split(',').map((x) => x.trim().split('='));
  const t = parti.find(([k]) => k === 't')?.[1];
  const semnaturi = parti.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!t || !semnaturi.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(t)) > TOLERANTA_SECUNDE) return false;

  const cheie = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(WEBHOOK_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'],
  );
  const asteptat = hex(await crypto.subtle.sign('HMAC', cheie, new TextEncoder().encode(`${t}.${corp}`)));
  return semnaturi.some((s) => egale(s, asteptat));
}

async function linkChitanta(paymentIntent: string | null) {
  if (!paymentIntent || !STRIPE_KEY) return null;
  try {
    const res = await fetch(
      `https://api.stripe.com/v1/payment_intents/${encodeURIComponent(paymentIntent)}?expand[]=latest_charge`,
      { headers: { Authorization: `Bearer ${STRIPE_KEY}` } },
    );
    if (!res.ok) return null;
    const pi = await res.json();
    const url = pi?.latest_charge?.receipt_url;
    return typeof url === 'string' && url.startsWith('https://pay.stripe.com/') ? url : null;
  } catch {
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('Metodă nepermisă', { status: 405 });

  const corp = await req.text();
  if (!(await semnaturaValida(corp, req.headers.get('stripe-signature')))) {
    return new Response('Semnătură invalidă', { status: 400 });
  }

  const eveniment = JSON.parse(corp);
  const tip = eveniment?.type;
  if (tip !== 'checkout.session.completed' && tip !== 'checkout.session.async_payment_succeeded') {
    return new Response('ignorat', { status: 200 });
  }

  const s = eveniment.data?.object ?? {};
  if (s.metadata?.aplicatie !== 'ausf-cotizatie' || s.payment_status !== 'paid') {
    return new Response('ignorat', { status: 200 });
  }
  if (String(s.currency).toLowerCase() !== 'ron' || !(s.amount_total > 0)) {
    console.error('Plată cu monedă sau sumă neașteptată', s.id, s.currency, s.amount_total);
    return new Response('ignorat', { status: 200 });
  }

  const chitanta = await linkChitanta(typeof s.payment_intent === 'string' ? s.payment_intent : s.payment_intent?.id ?? null);

  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/ausf_inregistreaza_plata_card`, {
    method: 'POST',
    headers: antetServer(),
    body: JSON.stringify({
      p_email: s.metadata.email,
      p_user_id: s.metadata.user_id || null,
      p_suma: s.amount_total / 100,
      p_luni: Number(s.metadata.luni) || 3,
      p_session: s.id,
      p_chitanta: chitanta,
    }),
  });
  if (!res.ok) {
    console.error('Plata nu a putut fi salvată', s.id, res.status, await res.text());
    return new Response('Eroare la salvare', { status: 500 });
  }
  return new Response('ok', { status: 200 });
});
