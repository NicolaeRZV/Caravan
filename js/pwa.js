// Înregistrează service worker-ul (sw.js) ca aplicația să poată fi instalată pe telefon.
// Pe Android/Chrome apare și un buton „Instalează aplicația” în meniul utilizatorului.
(function () {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('sw.js').catch((e) => console.warn('PWA:', e));
    });
  }

  let cerereInstalare = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    cerereInstalare = e;
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.hidden = false;
  });

  document.addEventListener('click', async (e) => {
    const btn = e.target.closest('#pwa-install-btn');
    if (!btn || !cerereInstalare) return;
    cerereInstalare.prompt();
    try { await cerereInstalare.userChoice; } catch (_) {}
    cerereInstalare = null;
    btn.hidden = true;
  });

  window.addEventListener('appinstalled', () => {
    const btn = document.getElementById('pwa-install-btn');
    if (btn) btn.hidden = true;
  });
})();
