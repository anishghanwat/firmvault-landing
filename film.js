// The silent product loop in the hero. Plays only while it is on screen.
// Clicking it pauses or resumes. It starts still for people who prefer reduced motion.
(() => {
  const video = document.querySelector('#hero-loop');
  if (!video) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let held = reduced.matches, inView = false;
  const update = () => {
    // A refused or interrupted start is not a choice to stop: the next scroll or tap tries again.
    if (inView && !held && !document.hidden) video.play().catch(() => {});
    else video.pause();
  };
  video.addEventListener('click', () => { held = !video.paused; update(); });
  document.addEventListener('pointerdown', event => { if (event.target !== video && video.paused) update(); });
  reduced.addEventListener('change', () => { held = reduced.matches; update(); });
  document.addEventListener('visibilitychange', update);
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => { inView = entry.isIntersecting; update(); }, { threshold: .15 }).observe(video);
  } else { inView = true; update(); }
})();

(() => {
  const video = document.querySelector('#firmvault-video');
  const screen = document.querySelector('.film-screen');
  const play = document.querySelector('.film-play');
  const toggle = document.querySelector('.film-preview-toggle');
  const status = document.querySelector('.film-status');
  if (!video || !screen || !toggle) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let inView = false, preview = true, held = false, pending = false;
  // Phones get the square film, which keeps its text readable.
  if (matchMedia('(max-width: 760px)').matches && video.dataset.smallPoster) video.poster = video.dataset.smallPoster;
  video.controls = false;
  video.muted = true;
  video.loop = true;
  toggle.hidden = false;

  const immersive = () => document.fullscreenElement || document.pictureInPictureElement || video.webkitDisplayingFullscreen;
  const updateToggle = () => {
    toggle.hidden = !preview;
    toggle.classList.toggle('is-paused', held || (reduced.matches && video.paused));
    toggle.setAttribute('aria-label', held || (reduced.matches && video.paused) ? 'Play preview' : 'Pause preview');
    toggle.setAttribute('aria-pressed', String(held));
  };
  const pauseOffscreen = () => {
    if (!immersive()) video.pause();
  };
  async function startPreview(force = false) {
    if (!preview || held || (!force && reduced.matches) || !inView || document.hidden || pending || !video.paused) return;
    pending = true;
    try {
      await video.play();
      if (preview && (!inView || document.hidden || held)) video.pause();
    } catch {
      // Autoplay may be blocked. The explicit play button remains available.
    } finally { pending = false; }
  }
  async function playFilm() {
    if (!preview) return;
    preview = false;
    updateToggle();
    if (play) play.hidden = true;
    (window.dataLayer = window.dataLayer || []).push({ event: 'film_play' });
    video.loop = false;
    video.controls = true;
    video.muted = false;
    video.currentTime = 0;
    try {
      await video.play();
      video.focus({ preventScroll: true });
      status.textContent = '';
    } catch {
      status.classList.remove('sr-only');
      status.textContent = 'Use the video controls to start the film.';
    }
  }
  screen.addEventListener('click', () => { if (preview) playFilm(); });
  toggle.addEventListener('click', () => {
    held = reduced.matches ? !video.paused : !held;
    updateToggle();
    if (held) video.pause(); else startPreview(true);
  });
  video.addEventListener('playing', updateToggle);
  video.addEventListener('pause', updateToggle);
  video.addEventListener('error', () => {
    preview = false; updateToggle();
    if (play) play.hidden = true;
    video.controls = true;
    status.classList.remove('sr-only');
    status.textContent = 'The film could not load. Please try again in a moment.';
  });

  reduced.addEventListener('change', () => {
    if (preview) { if (reduced.matches) video.pause(); else startPreview(); }
    updateToggle();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(([entry]) => {
      // Start after a meaningful part of the film is visible; pause as it leaves.
      if (entry.intersectionRatio >= .35) { inView = true; startPreview(); }
      else if (entry.intersectionRatio < .1) { inView = false; pauseOffscreen(); }
    }, { threshold: [0, .1, .35], rootMargin: '-72px 0px 0px 0px' }).observe(video);
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseOffscreen(); else startPreview(); });
  updateToggle();
})();
