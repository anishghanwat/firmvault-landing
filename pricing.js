(() => {
  const root = document.querySelector('#pricing');
  if (!root) return;
  const money = value => '₹' + Math.round(value).toLocaleString('en-IN');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let seats = 3, storageBlocks = 0, displayed = 999, animation = 0;
  function update() {
    const storage = 20 + storageBlocks * 50;
    const seatCost = (seats - 3) * 499, storageCost = storageBlocks * 499;
    const total = 999 + seatCost + storageCost;
    root.querySelector('#pv-seats-display').textContent = seats;
    root.querySelector('#pv-storage-display').replaceChildren(document.createTextNode(String(storage)), Object.assign(document.createElement('span'), {textContent:'GB'}));
    root.querySelector('#pv-configuration').textContent = `${seats} seats · ${storage}GB storage`;
    // The pricing page also shows how the total is made up.
    const lines = root.querySelector('#pv-lines');
    if (lines) {
      lines.querySelector('[data-line="seats"]').textContent = money(seatCost);
      lines.querySelector('[data-line="storage"]').textContent = money(storageCost);
    }
    root.querySelector('#pv-estimate-cta').href = `/book-demo/?seats=${seats}&storage=${storage}`;
    root.querySelector('[data-change="seats:-1"]').disabled = seats <= 3;
    root.querySelector('[data-change="storage:-1"]').disabled = storageBlocks <= 0;
    root.querySelector('[data-change="seats:1"]').disabled = seats >= 999;
    root.querySelector('[data-change="storage:1"]').disabled = storageBlocks >= 999;
    root.querySelector('#pv-calculation-status').textContent = `${money(total)} per month excluding GST for ${seats} seats and ${storage}GB storage. This is the full monthly price.`;
    cancelAnimationFrame(animation);
    const from = displayed, started = performance.now();
    function tick(now) {
      const progress = reduced.matches ? 1 : Math.min(1, (now - started) / 260);
      displayed = from + (total - from) * (1 - (1 - progress) ** 3);
      root.querySelector('#pv-estimate').textContent = money(displayed);
      if (progress < 1) animation = requestAnimationFrame(tick);
    }
    animation = requestAnimationFrame(tick);
    plans.forEach(link => link.toggleAttribute('data-chosen', link.dataset.plan === `${seats}:${storage}`));
  }
  // The pricing page's example firms fill in the calculator. Each link then jumps to it.
  const plans = document.querySelectorAll('[data-plan]');
  plans.forEach(link => link.addEventListener('click', () => {
    const [people, storage] = link.dataset.plan.split(':').map(Number);
    seats = people;
    storageBlocks = (storage - 20) / 50;
    update();
  }));
  root.querySelectorAll('[data-change]').forEach(button => button.addEventListener('click', () => {
    const [field, amount] = button.dataset.change.split(':');
    if (field === 'seats') seats = Math.max(3, Math.min(999, seats + Number(amount)));
    else storageBlocks = Math.max(0, Math.min(999, storageBlocks + Number(amount)));
    update();
  }));
})();
