(() => {
  const $ = (selector, scope = document) => scope.querySelector(selector);
  const $$ = (selector, scope = document) => [...scope.querySelectorAll(selector)];
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const menu = $('.menu-toggle');
  const nav = $('#mobile-nav');
  function closeMenu() {
    if (!menu || !nav) return;
    nav.hidden = true;
    menu.setAttribute('aria-expanded', 'false');
    menu.setAttribute('aria-label', 'Open navigation');
  }
  menu?.addEventListener('click', () => {
    const open = menu.getAttribute('aria-expanded') !== 'true';
    nav.hidden = !open;
    menu.setAttribute('aria-expanded', String(open));
    menu.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  });
  $$('a', nav || document.createElement('div')).forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') { closeMenu(); menu.focus(); }
  });
  document.addEventListener('click', event => { if (!event.target.closest('.site-header')) closeMenu(); });
  matchMedia('(min-width: 981px)').addEventListener('change', event => { if (event.matches) closeMenu(); });

  const scatter = $('.scatter-scene');
  let ticking = false;
  function onScroll() {
    if (scatter && !reducedMotion.matches) {
      const rect = scatter.getBoundingClientRect();
      if (rect.top < innerHeight && rect.bottom > 0) {
        const distance = (innerHeight / 2 - rect.top - rect.height / 2) / innerHeight;
        scatter.style.setProperty('--scatter-offset', `${Math.max(-18, Math.min(18, distance * 45))}px`);
      }
    }
    ticking = false;
  }
  window.addEventListener('scroll', () => { if (!ticking) { requestAnimationFrame(onScroll); ticking = true; } }, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  onScroll();

  if ('IntersectionObserver' in window && !reducedMotion.matches) {
    const observer = new IntersectionObserver(entries => entries.forEach(entry => {
      if (entry.isIntersecting) { entry.target.classList.add('is-visible'); observer.unobserve(entry.target); }
    }), { threshold: .08, rootMargin: '0px 0px -25px 0px' });
    document.body.classList.add('motion-ready');
    $$('.reveal').forEach(element => observer.observe(element));
    reducedMotion.addEventListener('change', event => {
      if (event.matches) { document.body.classList.remove('motion-ready'); observer.disconnect(); }
    });
  }

  const form = $('#demo-form');
  const trialEnquiry = location.hash === '#trial-enquiry';
  form?.addEventListener('submit', event => {
    event.preventDefault();
    const data = new FormData(form);
    const name = String(data.get('name') || '').trim();
    const firm = String(data.get('firm') || '').trim();
    if (!name || !firm) {
      const invalid = !name ? $('#demo-name') : $('#demo-firm');
      invalid.setCustomValidity('Please enter a name rather than spaces.'); invalid.reportValidity();
      invalid.addEventListener('input', () => invalid.setCustomValidity(''), { once: true });
      return;
    }
    const type = String(data.get('type') || '').trim();
    const email = String(data.get('email') || '').trim();
    const subject = `FirmVault ${trialEnquiry ? 'free-trial' : 'demo'} enquiry — ${firm.replace(/[\r\n]/g, ' ')}`;
    const body = `Hello FirmVault team,\n\n${trialEnquiry ? "I'd like to discuss a free trial and a 15-minute walkthrough for our firm." : "I'd like to arrange a demo for our firm."}\n\nName: ${name}\nFirm: ${firm}\nEmail: ${email}\nPractice: ${type}\n\nPlease contact me to coordinate a suitable time.\n\nThank you,\n${name}`;
    $('#email-copy').value = `To: contact@nexosk.in\nSubject: ${subject}\n\n${body}`;
    $('#email-fallback').hidden = false;
    $('#email-status').textContent = 'Your request is ready. Send it from your email app to arrange your demo.';
    const mail = document.createElement('a');
    mail.href = `mailto:contact@nexosk.in?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    mail.click();
    $('#email-fallback').scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'nearest' });
  });
  $('#copy-email')?.addEventListener('click', async () => {
    const text = $('#email-copy').value;
    try {
      await navigator.clipboard.writeText(text);
      $('#email-status').textContent = 'Request copied. Paste it into an email to contact@nexosk.in and send it to arrange your demo.';
    } catch {
      $('#email-copy').focus(); $('#email-copy').select();
      $('#email-status').textContent = 'Your request is selected. Copy it and email it to contact@nexosk.in.';
    }
  });
})();
