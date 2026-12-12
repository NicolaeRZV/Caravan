// Pagina de autentificare: intrare în cont, cont nou, parolă uitată.
// Comunicarea cu Supabase e în supabase-api.js.

function showLoading(message) {
  const overlay = document.getElementById("loading-overlay");
  if (!overlay) return;
  overlay.classList.add("active");
  const textEl = overlay.querySelector(".loading-text");
  if (textEl && message) textEl.textContent = message;
}

function hideLoading() {
  const overlay = document.getElementById("loading-overlay");
  if (overlay) overlay.classList.remove("active");
}

const PENDING_CONFIRM_KEY = "ausf_pending_confirm";

function readPendingConfirm() {
  try {
    const data = JSON.parse(localStorage.getItem(PENDING_CONFIRM_KEY) || "null");
    if (!data || !data.email) return null;
    return { email: String(data.email) };
  } catch {
    return null;
  }
}

function savePendingConfirm(email) {
  localStorage.setItem(PENDING_CONFIRM_KEY, JSON.stringify({ email }));
}

function clearPendingConfirm() {
  localStorage.removeItem(PENDING_CONFIRM_KEY);
}

function pendingConfirmText(email) {
  return `Contul pentru ${email} așteaptă confirmarea pe email. Apasă pe link, apoi intră în cont.`;
}

document.addEventListener("DOMContentLoaded", async () => {
  // Deja logat? Mergi direct în aplicație.
  if (await getValidSession()) {
    window.location.href = "index.html";
    return;
  }

  const $ = (id) => document.getElementById(id);
  const form = $("login-form");
  const errorEl = $("auth-error");
  const infoEl = $("auth-info");

  // Linkul de confirmare din email aduce înapoi pe această pagină.
  let confirmedFromLink = false;
  if (/type=signup|access_token=/.test(window.location.hash)) {
    clearPendingConfirm();
    confirmedFromLink = true;
    infoEl.textContent = "Emailul a fost confirmat. Acum poți intra în cont.";
    history.replaceState(null, "", window.location.pathname);
  }

  function showPending() {
    if (confirmedFromLink) return false;
    const pending = readPendingConfirm();
    if (!pending) return false;
    infoEl.textContent = pendingConfirmText(pending.email);
    if (!$("auth-email").value) $("auth-email").value = pending.email;
    return true;
  }

  let mode = "signin"; // "signin" | "signup" | "forgot"

  const texts = {
    signin: { title: "Intră în cont", button: "Intră în cont", helper: "Nu ai cont?", toggle: "Creează unul" },
    signup: { title: "Cont nou", button: "Creează contul", helper: "Ai deja cont?", toggle: "Intră în cont" },
    forgot: { title: "Parolă uitată", button: "Trimite linkul de resetare", helper: "Ți-ai amintit parola?", toggle: "Intră în cont" },
  };

  function updateModeUI() {
    const t = texts[mode];
    $("auth-title").textContent = t.title;
    $("auth-submit-btn").textContent = t.button;
    $("auth-helper-text").textContent = t.helper;
    $("toggle-auth-mode").textContent = t.toggle;
    $("auth-subtitle").textContent =
      mode === "forgot" ? "Îți trimitem pe email un link pentru o parolă nouă." : "Activitățile și orele tale AUSF";

    const isSignup = mode === "signup";
    $("auth-name-group").style.display = isSignup ? "block" : "none";
    $("auth-phone-group").style.display = isSignup ? "block" : "none";
    $("auth-password-group").style.display = mode === "forgot" ? "none" : "block";
    $("forgot-password-btn").style.display = mode === "signin" ? "inline" : "none";
    $("auth-password").autocomplete = isSignup ? "new-password" : "current-password";
    errorEl.textContent = "";
  }

  $("toggle-auth-mode").addEventListener("click", (e) => {
    e.preventDefault();
    mode = mode === "signin" ? "signup" : "signin";
    updateModeUI();
    if (!showPending()) infoEl.textContent = "";
  });

  $("forgot-password-btn").addEventListener("click", (e) => {
    e.preventDefault();
    mode = "forgot";
    updateModeUI();
    if (!showPending()) infoEl.textContent = "";
  });

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    infoEl.textContent = "";

    const email = $("auth-email").value.trim();
    const password = $("auth-password").value;
    const name = $("auth-name").value.trim();
    const phone = normalizePhone($("auth-phone").value);

    if (!email) {
      errorEl.textContent = "Scrie adresa de email.";
      showPending();
      return;
    }

    try {
      if (mode === "forgot") {
        showLoading("Trimitem emailul...");
        const r = await apiRequestPasswordReset(email);
        if (r.error) errorEl.textContent = r.error;
        else infoEl.textContent = "Dacă există un cont cu acest email, ai primit un link de resetare. Verifică și folderul Spam.";
        return;
      }

      if (!password) {
        errorEl.textContent = "Scrie parola.";
        return;
      }

      if (mode === "signup") {
        if (!name) return void (errorEl.textContent = "Scrie numele complet.");
        if (!phone) return void (errorEl.textContent = "Scrie numărul de telefon.");
        if (!isValidPhone(phone)) {
          return void (errorEl.textContent = "Numărul de telefon nu pare corect. Exemplu: 0712 345 678.");
        }
        if (password.length < 8) return void (errorEl.textContent = "Parola trebuie să aibă cel puțin 8 caractere.");

        const pending = readPendingConfirm();
        if (pending && pending.email.toLowerCase() === email.toLowerCase()) {
          errorEl.textContent = "Există deja un cont cu acest email. Încă așteaptă confirmarea: verifică emailul, inclusiv Spam.";
          showPending();
          return;
        }

        showLoading("Creăm contul...");
        const r = await apiSignUp(email, password, name, phone);
        if (r.pendingEmail) savePendingConfirm(r.pendingEmail);
        if (r.error) return void (errorEl.textContent = r.error);
        if (r.needsConfirmation) {
          savePendingConfirm(email);
          mode = "signin";
          updateModeUI();
          showPending();
          return;
        }
        clearPendingConfirm();
        await afterLogin(r.session);
        return;
      }

      showLoading("Intrăm în cont...");
      const r = await apiSignIn(email, password);
      if (r.needsConfirmation) savePendingConfirm(email);
      if (r.error) return void (errorEl.textContent = r.error);
      clearPendingConfirm();
      await afterLogin(r.session);
    } catch (err) {
      console.error("Eroare la autentificare", err);
      errorEl.textContent = "A apărut o problemă. Verifică internetul și încearcă din nou.";
    } finally {
      hideLoading();
      if (!infoEl.textContent) showPending();
    }
  });

  updateModeUI();
  showPending();
});

// Telefonul se salvează ca text, doar cifre: „0712 345 678” / „+40 712-345-678” → „0712345678”.
// Numerele din alte țări își păstrează „+” în față.
function normalizePhone(raw) {
  let p = String(raw || "").replace(/[\s.\-()\/]/g, "");
  if (p.startsWith("00")) p = "+" + p.slice(2);
  if (p.startsWith("+40")) p = "0" + p.slice(3);
  if (/^7\d{8}$/.test(p)) p = "0" + p; // zeroul din față lipsă
  return p;
}

function isValidPhone(p) {
  return /^0\d{9}$/.test(p) || /^\+\d{8,15}$/.test(p);
}

// După intrarea în cont: ne asigurăm că există rândul din Voluntari, cu nume și telefon.
async function afterLogin(session) {
  try {
    await ensureVolunteerProfile(session.user);
  } catch (e) {
    console.warn("Nu am putut salva profilul în Voluntari", e);
  }
  window.location.href = "index.html";
}

async function ensureVolunteerProfile(user) {
  const email = (user && user.email) || "";
  if (!email) return;
  const meta = (user && user.user_metadata) || {};
  const name = (meta.name || "").trim() || email;
  const phone = normalizePhone(meta.phone);

  const base = `${SUPABASE_URL}/rest/v1/Voluntari`;
  const checkRes = await supaFetch(`${base}?Email=eq.${encodeURIComponent(email)}&select=id,Telefon`);
  if (!checkRes.ok) throw new Error(`Voluntari: ${checkRes.status} ${await checkRes.text()}`);
  const rows = await checkRes.json();

  if (rows && rows[0]) {
    // Completează telefonul doar dacă lipsește.
    if (phone && !rows[0].Telefon) {
      await supaFetch(`${base}?id=eq.${rows[0].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ Telefon: phone }),
      });
    }
    return;
  }

  // Rând nou: 0 ore și rang „Voluntar" (regulile RLS nu permit altceva la creare).
  const insertRes = await supaFetch(base, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      NumeComplet: name,
      Email: email,
      Telefon: phone || null,
      OreVoluntariat: 0,
      OreNeaprobate: 0,
      Privilegii: "Voluntar",
    }),
  });
  if (!insertRes.ok) throw new Error(`Voluntari insert: ${insertRes.status} ${await insertRes.text()}`);
}
