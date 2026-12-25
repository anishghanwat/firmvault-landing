// Cookie choice. Google Tag Manager, and so every analytics tag, loads only after a visitor accepts.
(() => {
  const CONTAINER = 'GTM-5T6DWFCZ';
  const KEY = 'fv-consent';
  const VERSION = 1; // Raise this when the cookie policy changes, to ask everyone again.
  const YEAR = 365 * 24 * 60 * 60 * 1000;
  const ANALYTICS_COOKIE = /^(_ga|_gid|_gat|_gcl|_clck|_clsk|_dc_gtm)/;

  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY));
      if (saved?.version === VERSION && typeof saved.analytics === 'boolean' && Date.now() - saved.time < YEAR) return saved;
    } catch { /* No usable choice, so ask. */ }
    return null;
  }
  let choice = read();
  let loaded = false;

  function loadTags() {
    if (loaded) return;
    loaded = true;
    // Start clean: nothing done before the visitor agreed is sent.
    window.dataLayer = [];
    function gtag() { window.dataLayer.push(arguments); }
    gtag('consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' });
    window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtm.js?id=${CONTAINER}`;
    document.head.append(script);
  }

  function clearAnalyticsCookies() {
    const parts = location.hostname.split('.');
    const domains = ['', ...parts.slice(0, -1).map((_, i) => `; domain=.${parts.slice(i).join('.')}`)];
    document.cookie.split(';').map(cookie => cookie.split('=')[0].trim()).filter(name => ANALYTICS_COOKIE.test(name))
      .forEach(name => domains.forEach(domain => { document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/${domain}`; }));
  }

  function save(analytics) {
    choice = { version: VERSION, analytics, time: Date.now() };
    try { localStorage.setItem(KEY, JSON.stringify(choice)); } catch { /* The choice lasts for this page only. */ }
    dialog.close();
    showBanner(false);
    if (analytics) loadTags();
    else {
      clearAnalyticsCookies();
      // Tags that already ran can only be removed by loading the page again.
      if (loaded) location.reload();
    }
  }

  const banner = document.createElement('section');
  banner.className = 'consent-banner';
  banner.setAttribute('aria-labelledby', 'consent-title');
  banner.hidden = true;
  banner.innerHTML = `<div><h2 id="consent-title">Your privacy matters.</h2>
    <p>We use essential storage to run this site. With your permission, we also use analytics cookies to see how it is used. <a href="/cookies/">Cookie policy</a></p></div>
    <div class="consent-actions"><button type="button" data-consent="all">Accept all</button><button type="button" data-consent="none">Reject non-essential</button><button type="button" class="consent-manage" data-consent="manage">Manage preferences</button></div>`;

  const dialog = document.createElement('dialog');
  dialog.className = 'consent-dialog';
  dialog.setAttribute('aria-labelledby', 'consent-dialog-title');
  dialog.innerHTML = `<h2 id="consent-dialog-title">Cookie preferences</h2>
    <div class="consent-row"><div><h3>Essential</h3><p>Remembers this choice and keeps the site secure.</p></div><span>Always on</span></div>
    <div class="consent-row"><div><h3 id="consent-analytics-title">Analytics</h3><p id="consent-analytics-text">Shows us which pages and buttons are used. It never includes what you type in a form or chat, or your documents.</p></div><input type="checkbox" role="switch" id="consent-analytics" aria-labelledby="consent-analytics-title" aria-describedby="consent-analytics-text"></div>
    <p><a href="/cookies/">Read the cookie policy</a></p>
    <div class="consent-actions"><button type="button" data-consent="save">Save my choice</button><button type="button" class="consent-manage" data-consent="close">Close without saving</button></div>`;

  function showBanner(show) {
    banner.hidden = !show;
    document.documentElement.classList.toggle('consent-open', show);
  }
  function openPreferences() {
    dialog.querySelector('#consent-analytics').checked = choice?.analytics === true;
    dialog.showModal();
  }

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-consent]');
    if (!button) return;
    const action = button.dataset.consent;
    if (action === 'all') save(true);
    else if (action === 'none') save(false);
    else if (action === 'manage') openPreferences();
    else if (action === 'save') save(dialog.querySelector('#consent-analytics').checked);
    else if (action === 'close') dialog.close();
  });

  // First in the page, so keyboard and screen reader users reach it early.
  document.querySelector('.skip-link').after(banner);
  document.body.append(dialog);
  if (choice?.analytics) loadTags();
  else if (!choice) showBanner(true);
})();
