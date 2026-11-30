const supabaseUrl = 'https://zeyrnlbqpbwfhqoixeqc.supabase.co';
const supabaseKey = 'sb_publishable_EehbUPJtwcT0sq5jLC-ndA_utIc1qbO';
const supabaseClient = supabase.createClient(supabaseUrl, supabaseKey);

const envelope = document.querySelector('.envelope');
if (envelope.open) {
  const motion = matchMedia('(prefers-reduced-motion: reduce)');
  const hero = document.querySelector('.hero');
  const sceneLoaded = motion.matches
    ? Promise.resolve(false)
    : Promise.all([...hero.querySelectorAll('.road-stage img')].map((image) => image.decode()))
      .then(() => true, () => false);

  async function openInvitation() {
    if (envelope.classList.contains('envelope-opening')) return;
    envelope.classList.add('envelope-opening');

    if (!motion.matches) {
      let loadTimeout;
      const waitLimit = new Promise((resolve) => {
        loadTimeout = setTimeout(() => resolve(false), 750);
      });
      const results = await Promise.allSettled([
        Promise.race([sceneLoaded, waitLimit]),
        ...envelope.getAnimations().map((animation) => animation.finished),
      ]);
      clearTimeout(loadTimeout);
      if (results[0].value && !motion.matches) {
        // Measure each letter in the intact word so the script keeps its joins.
        for (const name of hero.querySelectorAll('h1 span')) {
          const box = name.getBoundingClientRect();
          if (!box.width || !name.firstChild) continue;
          const range = document.createRange();
          const length = name.textContent.length;
          const stops = [`0 0% ${100 / length}%`];
          range.setStart(name.firstChild, 0);
          for (let index = 1; index < length; index += 1) {
            range.setEnd(name.firstChild, index);
            const progress = (range.getBoundingClientRect().right - box.left) / (box.width * 1.12);
            stops.push(`${progress} ${index * 100 / length}% ${(index + 1) * 100 / length}%`);
          }
          name.style.setProperty('--writing-steps', `linear(${stops.join(', ')}, 1 100%)`);
        }
        hero.classList.add('intro-playing');
      }
    }
    envelope.close();
    hero.querySelector('h1').focus({ preventScroll: true });
  }

  for (const button of envelope.querySelectorAll('button')) {
    button.addEventListener('click', openInvitation);
  }
  envelope.addEventListener('cancel', (event) => {
    event.preventDefault();
    openInvitation();
  });
}

if ('IntersectionObserver' in window && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) continue;
      target.classList.replace('pending', 'revealed');
      const video = target.querySelector('.farewell-video');
      if (video) {
        video.play().then(() => target.classList.add('playing')).catch(() => {});
      }
      observer.unobserve(target);
    }
  }, { threshold: 0.45 });

  for (const section of document.querySelectorAll('.reveal')) {
    section.classList.add('pending');
    observer.observe(section);
  }
}

const timingList = document.querySelector('#timing .timing-list');
if (timingList && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const events = [...timingList.children];
  let scrollFrame = 0;

  function paintTiming() {
    scrollFrame = 0;
    const { top, height } = timingList.getBoundingClientRect();
    const lineEnd = window.innerHeight * .69 - top;
    const points = events.map((event) => event.offsetTop + 22);
    const progress = Math.max(0, Math.min(1, lineEnd / (height || 1)));
    timingList.style.setProperty('--timeline-progress', progress);
    events.forEach((event, index) => {
      event.classList.toggle('is-reached', lineEnd >= points[index]);
    });
  }

  function queueTiming() {
    if (!scrollFrame) scrollFrame = requestAnimationFrame(paintTiming);
  }

  timingList.classList.add('scroll-timing');
  paintTiming();
  window.addEventListener('scroll', queueTiming, { passive: true });
  window.addEventListener('resize', queueTiming);
}

const countdown = document.querySelector('.countdown');
if (countdown) {
  const weddingTime = Date.parse(document.querySelector('.wedding-date').dateTime);
  const pluralRules = new Intl.PluralRules('ru');
  const units = [
    ['days', 86400, { one: 'день', few: 'дня', many: 'дней' }],
    ['hours', 3600, { one: 'час', few: 'часа', many: 'часов' }],
    ['minutes', 60, { one: 'минута', few: 'минуты', many: 'минут' }],
    ['seconds', 1, { one: 'секунда', few: 'секунды', many: 'секунд' }],
  ].map(([name, seconds, forms]) => ({
    seconds,
    forms,
    digits: countdown.querySelector(`[data-count="${name}"]`),
  }));

  function updateCountdown() {
    let remaining = Math.max(0, Math.ceil((weddingTime - Date.now()) / 1000));
    const active = remaining > 0;
    for (const { seconds, forms, digits } of units) {
      const value = Math.floor(remaining / seconds);
      remaining %= seconds;
      digits.textContent = String(value).padStart(2, '0');
      digits.nextElementSibling.textContent = forms[pluralRules.select(value)] ?? forms.many;
    }
    countdown.hidden = false;
    return active;
  }

  if (updateCountdown()) {
    const ticker = setInterval(() => {
      if (!updateCountdown()) clearInterval(ticker);
    }, 250);
  }
}
const rsvpForm = document.querySelector('.rsvp-form');
if (rsvpForm) {
  const status = rsvpForm.querySelector('.rsvp-status');
  const submit = rsvpForm.querySelector('button[type="submit"]');
  const drinks = [...rsvpForm.querySelectorAll('[name="drinks"]')];
  const noAlcohol = drinks.find((choice) => choice.value === 'Не пью алкоголь');
  let submissionId = crypto.randomUUID();

  rsvpForm.addEventListener('change', (event) => {
    if (!drinks.includes(event.target) || !event.target.checked) return;
    if (event.target === noAlcohol) {
      for (const choice of drinks) choice.checked = choice === noAlcohol;
    } else {
      noAlcohol.checked = false;
    }
  });

  rsvpForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true;
    status.textContent = 'Отправляем ответ…';

    try {
      // Собираем данные формы
      const formData = new FormData(rsvpForm);
      const payload = {};
      
      // Преобразуем FormData в обычный объект для Supabase
      // (если у вас несколько чекбоксов с именем drinks, соберем их в массив)
      for (const [key, value] of formData.entries()) {
        if (key === 'drinks') {
          if (!payload.drinks) payload.drinks = [];
          payload.drinks.push(value);
        } else {
          payload[key] = value;
        }
      }
      
      // Добавляем уникальный ID (если он нужен в базе)
      payload.submission_id = submissionId;

      // Отправляем в Supabase
      const { data, error } = await supabaseClient
        .from('guest_responses') // Имя вашей таблицы в Supabase
        .insert([payload]);

      if (error) {
        console.error('Supabase error:', error);
        status.textContent = error.message || 'Не удалось отправить ответ. Попробуйте ещё раз.';
        return;
      }

      // Успех
      rsvpForm.reset();
      submissionId = crypto.randomUUID();
      status.textContent = 'Спасибо! Ваш ответ получен.';
    } catch (err) {
      console.error('Catch error:', err);
      status.textContent = 'Не удалось отправить ответ. Попробуйте ещё раз.';
    } finally {
      submit.disabled = false;
    }
  });
}
// const rsvpForm = document.querySelector('.rsvp-form');
// if (rsvpForm) {
//   const status = rsvpForm.querySelector('.rsvp-status');
//   const submit = rsvpForm.querySelector('button[type="submit"]');
//   const drinks = [...rsvpForm.querySelectorAll('[name="drinks"]')];
//   const noAlcohol = drinks.find((choice) => choice.value === 'Не пью алкоголь');
//   let submissionId = crypto.randomUUID();

//   rsvpForm.addEventListener('change', (event) => {
//     if (!drinks.includes(event.target) || !event.target.checked) return;
//     if (event.target === noAlcohol) {
//       for (const choice of drinks) choice.checked = choice === noAlcohol;
//     } else {
//       noAlcohol.checked = false;
//     }
//   });

//   rsvpForm.addEventListener('submit', async (event) => {
//     event.preventDefault();
//     if (submit.disabled) return;
//     submit.disabled = true;
//     status.textContent = 'Отправляем ответ…';

//     try {
//       const payload = new URLSearchParams(new FormData(rsvpForm));
//       payload.set('submissionId', submissionId);
//       const response = await fetch(rsvpForm.action, { method: 'POST', body: payload });
//       const result = await response.json();

//       if (!response.ok || !result.ok) {
//         status.textContent = result.error || 'Не удалось отправить ответ. Попробуйте ещё раз.';
//         return;
//       }

//       rsvpForm.reset();
//       submissionId = crypto.randomUUID();
//       status.textContent = 'Спасибо! Ваш ответ получен.';
//     } catch {
//       status.textContent = 'Не удалось отправить ответ. Попробуйте ещё раз.';
//     } finally {
//       submit.disabled = false;
//     }
//   });
// }
