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
  // Desktop dropdowns: click or keyboard, one open at a time.
  const drops = $$('.nav-drop > button');
  const setDrop = (button, open) => { button.setAttribute('aria-expanded', String(open)); button.nextElementSibling.hidden = !open; };
  const closeDrops = except => drops.forEach(button => { if (button !== except) setDrop(button, false); });
  drops.forEach(button => {
    button.addEventListener('click', () => { closeDrops(button); setDrop(button, button.getAttribute('aria-expanded') !== 'true'); });
    button.parentElement.addEventListener('focusout', event => { if (event.relatedTarget && !button.parentElement.contains(event.relatedTarget)) setDrop(button, false); });
    button.parentElement.addEventListener('keydown', event => {
      if (event.key === 'Escape' && button.getAttribute('aria-expanded') === 'true') { setDrop(button, false); button.focus(); }
    });
    button.nextElementSibling.addEventListener('click', event => { if (event.target.closest('a')) setDrop(button, false); });
  });
  document.addEventListener('click', event => { if (!event.target.closest('.nav-drop')) closeDrops(); });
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
  // One way to deliver a lead, shared by the forms and the chat demo.
  // A retry of the same details keeps its id, so the server saves it once.
  let last = {};
  function requestId(lead) {
    const details = JSON.stringify(lead);
    if (last.details !== details) last = { details, id: crypto.randomUUID?.() };
    return last.id;
  }
  // `started` saves step one of the form. It must never get in the visitor's way, so callers ignore its result.
  async function sendLead(lead, { id, started = false, corrected = false } = {}) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 12000);
    try {
      const response = await fetch('/api/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...lead, id: id || requestId(lead), ...(started && { stage: 'started' }), ...(corrected && { stage: 'corrected' }) }), signal: abort.signal, keepalive: true });
      const result = await response.json();
      if (!response.ok || result.ok !== true) throw Object.assign(new Error(`Demo request failed: ${response.status}`), { status: response.status });
      if (started) return;
      last = {};
      track(corrected ? 'demo_request_corrected' : 'demo_request_sent', { lead_source: lead.source });
    } catch (error) {
      if (!started) track('demo_request_failed', { lead_source: lead.source });
      throw error;
    } finally { clearTimeout(timer); }
  }
  window.fvSendLead = sendLead;

  const form = $('#demo-form');
  const trialEnquiry = form?.dataset.enquiry === 'free trial';
  // Older links to the trial form pointed at the booking page.
  if (location.pathname === '/book-demo/' && location.hash === '#trial-enquiry') location.replace('/request-trial/');

  // The pricing calculator links here with the plan the visitor chose.
  let plan = '';
  function choosePlan(seats, storage) {
    const blocks = (storage - 20) / 50;
    if (Number.isInteger(seats) && seats >= 3 && seats <= 999 && Number.isInteger(blocks) && blocks >= 0 && blocks <= 999) {
      const total = 999 + (seats - 3) * 499 + blocks * 499;
      plan = `${seats} seats, ${storage}GB, ₹${total.toLocaleString('en-IN')} a month excluding GST`;
      $('#demo-plan').textContent = `Your plan: ${plan}`;
      $('#demo-plan').hidden = false;
      return true;
    }
    return false;
  }
  if (form) {
    const query = new URLSearchParams(location.search);
    choosePlan(Number(query.get('seats')), Number(query.get('storage')));
    // On the homepage the form is on the same page, so keep the visitor there.
    $('#pv-estimate-cta')?.addEventListener('click', event => {
      const chosen = new URL(event.currentTarget.href).searchParams;
      if (form.hidden || !choosePlan(Number(chosen.get('seats')), Number(chosen.get('storage')))) return;
      event.preventDefault();
      location.hash = 'book';
      $('#book').scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    });
  }

  // If the request can't be delivered, hand the visitor a ready-made email instead of losing them.
  // Step one asks how to reach the visitor and is saved as they continue. Step two completes the same request.
  if (form) {
    form.noValidate = true;
    let formId = crypto.randomUUID?.();
    const field = name => form.elements[name];
    const value = name => String(new FormData(form).get(name) || '').replace(/\s+/g, ' ').trim();
    const stepTwo = $('#demo-step-2');
    let startSaved = false;
    let received = false; // The request is complete, so sending again corrects it.

    // A dropped connection or a busy server gets one more try before the visitor sees an error.
    // The request keeps its id, so it is still saved once.
    async function sendRequest(lead) {
      const options = () => ({ id: formId, corrected: received && Boolean(formId) });
      try { await sendLead(lead, options()); }
      catch (error) {
        // Too late to correct the saved request, so send this one as new.
        if (error.status === 409) { formId = crypto.randomUUID(); received = false; return sendLead(lead, options()); }
        if (error.name === 'AbortError' || (error.status && error.status < 500)) throw error;
        await new Promise(done => setTimeout(done, 1500));
        await sendLead(lead, options());
      }
    }
    function showFailure(error) {
      const fail = $('#demo-fail');
      fail.textContent = error.status === 429
        ? 'We’ve had several requests from this number in the last hour. Please try again later.'
        : received
          ? 'Your changes didn’t go through. We still have your first request. Please try again.'
        : startSaved
          ? 'Your firm’s details didn’t go through. We’ve saved your name and number, so we can still contact you. Please try again to complete your request.'
          : 'Your request didn’t go through. Everything you typed is still here. Please check your connection and try again.';
      fail.hidden = false;
      const label = $('.cf-send', form).firstChild;
      label.textContent = 'Try again ';
      fail.scrollIntoView({ behavior: reducedMotion.matches ? 'instant' : 'smooth', block: 'nearest' });
    }

    // Indian numbers can be typed with or without +91. Anything else that starts with + is kept as typed.
    function phoneNumber() {
      const typed = value('phone'), digits = typed.replace(/\D/g, '');
      if (typed.startsWith('+') && !digits.startsWith('91')) return digits.length >= 10 && digits.length <= 15 ? `+${digits}` : '';
      const local = digits.replace(/^(?:91(?=\d{10}$)|0(?=\d{10}$))/, '');
      return /^[6-9]\d{9}$/.test(local) ? `+91 ${local.slice(0, 5)} ${local.slice(5)}` : '';
    }
    const checks = {
      name: () => value('name') ? '' : 'Enter your name.',
      phone: () => phoneNumber() ? '' : 'Enter a 10-digit mobile number. For a number outside India, start with + and the country code.',
      firm: () => value('firm') ? '' : 'Enter your firm’s name.',
      email: () => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value('email')) ? '' : 'Enter a full email address, like you@yourfirm.com.',
    };
    function showError(name, message) {
      const note = $(`#demo-${name}-error`);
      note.textContent = message;
      note.hidden = !message;
      if (message) { field(name).setAttribute('aria-invalid', 'true'); field(name).setAttribute('aria-describedby', note.id); }
      else { field(name).removeAttribute('aria-invalid'); field(name).removeAttribute('aria-describedby'); }
    }
    function valid(names) {
      const wrong = names.filter(name => { const message = checks[name](); showError(name, message); return message; });
      if (wrong.length) { field(wrong[0]).focus(); track('demo_form_error', { form_field: wrong[0] }); }
      return !wrong.length;
    }
    Object.keys(checks).forEach(name => {
      field(name).addEventListener('input', () => { if (field(name).hasAttribute('aria-invalid') && !checks[name]()) showError(name, ''); });
      // Point out a mistake on leaving the field, but not an empty field someone is only passing through.
      field(name).addEventListener('change', () => { if (value(name)) showError(name, checks[name]()); });
    });
    field('phone').addEventListener('input', () => { $('.cf-phone span', form).hidden = field('phone').value.trim().startsWith('+'); });

    function goTo(step) {
      form.classList.toggle('is-step-2', step === 2);
      $('#demo-step-1').hidden = step === 2;
      stepTwo.hidden = step === 1;
      field(step === 2 ? 'firm' : 'name').focus({ preventScroll: true });
      const top = form.getBoundingClientRect().top;
      if (top < 80 || top > innerHeight * .6) scrollBy({ top: top - 110, behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    }
    const readLead = () => ({ name: value('name'), firm: value('firm'), phone: phoneNumber(), email: value('email'), type: value('type'), team: value('team'), whatsapp: value('whatsapp') || 'No', website: value('website'), source: form.dataset.source || 'booking page', plan, enquiry: trialEnquiry ? 'free trial' : 'demo' });

    $('#demo-back').addEventListener('click', () => goTo(1));
    $('#demo-edit').addEventListener('click', () => {
      $('#demo-success').hidden = true;
      form.hidden = false;
      $('#demo-plan').hidden = !plan;
      $('.cf-send', form).firstChild.textContent = 'Save changes ';
      goTo(1);
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      if (stepTwo.hidden) {
        if (!valid(['name', 'phone'])) return;
        const lead = readLead();
        $('#demo-summary').textContent = `${lead.name}, ${lead.phone}`;
        goTo(2);
        track('demo_form_step', { form_step: 2, lead_source: lead.source });
        if (formId && !received) sendLead({ ...lead, firm: '', email: '' }, { id: formId, started: true }).then(() => { startSaved = true; }, error => console.error('Step one was not saved. The full request will be sent at the end.', error));
        return;
      }
      if (!valid(['firm', 'email'])) return;
      const lead = readLead();
      const submit = $('.cf-send', form);
      if (submit.disabled) return;
      submit.disabled = true;
      submit.setAttribute('aria-busy', 'true');
      $('#demo-fail').hidden = true;
      try {
        const correcting = received;
        await sendRequest(lead);
        received = true;
        form.hidden = true;
        $('#demo-plan').hidden = true;
        const reach = lead.whatsapp === 'Yes' ? `on ${lead.phone}` : `by phone on ${lead.phone} or by email at ${lead.email}`;
        $('#demo-success-text').textContent = `${correcting ? 'Your details are updated' : 'Thank you'}, ${lead.name}. We’ll contact you ${reach} to ${trialEnquiry ? 'agree your trial dates and set up your firm. Your trial hasn’t started yet' : 'arrange a time'}.`;
        $('#demo-success').hidden = false;
        $('#demo-success').focus();
      } catch (error) {
        console.error(error);
        showFailure(error);
      } finally {
        submit.disabled = false;
        submit.removeAttribute('aria-busy');
      }
    });
  }
})();
