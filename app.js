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

  const track = (event, data = {}) => { (window.dataLayer = window.dataLayer || []).push({ event, ...data }); };
  const form = $('#demo-form');
  const trialEnquiry = location.hash === '#trial-enquiry';

  // The pricing calculator links here with the plan the visitor chose.
  let plan = '';
  if (form) {
    const query = new URLSearchParams(location.search);
    const seats = Number(query.get('seats')), storage = Number(query.get('storage'));
    const blocks = (storage - 20) / 50;
    if (Number.isInteger(seats) && seats >= 3 && seats <= 999 && Number.isInteger(blocks) && blocks >= 0 && blocks <= 999) {
      const total = 999 + (seats - 3) * 499 + blocks * 499;
      plan = `${seats} seats, ${storage}GB, ₹${total.toLocaleString('en-IN')} a month excluding GST`;
      $('#demo-plan').textContent = `Your plan: ${plan}`;
      $('#demo-plan').hidden = false;
    }
  }

  // If the request can't be delivered, hand the visitor a ready-made email instead of losing them.
  function showEmailFallback(lead) {
    const subject = `FirmVault ${trialEnquiry ? 'free-trial' : 'demo'} enquiry — ${lead.firm.replace(/[\r\n]/g, ' ')}`;
    const details = [['Name', lead.name], ['Firm', lead.firm], ['WhatsApp', lead.phone], ['Email', lead.email], ['Practice', lead.type], ['Plan', lead.plan]]
      .filter(([, value]) => value).map(([label, value]) => `${label}: ${value}`).join('\n');
    const body = `Hello FirmVault team,\n\n${trialEnquiry ? "I'd like to discuss a free trial and a 15-minute walkthrough for our firm." : "I'd like to arrange a demo for our firm."}\n\n${details}\n\nPlease contact me to coordinate a suitable time.\n\nThank you,\n${lead.name}`;
    $('#email-copy').value = `To: contact@nexosk.in\nSubject: ${subject}\n\n${body}`;
    $('#email-open').href = `mailto:contact@nexosk.in?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    $('#email-status').textContent = 'We couldn’t send your request from this page. It’s ready below: send it from your email app, or copy it to contact@nexosk.in.';
    $('#email-fallback').hidden = false;
    $('#email-fallback').scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'nearest' });
  }

  form?.addEventListener('submit', async event => {
    event.preventDefault();
    const data = new FormData(form);
    const value = key => String(data.get(key) || '').trim();
    const lead = { name: value('name'), firm: value('firm'), phone: value('phone'), email: value('email'), type: value('type'), website: value('website'), plan, enquiry: trialEnquiry ? 'free trial' : 'demo' };
    const digits = lead.phone.replace(/\D/g, '').length;
    const problem = !lead.name ? ['#demo-name', 'Please enter your name.']
      : !lead.firm ? ['#demo-firm', 'Please enter your firm’s name.']
      : digits < 10 || digits > 15 ? ['#demo-phone', 'Please enter a full WhatsApp number, with at least 10 digits.'] : null;
    if (problem) {
      const field = $(problem[0]);
      field.setCustomValidity(problem[1]); field.reportValidity();
      field.addEventListener('input', () => field.setCustomValidity(''), { once: true });
      return;
    }
    const submit = $('.form-submit', form);
    if (submit.disabled) return;
    submit.disabled = true;
    submit.setAttribute('aria-busy', 'true');
    $('#email-fallback').hidden = true;
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 12000);
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(lead), signal: abort.signal });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw new Error(`Demo request failed: ${response.status}`);
      track('demo_request_sent', { practice: lead.type || 'not given' });
      form.hidden = true;
      $('#demo-plan').hidden = true;
      $('#demo-success-text').textContent = `Thank you, ${lead.name}. We’ll contact you on ${lead.phone} to arrange a time.`;
      $('#demo-success').hidden = false;
      $('#demo-success').focus();
    } catch (error) {
      console.error(error);
      track('demo_request_failed');
      showEmailFallback(lead);
    } finally {
      clearTimeout(timer);
      submit.disabled = false;
      submit.removeAttribute('aria-busy');
    }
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
