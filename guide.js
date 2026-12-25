(() => {
  // Contents list: collapsed on phones, always open beside the text, and marks the section being read.
  const toc = document.querySelector('.toc');
  const narrow = matchMedia('(max-width:900px)');
  if (toc) {
    const links = [...toc.querySelectorAll('nav a')];
    const heads = links.map(link => document.getElementById(link.hash.slice(1)));
    narrow.addEventListener('change', () => { toc.open = !narrow.matches; });
    toc.addEventListener('click', event => {
      if (event.target.closest('nav a') && narrow.matches) toc.open = false;
      // From the keyboard, the summary must not close the list on wide screens.
      if (event.target.closest('summary') && !narrow.matches) event.preventDefault();
    });
    let queued = false;
    const mark = () => {
      queued = false;
      let at = 0;
      heads.forEach((head, i) => { if (head && head.getBoundingClientRect().top < 170) at = i; });
      if (innerHeight + scrollY >= document.documentElement.scrollHeight - 4) at = links.length - 1;
      links.forEach((link, i) => { if (i === at) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current'); });
      const box = toc.getBoundingClientRect(), row = links[at].getBoundingClientRect();
      if (!narrow.matches && (row.top < box.top || row.bottom > box.bottom)) toc.scrollTop += row.top - box.top - box.height / 2;
    };
    addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(mark); } }, { passive: true });
    mark();
  }

  // A link to a troubleshooting answer opens it.
  const show = () => {
    let el = null;
    try { el = document.getElementById(decodeURIComponent(location.hash.slice(1))); } catch { return; }
    if (!el || !el.closest('.docs-content')) return;
    if (el.tagName === 'DETAILS') el.open = true;
    el.classList.remove('g-hit'); void el.offsetWidth; el.classList.add('g-hit');
    el.scrollIntoView();
    setTimeout(() => el.classList.remove('g-hit'), 2300);
  };
  addEventListener('hashchange', show);
  if (location.hash) show();
  document.addEventListener('click', event => {
    const link = event.target.closest('.g-chips a, .g-results a');
    if (link && link.hash === location.hash && link.pathname === location.pathname) { event.preventDefault(); show(); }
  });

  const form = document.querySelector('.g-find');
  if (!form) return;
  const input = form.querySelector('input'), list = form.querySelector('.g-results'), count = form.querySelector('.g-count');
  const tidy = text => text.replace(/\s+/g, ' ').trim();
  const plain = text => tidy(text).toLowerCase().replace(/[’']/g, '');
  // One entry per command, answer, heading or section, with the text that belongs to it.
  const read = (doc, page, guide) => [...doc.querySelectorAll('.docs-section')].flatMap(section => {
    const items = [], head = section.querySelector('h2');
    let now = null;
    const add = (id, title, text = '') => { now = { page, guide, id, title: tidy(title), text: tidy(text) }; items.push(now); };
    add(section.id, head.textContent);
    [...section.children].forEach(el => {
      if (el === head || el.matches('figure')) return;
      if (el.tagName === 'H3') return add(el.id, el.textContent);
      if (el.matches('.docs-defs')) return [...el.children].forEach(row => items.push({ page, guide, id: row.id, title: tidy(row.querySelector('dt').textContent), text: tidy(row.querySelector('dd').textContent) }));
      if (el.matches('.docs-help-list')) return [...el.children].forEach(row => items.push({ page, guide, id: row.id, title: tidy(row.querySelector('summary').textContent), text: tidy(row.querySelector('p').textContent) }));
      now.text += ' ' + [...(el.matches('ul,dl,.docs-choice-grid') ? el.children : [el])].map(part => tidy(part.textContent)).join(' ');
    });
    const where = document.createElement('i');
    where.textContent = (doc.querySelector(`.toc a[href$="#${section.id}"]`) || head).textContent;
    items.forEach(item => { item.where = where.textContent; item.t = plain(item.title); item.x = plain(item.where + ' ' + item.text); });
    return items;
  });
  const other = document.querySelector('.docs-switch a:not([aria-current])');
  const here = document.querySelector('.docs-switch a[aria-current]').textContent;
  let entries = read(document, '', here), asked = false;
  // The other guide is fetched when someone starts to search, so one box covers both.
  const more = () => {
    if (asked) return;
    asked = true;
    fetch(other.href).then(reply => reply.ok ? reply.text() : Promise.reject()).then(html => {
      entries = entries.concat(read(new DOMParser().parseFromString(html, 'text/html'), other.getAttribute('href'), other.textContent));
      if (input.value) search();
    }).catch(() => {});
  };
  const small = new Set(['a', 'an', 'the', 'to', 'i', 'my', 'how', 'do', 'is', 'of', 'in', 'on', 'for', 'and', 'can', 'what', 'we', 'it']);
  const snippet = (text, words) => {
    const found = words.map(word => plain(text).indexOf(word)).filter(i => i >= 0);
    let from = Math.max(0, (found.length ? Math.min(...found) : 0) - 40);
    if (from) from = text.indexOf(' ', from) + 1;
    return (from ? '…' : '') + text.slice(from, from + 110).replace(/\s\S*$/, match => text.length > from + 110 ? '…' : match);
  };
  function search() {
    const all = plain(input.value).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
    // Drop word endings, so “expired” also finds “expires”.
    const words = (all.some(word => !small.has(word)) ? all.filter(word => !small.has(word)) : all).map(word => word.length > 4 ? word.replace(/(ing|ed|es|s|e)$/, '') : word);
    list.replaceChildren();
    if (!words.length) { list.hidden = true; count.textContent = ''; return; }
    const hits = entries.map((item, order) => {
      if (!words.every(word => item.t.includes(word) || item.x.includes(word))) return null;
      return { item, order, score: words.reduce((sum, word) => sum + (item.t.includes(word) ? 3 : 1), 0) + (item.t.includes(plain(input.value)) ? 2 : 0) - (item.page ? .5 : 0) };
    }).filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order).slice(0, 7);
    hits.forEach(({ item }) => {
      const row = document.createElement('li'), link = document.createElement('a'), title = document.createElement('strong'), text = document.createElement('span');
      link.href = item.page + '#' + item.id;
      title.textContent = item.title;
      text.textContent = `${item.guide}, ${item.where}. ${snippet(item.text, words)}`;
      link.append(title, text); row.append(link); list.append(row);
    });
    list.hidden = !hits.length;
    count.textContent = hits.length ? (hits.length === 1 ? '1 result' : `${hits.length} results`) : 'Nothing found. Try one word, such as “client” or “password”.';
  }
  const close = () => { list.hidden = true; count.textContent = ''; };
  input.addEventListener('focus', () => { more(); if (input.value) search(); });
  input.addEventListener('input', search);
  form.addEventListener('submit', event => { event.preventDefault(); search(); list.querySelector('a')?.click(); });
  form.addEventListener('keydown', event => {
    if (event.key === 'Escape') { event.preventDefault(); input.value = ''; close(); input.focus(); }
    const links = [...list.querySelectorAll('a')], at = links.indexOf(document.activeElement);
    if (!list.hidden && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const next = at + (event.key === 'ArrowDown' ? 1 : -1);
      (next < 0 ? input : links[Math.min(next, links.length - 1)]).focus();
    }
  });
  list.addEventListener('click', event => { if (event.target.closest('a')) close(); });
  document.addEventListener('click', event => { if (!form.contains(event.target)) close(); });
})();
