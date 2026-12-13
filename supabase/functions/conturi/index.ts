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
const MAX_CONTURI = 200;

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

function curataEmail(e: unknown) {
  return String(e ?? '').trim().toLowerCase();
}

function emailValid(e: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 200;
}

function curataTelefon(raw: unknown) {
  let p = String(raw ?? '').replace(/[\s.\-()/]/g, '');
  if (p.startsWith('00')) p = '+' + p.slice(2);
  if (p.startsWith('+40')) p = '0' + p.slice(3);
  if (/^7\d{8}$/.test(p)) p = '0' + p;
  return p.slice(0, 20);
}

async function voluntariDupaEmail(email: string) {
  const res = await fetch(
    `${SUPABASE_URL}/rest/v1/Voluntari?select=id,Email,Privilegii&Email=ilike.*${encodeURIComponent(email)}*`,
    { headers: antetServer() },
  );
  if (!res.ok) throw new Error(`Voluntari ${res.status}`);
  const randuri = await res.json();
  return randuri.filter((v: { Email?: string }) => curataEmail(v.Email) === email);
}

async function eFondator(req: Request) {
  const token = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '');
  const cheiePublica = req.headers.get('apikey') ?? '';
  if (!token || !cheiePublica) return null;
  const res = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: cheiePublica, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return null;
  const user = await res.json();
  const email = curataEmail(user?.email);
  if (!email) return null;
  const randuri = await voluntariDupaEmail(email);
  const owner = randuri.some((v: { Privilegii?: string }) => String(v.Privilegii ?? '').trim().toLowerCase() === 'owner');
  return owner ? email : null;
}

async function gasesteUtilizator(email: string) {
  for (let pagina = 1; pagina <= 20; pagina++) {
    const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users?page=${pagina}&per_page=200`, { headers: antetServer() });
    if (!res.ok) throw new Error(`Lista conturilor ${res.status}`);
    const date = await res.json();
    const lista = Array.isArray(date) ? date : (date.users ?? []);
    const gasit = lista.find((u: { email?: string }) => curataEmail(u.email) === email);
    if (gasit) return gasit;
    if (lista.length < 200) return null;
  }
  return null;
}

async function creeazaUnCont(c: { nume: string; email: string; telefon: string }, parola: string) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users`, {
    method: 'POST',
    headers: antetServer(),
    body: JSON.stringify({
      email: c.email,
      password: parola,
      email_confirm: true,
      user_metadata: { name: c.nume, phone: c.telefon, schimba_parola: true },
    }),
  });
  if (!res.ok) {
    const text = await res.text();
    if (res.status === 422 || /already|exists|registered/i.test(text)) return { stare: 'exista' };
    console.error('Contul nu a putut fi creat', c.email, res.status, text);
    return { stare: 'eroare', motiv: 'Supabase a refuzat contul' };
  }

  const existente = await voluntariDupaEmail(c.email);
  if (!existente.length) {
    const ins = await fetch(`${SUPABASE_URL}/rest/v1/Voluntari`, {
      method: 'POST',
      headers: { ...antetServer(), Prefer: 'return=minimal' },
      body: JSON.stringify({
        NumeComplet: c.nume,
        Email: c.email,
        Telefon: c.telefon || null,
        OreVoluntariat: 0,
        OreNeaprobate: 0,
        Privilegii: 'Voluntar',
      }),
    });
    if (!ins.ok) {
      console.error('Rândul din Voluntari nu a putut fi creat', c.email, ins.status, await ins.text());
      return { stare: 'fara-profil' };
    }
  }
  return { stare: 'creat' };
}

async function creeaza(corp: Record<string, unknown>) {
  const parola = String(corp.parola ?? '');
  if (parola.length < 8) return raspuns(400, { eroare: 'Parola trebuie să aibă cel puțin 8 caractere.' });
  const lista = Array.isArray(corp.conturi) ? corp.conturi : [];
  if (!lista.length) return raspuns(400, { eroare: 'Lista e goală.' });
  if (lista.length > MAX_CONTURI) return raspuns(400, { eroare: `Cel mult ${MAX_CONTURI} de conturi odată.` });

  const vazute = new Set<string>();
  const rezultate = [];
  for (const brut of lista) {
    const email = curataEmail((brut as Record<string, unknown>)?.email);
    const nume = String((brut as Record<string, unknown>)?.nume ?? '').trim().slice(0, 120);
    const telefon = curataTelefon((brut as Record<string, unknown>)?.telefon);
    if (!emailValid(email)) { rezultate.push({ email, nume, stare: 'eroare', motiv: 'Email greșit' }); continue; }
    if (!nume) { rezultate.push({ email, nume, stare: 'eroare', motiv: 'Lipsește numele' }); continue; }
    if (vazute.has(email)) { rezultate.push({ email, nume, stare: 'eroare', motiv: 'Apare de două ori în listă' }); continue; }
    vazute.add(email);
    try {
      const r = await creeazaUnCont({ nume, email, telefon }, parola);
      rezultate.push({ email, nume, ...r });
    } catch (e) {
      console.error('Eroare la cont', email, e);
      rezultate.push({ email, nume, stare: 'eroare', motiv: 'Eroare neașteptată' });
    }
  }
  return raspuns(200, { rezultate });
}

async function reseteaza(corp: Record<string, unknown>) {
  const parola = String(corp.parola ?? '');
  const email = curataEmail(corp.email);
  if (parola.length < 8) return raspuns(400, { eroare: 'Parola trebuie să aibă cel puțin 8 caractere.' });
  if (!emailValid(email)) return raspuns(400, { eroare: 'Email greșit.' });

  const randuri = await voluntariDupaEmail(email);
  if (randuri.some((v: { Privilegii?: string }) => String(v.Privilegii ?? '').trim().toLowerCase() === 'owner')) {
    return raspuns(400, { eroare: 'Parola unei fondatoare nu se poate reseta de aici.' });
  }
  const user = await gasesteUtilizator(email);
  if (!user) return raspuns(404, { eroare: 'Nu există cont cu acest email.' });

  const res = await fetch(`${SUPABASE_URL}/auth/v1/admin/users/${encodeURIComponent(user.id)}`, {
    method: 'PUT',
    headers: antetServer(),
    body: JSON.stringify({ password: parola, user_metadata: { ...(user.user_metadata ?? {}), schimba_parola: true } }),
  });
  if (!res.ok) {
    console.error('Resetarea a eșuat', email, res.status, await res.text());
    return raspuns(502, { eroare: 'Parola nu a putut fi resetată.' });
  }
  return raspuns(200, { ok: true });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return raspuns(405, { eroare: 'Metodă nepermisă' });
  if (!SUPABASE_URL || !SERVER_KEY) return raspuns(503, { eroare: 'Funcția nu este configurată.' });

  let fondator: string | null = null;
  try {
    fondator = await eFondator(req);
  } catch (e) {
    console.error('Verificarea fondatorului a eșuat', e);
    return raspuns(500, { eroare: 'Nu am putut verifica contul.' });
  }
  if (!fondator) return raspuns(403, { eroare: 'Doar fondatoarele pot face asta.' });

  let corp: Record<string, unknown> = {};
  try {
    corp = await req.json();
  } catch {
    corp = {};
  }
  try {
    if (corp.actiune === 'creeaza') return await creeaza(corp);
    if (corp.actiune === 'reseteaza') return await reseteaza(corp);
  } catch (e) {
    console.error('Eroare', e);
    return raspuns(500, { eroare: 'A apărut o eroare. Încearcă din nou.' });
  }
  return raspuns(400, { eroare: 'Acțiune necunoscută.' });
});
