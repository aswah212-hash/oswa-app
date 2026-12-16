/* ==========================================================================
   js/app.js — Application Bootstrap, Navigation, Theme & Service Worker
   ========================================================================== */

window.OswaApp = (() => {
  let currentSection = 'projects';

  const SUN_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>`;
  const MOON_ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>`;

  function applyTheme(theme) {
    const resolved = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', resolved);
    const meta = document.getElementById('theme-color-meta');
    if (meta) meta.setAttribute('content', resolved === 'dark' ? '#0c1322' : '#f5f2eb');
    const btn = document.getElementById('btn-theme-toggle');
    if (btn) {
      btn.innerHTML = resolved === 'dark' ? SUN_ICON : MOON_ICON;
      btn.title = resolved === 'dark' ? 'التبديل للوضع النهاري' : 'التبديل للوضع الليلي';
    }
  }

  function toggleTheme() {
    const current = window.OswaStore.getState().settings.theme;
    const next = current === 'dark' ? 'light' : 'dark';
    window.OswaStore.updateSettings({ theme: next });
    applyTheme(next);
  }

  function setActiveNav(section) {
    document.querySelectorAll('.nav-item').forEach(item => {
      item.classList.toggle('active', item.dataset.nav === section);
    });
  }

  function showBottomNav(visible) {
    const nav = document.getElementById('bottom-nav');
    if (nav) nav.hidden = !visible;
  }

  function navigate(section) {
    window.OswaWorkspace.cleanup();
    currentSection = section;
    showBottomNav(true);
    setActiveNav(section);

    const main = document.getElementById('app-main');
    if (!main) return;
    main.classList.remove('workspace-open');
    window.scrollTo({ top: 0, behavior: 'instant' });

    if (section === 'projects') window.OswaSections.renderProjects(main);
    else if (section === 'ideas') window.OswaSections.renderIdeas(main);
    else if (section === 'series') window.OswaSections.renderSeries(main);
    else if (section === 'schedule') window.OswaSections.renderSchedule(main);
    else window.OswaSections.renderProjects(main);
  }

  function openWorkspace(projectId, tab = 'script') {
    showBottomNav(false);
    setActiveNav('projects');
    window.scrollTo({ top: 0, behavior: 'instant' });
    window.OswaWorkspace.open(projectId, tab);
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    let refreshing = false;
    const hadController = Boolean(navigator.serviceWorker.controller);

    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!hadController || refreshing) return;
      refreshing = true;
      window.location.reload();
    });

    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          if (navigator.onLine) reg.update().catch(() => {});
          document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && navigator.onLine) {
              reg.update().catch(() => {});
            }
          });
        })
        .catch(() => {});
    });
  }

  async function forceAppUpdate() {
    if (!navigator.onLine) {
      window.OswaUtils.toast('لا يوجد اتصال بالإنترنت حالياً للتحقق من التحديثات', 'error');
      return;
    }
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map(k => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map(r => r.unregister()));
      }
    } catch (_) {}
    window.location.reload();
  }

  function init() {
    const settings = window.OswaStore.getState().settings;
    applyTheme(settings.theme);

    document.getElementById('btn-theme-toggle').addEventListener('click', toggleTheme);
    document.getElementById('btn-open-settings').addEventListener('click', () => {
      window.OswaSections.openSettingsModal();
    });

    document.querySelectorAll('.nav-item').forEach(btn => {
      btn.addEventListener('click', () => navigate(btn.dataset.nav));
    });

    // Warm up IndexedDB
    window.OswaDB.openDB().catch(() => {});

    // Render initial screen
    navigate('projects');

    // Enforce PIN Lock if enabled
    window.OswaSections.showPinLockScreen();

    // Register Offline Service Worker
    registerServiceWorker();
  }

  document.addEventListener('DOMContentLoaded', init);

  return {
    APP_VERSION: '1.2.1',
    navigate,
    openWorkspace,
    applyTheme,
    toggleTheme,
    forceAppUpdate,
    getCurrentSection: () => currentSection
  };
})();
