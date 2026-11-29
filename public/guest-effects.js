(() => {
  const car = document.querySelector('.guest-vehicle');
  if (!car || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const base = car.querySelector('.guest-car');
  const canvas = car.querySelector('.guest-car-motion');
  const context = canvas.getContext('2d');
  const effects = {
    veil: { url: 'guest-veil-gust.webp', box: [0, 25, 355, 230], duration: 2600 },
    steering: { url: 'guest-steering-polished.webp', box: [600, 195, 304, 96], duration: 1850 },
  };
  const active = new Map();
  const images = new Map();
  const loading = new Set();
  let request = 0;

  function getImage(url) {
    if (!images.has(url)) {
      const image = new Image();
      image.src = url;
      images.set(url, image.decode().then(() => image).catch((error) => {
        images.delete(url);
        throw error;
      }));
    }
    return images.get(url);
  }

  function paint(time) {
    request = 0;
    context.clearRect(0, 0, canvas.width, canvas.height);
    context.drawImage(base, 0, 0, canvas.width, canvas.height);

    for (const [effect, { image, started }] of active) {
      const { box: [x, y, width, height], duration } = effects[effect];
      const progress = (time - started) / duration;
      if (progress >= 1) {
        active.delete(effect);
        continue;
      }

      const frame = Math.max(0, Math.min(35, Math.round(progress * 35)));
      context.clearRect(x, y, width, height);
      context.drawImage(image, (frame % 6) * width, Math.floor(frame / 6) * height, width, height,
        x, y, width, height);
    }

    car.classList.toggle('motion-playing', active.size > 0);
    if (active.size) request = requestAnimationFrame(paint);
  }

  function flash() {
    if (car.classList.contains('lights-playing')) return;
    car.classList.add('lights-interacted', 'lights-playing');
  }

  async function start(effect) {
    if (effect === 'lights') {
      flash();
      return;
    }
    if (!context || active.has(effect) || loading.has(effect)) return;

    loading.add(effect);
    try {
      const [image] = await Promise.all([getImage(effects[effect].url), base.decode()]);
      active.set(effect, { image, started: performance.now() });
      if (!request) request = requestAnimationFrame(paint);
    } catch {
      // Keep the static image available if an animation asset fails to load.
    } finally {
      loading.delete(effect);
    }
  }

  car.addEventListener('animationend', (event) => {
    if (event.animationName === 'guest-yellow-flash') car.classList.remove('lights-playing');
  });
  for (const button of car.querySelectorAll('[data-car-effect]')) {
    if (!context && button.dataset.carEffect !== 'lights') button.disabled = true;
    button.addEventListener('click', () => start(button.dataset.carEffect));
  }
  car.classList.add('effects-ready');
})();
