// Homepage only: click tracking for every demo link, and the phone call-to-action bar.
(() => {
  document.addEventListener('click', event => {
    const link = event.target.closest('[data-cta]');
    if (link) (window.dataLayer = window.dataLayer || []).push({ event: 'cta_click', cta_location: link.dataset.cta });
  });

  // Jumping to the form puts the cursor in it, except on touch screens where that opens the keyboard.
  document.addEventListener('click', event => {
    if (event.target.closest('a[href="#book"]') && matchMedia('(hover: hover)').matches) {
      setTimeout(() => document.querySelector('#demo-name')?.focus({ preventScroll: true }), 600);
    }
  });

  // Long tables that fold away on phones and stay open on wider screens.
  const wide = matchMedia('(min-width: 601px)');
  const fold = () => document.querySelectorAll('[data-open-wide]').forEach(details => { details.open = wide.matches; });
  fold();
  wide.addEventListener('change', fold);

  const bar = document.querySelector('#cv-sticky');
  if (!bar || !('IntersectionObserver' in window)) return;
  // Hide the bar wherever another demo button, or the chat it would cover, is on screen.
  const visible = new Set();
  const targets = document.querySelectorAll('.hero-actions, .workflow-chat, .film-play, .pv-book-button, .cv-close, .site-footer');
  const observer = new IntersectionObserver(entries => {
    entries.forEach(entry => visible[entry.isIntersecting ? 'add' : 'delete'](entry.target));
    bar.hidden = visible.size > 0;
  });
  targets.forEach(target => observer.observe(target));
})();
