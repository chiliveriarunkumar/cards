// 3D visiting card: tilt (phone motion or pointer), tap to flip,
// and the contact actions filled from card.json.
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MAX_TILT = 14; // degrees
const SMOOTH = 0.12; // 0..1, lower = smoother

const MARKS = 14;

/** Floating logo marks behind the page; positions are fixed per load. */
export function initBackdrop() {
  const host = document.querySelector('.backdrop');
  if (!host || reduceMotion) return;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < MARKS; i++) {
    const depth = 0.3 + rnd() * 1.4; // nearer marks are bigger, brighter and move more
    const p = document.createElement('span');
    p.className = 'mark-p';
    p.style.cssText = `--x:${(i / MARKS) * 100 + rnd() * 5}%;--s:${Math.round(10 + depth * 22)}px;--d:${depth.toFixed(2)}`;
    const f = document.createElement('span');
    f.className = 'mark-f';
    f.style.cssText = `--o:${(0.05 + depth * 0.07).toFixed(2)};--dur:${Math.round(38 - depth * 12)}s;--delay:-${Math.round(rnd() * 40)}s`;
    p.append(f);
    host.append(p);
  }
}

/** Wires every [data-card3d] element on the page. */
export function initCards() {
  const cards = [...document.querySelectorAll('[data-card3d]')];
  if (!cards.length) return;
  const target = { x: 0, y: 0 };
  const now = { x: 0, y: 0 };
  let motionAsked = false;

  for (const card of cards) {
    card.addEventListener('click', () => {
      askMotionPermission();
      card.classList.toggle('flipped');
      card.setAttribute('aria-pressed', card.classList.contains('flipped'));
      document.querySelector('.hint')?.classList.add('gone');
    });
  }
  if (reduceMotion) return;

  // Pointer tilt (desktop, or finger drag)
  addEventListener('pointermove', (e) => {
    target.y = (e.clientX / innerWidth - 0.5) * 2 * MAX_TILT;
    target.x = -(e.clientY / innerHeight - 0.5) * 2 * MAX_TILT;
  }, { passive: true });

  // Phone motion. The first reading is the neutral pose, so the card rests
  // flat however the phone is held.
  let neutral = null;
  function onOrient(e) {
    if (e.beta == null) return;
    neutral ??= { b: e.beta, g: e.gamma };
    target.x = clamp(-(e.beta - neutral.b) * 0.6, -MAX_TILT, MAX_TILT);
    target.y = clamp((e.gamma - neutral.g) * 0.6, -MAX_TILT, MAX_TILT);
  }
  addEventListener('deviceorientation', onOrient, { passive: true });

  // iOS only grants motion after a tap; ask on the first one.
  function askMotionPermission() {
    if (motionAsked || typeof DeviceOrientationEvent?.requestPermission !== 'function') return;
    motionAsked = true;
    DeviceOrientationEvent.requestPermission().catch(() => {});
  }

  const root = document.documentElement.style;
  (function frame() {
    now.x += (target.x - now.x) * SMOOTH;
    now.y += (target.y - now.y) * SMOOTH;
    for (const card of cards) {
      card.style.setProperty('--rx', `${now.x.toFixed(2)}deg`);
      card.style.setProperty('--ry', `${now.y.toFixed(2)}deg`);
      card.style.setProperty('--gx', `${50 + now.y * 3}%`);
      card.style.setProperty('--gy', `${30 - now.x * 3}%`);
      card.parentElement?.style.setProperty('--ry-num', now.y.toFixed(2));
    }
    root.setProperty('--px', now.y.toFixed(2));
    root.setProperty('--py', now.x.toFixed(2));
    requestAnimationFrame(frame);
  })();
}

/** Fills the contact page from card.json next to the page. */
export async function initContactPage() {
  const res = await fetch('card.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error(`card.json: ${res.status}`);
  const c = await res.json();

  const set = (sel, fn) => document.querySelectorAll(sel).forEach(fn);
  set('[data-front]', (img) => (img.src = c.front));
  set('[data-back]', (img) => (img.src = c.back));
  set('[data-family]', (el) => (el.textContent = c.familyName));
  set('[data-given]', (el) => (el.textContent = c.givenName));
  set('[data-role]', (el) => (el.textContent = `${c.role}, ${c.company}`));
  set('[data-call]', (a) => (a.href = `tel:${c.phone}`));
  set('[data-whatsapp]', (a) => (a.href = `https://wa.me/${c.whatsapp}`));
  set('[data-mail]', (a) => (a.href = `mailto:${c.email}`));
  set('[data-web]', (a) => (a.href = c.websiteUrl));
  document.title = `${c.familyName} ${c.givenName} · ${c.company}`;

  document.querySelector('[data-save]')?.addEventListener('click', () => {
    const blob = new Blob([vcard(c)], { type: 'text/vcard;charset=utf-8' });
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `${c.familyName} ${c.givenName}.vcf`,
    });
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  });

  document.querySelector('[data-share]')?.addEventListener('click', async () => {
    const data = { title: document.title, text: `${c.givenName} ${c.familyName}, ${c.role} at ${c.company}`, url: location.href };
    try {
      if (navigator.share) return await navigator.share(data);
      await navigator.clipboard.writeText(location.href);
      toast('Link copied');
    } catch (e) {
      if (e?.name !== 'AbortError') toast('Could not share this link');
    }
  });
}

/** vCard 3.0. Text values escaped per RFC 2426. */
export function vcard(c) {
  const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/([,;])/g, '\\$1');
  return [
    'BEGIN:VCARD',
    'VERSION:3.0',
    `N:${esc(c.familyName)};${esc(c.givenName)};;;`,
    `FN:${esc(`${c.familyName} ${c.givenName}`)}`,
    `ORG:${esc(c.company)}`,
    `TITLE:${esc(c.role)}`,
    `TEL;TYPE=CELL,VOICE:${c.phone}`,
    `EMAIL;TYPE=INTERNET,WORK:${c.email}`,
    `URL:${c.websiteUrl}`,
    'END:VCARD',
    '',
  ].join('\r\n');
}

function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) {
    el = Object.assign(document.createElement('div'), { className: 'toast', role: 'status' });
    document.body.append(el);
  }
  el.textContent = text;
  el.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => el.classList.remove('show'), 2200);
}

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
