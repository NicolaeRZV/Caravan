const SUPABASE_URL = "https://gtkxleuxhjcmxagfctgb.supabase.co";
const SUPABASE_KEY = "sb_publishable_EFavNA6eM6-uC4FaHTsZNA_3ZlqOVYc";
const AUTH_STORAGE_KEY = "ausf_auth";

function readSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    return s && s.access_token ? s : null;
  } catch {
    return null;
  }
}

function saveSession(data) {
  const session = {
    access_token: data.access_token,
    refresh_token: data.refresh_token,
    expires_at: data.expires_at || tokenExpiry(data.access_token),
    user: data.user,
  };
  localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  return session;
}

function clearSession() {
  localStorage.removeItem(AUTH_STORAGE_KEY);
}

function tokenExpiry(token) {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).exp || 0;
  } catch {
    return 0;
  }
}

let refreshInFlight = null;

function refreshSession() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const s = readSession();
    if (!s || !s.refresh_token) return null;
    const res = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
      body: JSON.stringify({ refresh_token: s.refresh_token }),
    });
    if (!res.ok) {
      clearSession();
      return null;
    }
    return saveSession(await res.json());
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

async function getValidSession() {
  const s = readSession();
  if (!s) return null;
  const now = Math.floor(Date.now() / 1000);
  const exp = s.expires_at || tokenExpiry(s.access_token);
  if (exp - 60 > now) return s;
  return refreshSession();
}

function goToLogin() {
  if (!/login\.html$/.test(window.location.pathname)) {
    window.location.href = "login.html";
  }
}

async function supaFetch(url, options = {}) {
  const session = await getValidSession();
  if (!session) {
    goToLogin();
    throw new Error("Nu ești autentificat.");
  }

  const send = (token) => {
    const headers = new Headers(options.headers || {});
    headers.set("apikey", SUPABASE_KEY);
    headers.set("Authorization", `Bearer ${token}`);
    return fetch(url, { ...options, headers });
  };

  let res = await send(session.access_token);
  if (res.status === 401) {
    const fresh = await refreshSession();
    if (!fresh) {
      goToLogin();
      return res;
    }
    res = await send(fresh.access_token);
  }
  return res;
}

async function authRequest(path, body, token) {
  const res = await fetch(`${SUPABASE_URL}/auth/v1/${path}`, {
    method: path === "user" ? "PUT" : "POST",
    headers: {
      "Content-Type": "application/json",
      apikey: SUPABASE_KEY,
      Authorization: `Bearer ${token || SUPABASE_KEY}`,
    },
    body: JSON.stringify(body),
  });
  let data = null;
  try {
    data = await res.json();
  } catch {
  }
  return { ok: res.ok, status: res.status, data };
}

function authErrorMessage(data, fallback) {
  const code = (data && (data.error_code || data.code || data.error)) || "";
  const msg = ((data && (data.msg || data.message || data.error_description)) || "").toLowerCase();
  if (code === "email_not_confirmed" || msg.includes("not confirmed")) {
    return "Contul nu este confirmat încă. Verifică emailul și apasă pe linkul de confirmare.";
  }
  if (code === "invalid_credentials" || msg.includes("invalid login")) {
    return "Email sau parolă greșită.";
  }
  if (code === "user_already_exists" || msg.includes("already registered")) {
    return "Există deja un cont cu acest email.";
  }
  if (code === "weak_password" || msg.includes("password should")) {
    return "Parola este prea slabă. Folosește cel puțin 8 caractere.";
  }
  if (code === "over_email_send_rate_limit" || msg.includes("rate limit")) {
    return "Prea multe încercări. Așteaptă câteva minute și încearcă din nou.";
  }
  return fallback;
}

async function apiSignIn(email, password) {
  const r = await authRequest("token?grant_type=password", { email, password });
  if (!r.ok) {
    const code = (r.data && (r.data.error_code || r.data.code || r.data.error)) || "";
    const msg = ((r.data && (r.data.msg || r.data.message || r.data.error_description)) || "").toLowerCase();
    return {
      error: authErrorMessage(r.data, "Email sau parolă greșită."),
      needsConfirmation: code === "email_not_confirmed" || msg.includes("not confirmed"),
    };
  }
  return { session: saveSession(r.data) };
}

async function apiSignUp(email, password, name, phone) {
  const redirect = encodeURIComponent(authRedirectUrl("login.html"));
  const r = await authRequest(`signup?redirect_to=${redirect}`, { email, password, data: { name, phone } });
  if (!r.ok) return { error: authErrorMessage(r.data, "Nu am putut crea contul.") };
  if (r.data && r.data.access_token) return { session: saveSession(r.data) };

  const user = (r.data && r.data.user) || r.data || {};
  const identities = user.identities;
  if (user.email_confirmed_at || (Array.isArray(identities) && identities.length === 0)) {
    return { error: "Există deja un cont cu acest email. Intră în cont sau folosește „Ai uitat parola?”." };
  }
  const created = Date.parse(user.created_at || "");
  if (Number.isFinite(created) && Date.now() - created > 60 * 1000) {
    return {
      error: "Există deja un cont cu acest email. Încă așteaptă confirmarea: verifică emailul, inclusiv Spam.",
      pendingEmail: email,
    };
  }
  return { needsConfirmation: true };
}

async function apiRequestPasswordReset(email) {
  const redirect = encodeURIComponent(authRedirectUrl("reset.html"));
  const r = await authRequest(`recover?redirect_to=${redirect}`, { email });
  if (!r.ok) return { error: authErrorMessage(r.data, "Nu am putut trimite emailul.") };
  return {};
}

async function apiUpdatePassword(accessToken, password, data) {
  const body = data ? { password, data } : { password };
  const r = await authRequest("user", body, accessToken);
  if (!r.ok) return { error: authErrorMessage(r.data, "Nu am putut schimba parola.") };
  return { user: r.data && r.data.id ? r.data : null };
}

async function apiSignOut() {
  const s = readSession();
  clearSession();
  if (s && s.access_token) {
    try {
      await fetch(`${SUPABASE_URL}/auth/v1/logout`, {
        method: "POST",
        headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.access_token}` },
      });
    } catch {
    }
  }
}

function pageUrl(file) {
  return new URL(file, window.location.href).href.split("#")[0].split("?")[0];
}

// Supabase respinge redirect_to de tip file:// și cade pe Site URL. Pe acest calculator
// paginile există doar pe serverul local din portul 8765.
function authRedirectUrl(file) {
  const loc = window.location;
  const onLocalServer =
    loc.protocol === "http:" &&
    (loc.hostname === "127.0.0.1" || loc.hostname === "localhost") &&
    loc.port === "8765";
  if (onLocalServer) return pageUrl(file);
  const name = file === "reset.html" ? "reset.html" : "login.html";
  return "http://127.0.0.1:8765/" + name;
}

function showLoading(message) {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.classList.add('active');
    const textEl = overlay.querySelector('.loading-text');
    if (textEl && message) {
        textEl.textContent = message;
    }
}

function hideLoading() {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    overlay.classList.remove('active');
}
