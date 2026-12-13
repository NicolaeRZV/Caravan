document.addEventListener("DOMContentLoaded", async () => {
  if (await getValidSession()) {
    window.location.href = "index.html";
    return;
  }

  const $ = (id) => document.getElementById(id);
  const errorEl = $("auth-error");
  const infoEl = $("auth-info");

  if (/access_token=|type=/.test(window.location.hash)) {
    history.replaceState(null, "", window.location.pathname);
  }

  $("forgot-password-btn").addEventListener("click", (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    infoEl.textContent = "Cere-i unei fondatoare să-ți reseteze parola. Apoi intri cu parola primită și îți alegi una nouă.";
  });

  $("login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    errorEl.textContent = "";
    infoEl.textContent = "";

    const email = $("auth-email").value.trim();
    const password = $("auth-password").value;
    if (!email) return void (errorEl.textContent = "Scrie adresa de email.");
    if (!password) return void (errorEl.textContent = "Scrie parola.");

    try {
      showLoading("Intrăm în cont...");
      const r = await apiSignIn(email, password);
      if (r.error) return void (errorEl.textContent = r.error);
      await afterLogin(r.session);
    } catch (err) {
      console.error("Eroare la autentificare", err);
      errorEl.textContent = "A apărut o problemă. Verifică internetul și încearcă din nou.";
    } finally {
      hideLoading();
    }
  });
});

function normalizePhone(raw) {
  let p = String(raw || "").replace(/[\s.\-()\/]/g, "");
  if (p.startsWith("00")) p = "+" + p.slice(2);
  if (p.startsWith("+40")) p = "0" + p.slice(3);
  if (/^7\d{8}$/.test(p)) p = "0" + p;
  return p;
}

function isValidPhone(p) {
  return /^0\d{9}$/.test(p) || /^\+\d{8,15}$/.test(p);
}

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
    if (phone && !rows[0].Telefon) {
      await supaFetch(`${base}?id=eq.${rows[0].id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ Telefon: phone }),
      });
    }
    return;
  }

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
