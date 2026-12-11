// The only interface: a title, a caption while the film plays, and in free flight a row of eras and a small
// map of the disc. All of it is gone with ?hud=0.
import { DEG } from '../core/math.js';
import { bearing, R } from '../world/layout.js';

export const ERAS = [
  { id: 'stone', name: 'stone age', when: '30,000 years ago', color: '#93a862' },
  { id: 'ancient', name: 'ancient world', when: '1500 BC', color: '#e0bb6e' },
  { id: 'medieval', name: 'middle ages', when: 'around 1300', color: '#c56e50' },
  { id: 'industrial', name: 'industrial age', when: '1860', color: '#a98d7c' },
  { id: 'today', name: 'today', when: 'now', color: '#79a5c4' },
  { id: 'future', name: 'the future', when: '2200', color: '#bfeae0' },
];

const CSS = `
.ui { position: fixed; inset: 0; pointer-events: none; z-index: 10; color: #fff8ee;
  font: 500 14px/1.35 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; -webkit-tap-highlight-color: transparent;
  --pad: max(16px, env(safe-area-inset-left)); --foot: max(16px, env(safe-area-inset-bottom)); --head: max(14px, env(safe-area-inset-top)); }
.ui [hidden] { display: none !important; }
.ui button { pointer-events: auto; font: inherit; color: inherit; cursor: pointer; background: rgba(30,21,12,.44);
  border: 1px solid rgba(255,232,196,.34); border-radius: 5px; padding: 10px 14px; min-height: 42px;
  backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); transition: background .15s, border-color .15s, transform .1s; }
.ui button:hover { background: rgba(56,38,20,.62); border-color: rgba(255,226,180,.75); }
.ui button:active { transform: translateY(1px); }
.ui button:focus-visible { outline: 2px solid #ffd48a; outline-offset: 2px; }
.ui .serif { font-family: ui-serif, "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif; }
.ui-scrim { position: absolute; inset: auto 0 0 0; height: 46%; background: linear-gradient(transparent, rgba(28,16,8,.5)); }
.ui-title { position: absolute; left: calc(var(--pad) + 2vw); bottom: calc(var(--foot) + 4vh); right: var(--pad); }
.ui-title h1 { margin: 0; font-weight: 500; font-size: clamp(40px, 7vw, 84px); line-height: 1; letter-spacing: .02em;
  text-shadow: 0 2px 24px rgba(40,20,5,.45); }
.ui-title p { margin: 10px 0 22px; font-size: clamp(15px, 1.7vw, 19px); text-shadow: 0 1px 10px rgba(40,20,5,.7); max-width: 34em; }
.ui-title .row { display: flex; flex-wrap: wrap; gap: 10px; }
.ui button.primary { background: #f2c477; color: #2a1a08; border-color: #f2c477; font-weight: 650; padding-inline: 20px; }
.ui button.primary:hover { background: #ffd791; }
.ui-top { position: absolute; top: var(--head); right: max(14px, env(safe-area-inset-right)); display: flex; gap: 8px; }
.ui-top button { min-width: 42px; display: flex; align-items: center; justify-content: center; gap: 7px; }
.ui-top svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.ui-caption { position: absolute; left: calc(var(--pad) + 2vw); bottom: calc(var(--foot) + 26px); text-shadow: 0 1px 14px rgba(30,14,2,.8);
  opacity: 0; transform: translateY(8px); transition: opacity .6s, transform .6s; }
.ui-caption.on { opacity: 1; transform: none; }
.ui-caption b { display: block; font-weight: 500; font-size: clamp(28px, 4vw, 48px); line-height: 1.05; }
.ui-caption span { display: flex; align-items: center; gap: 9px; font-size: 14px; margin-top: 6px; }
.ui-caption i { width: 22px; height: 3px; display: block; }
.ui-progress { position: absolute; left: 0; right: 0; bottom: 0; height: 3px; background: rgba(255,240,215,.2); }
.ui-progress i { display: block; height: 100%; width: 100%; background: #f2c477; transform-origin: left; transform: scaleX(0); }
.ui-eras { position: absolute; left: 50%; transform: translateX(-50%); bottom: var(--foot); display: flex; gap: 6px;
  max-width: calc(100vw - 24px); }
.ui-eras button { white-space: nowrap; display: flex; align-items: center; gap: 8px; }
.ui-eras button i { width: 8px; height: 8px; transform: rotate(45deg); display: block; }
.ui-eras button[aria-current="true"] { background: rgba(92,62,28,.8); border-color: #ffd48a; }
.ui-map { position: absolute; left: var(--pad); top: var(--head); width: 104px; height: 104px; filter: drop-shadow(0 4px 12px rgba(20,10,0,.35)); }
.ui-map path { pointer-events: auto; cursor: pointer; stroke: rgba(40,26,12,.7); stroke-width: 1; opacity: .6; transition: opacity .2s; }
.ui-map path:hover, .ui-map path.on { opacity: 1; }
.ui-hint { position: absolute; left: 50%; transform: translateX(-50%); bottom: calc(var(--foot) + 60px); text-align: center;
  text-shadow: 0 1px 8px rgba(30,14,2,.9); font-size: 13px; transition: opacity .6s; white-space: nowrap; }
.ui-hint kbd { font: 600 11px system-ui, sans-serif; border: 1px solid rgba(255,236,205,.6); border-radius: 3px; padding: 1px 5px; margin: 0 1px; }
.ui-hint.off { opacity: 0; }
.ui-stick, .ui-lift { display: none; }
@media (pointer: coarse) {
  .ui-stick { display: block; position: absolute; left: var(--pad); bottom: calc(var(--foot) + 8px); width: 118px; height: 118px;
    border-radius: 50%; border: 1px solid rgba(255,232,196,.45); background: rgba(30,21,12,.3); pointer-events: auto; touch-action: none; }
  .ui-stick i { position: absolute; left: 37px; top: 37px; width: 44px; height: 44px; border-radius: 50%; background: rgba(255,236,205,.75); }
  .ui-lift { display: grid; gap: 8px; position: absolute; right: max(14px, env(safe-area-inset-right)); bottom: calc(var(--foot) + 8px); }
  .ui-lift button { width: 56px; height: 52px; padding: 0; touch-action: none; user-select: none; -webkit-user-select: none; }
  .ui-eras { top: calc(var(--head) + 52px); bottom: auto; flex-wrap: wrap; justify-content: flex-end; left: auto; transform: none;
    right: max(14px, env(safe-area-inset-right)); max-width: min(340px, calc(100vw - 118px)); }
  .ui-eras button { padding: 7px 9px; min-height: 36px; font-size: 12px; }
  .ui-map { width: 82px; height: 82px; }
  .ui-hint { bottom: calc(var(--foot) + 140px); font-size: 12px; }
}
@media (pointer: coarse) and (orientation: landscape) {
  .ui-eras { top: var(--head); right: 150px; max-width: calc(100vw - 260px); }
  .ui-eras button { min-height: 34px; }
  .ui-top span { display: none; }
}
@media (max-width: 640px) and (pointer: fine) {
  .ui-eras { flex-wrap: wrap; justify-content: center; width: 100%; }
  .ui-hint { display: none; }
}
`;

const ICON = {
  sound: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM16.5 9a4 4 0 0 1 0 6M19 6.5a8 8 0 0 1 0 11"/></svg>',
  mute: '<svg viewBox="0 0 24 24"><path d="M4 9h4l5-4v14l-5-4H4zM17 9.5l5 5M22 9.5l-5 5"/></svg>',
  close: '<svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  play: '<svg viewBox="0 0 24 24"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>',
};

export function createUI({ onPlay, onFly, onJump, onMute, stick, lift }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);

  const el = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };
  const root = el('<div class="ui"></div>');
  document.body.appendChild(root);

  const title = el(`<div>
    <div class="ui-scrim"></div>
    <div class="ui-title">
      <h1 class="serif">era world</h1>
      <p class="serif">The whole story of humanity on one disc in the sky, clockwise from the stone age to the future.</p>
      <div class="row"><button class="primary" data-a="play">▶&nbsp; watch the film</button><button data-a="fly">fly around yourself</button></div>
    </div></div>`);
  const top = el(`<div class="ui-top">
    <button data-a="play" data-for="fly" title="watch the film">${ICON.play}<span>film</span></button>
    <button data-a="sound" aria-label="sound on or off">${ICON.sound}</button>
    <button data-a="fly" data-for="film" title="skip to free flight" aria-label="close the film">${ICON.close}</button></div>`);
  const caption = el('<div class="ui-caption"><b class="serif"></b><span><i></i><em style="font-style:normal"></em></span></div>');
  const progress = el('<div class="ui-progress"><i></i></div>');
  const eras = el(`<nav class="ui-eras" aria-label="jump to an era">${ERAS.map((e) => `<button data-era="${e.id}"><i style="background:${e.color}"></i>${e.name}</button>`).join('')}<button data-era="hero">whole disc</button></nav>`);

  // the disc seen from above: six wedges clockwise from the top, and a marker for you
  const P = (deg, r) => `${(50 + Math.sin(deg * DEG) * r).toFixed(2)} ${(50 - Math.cos(deg * DEG) * r).toFixed(2)}`;
  const map = el(`<svg class="ui-map" viewBox="0 0 100 100" aria-hidden="true">
    ${ERAS.map((e, i) => `<path data-era="${e.id}" fill="${e.color}" d="M50 50L${P(i * 60, 40)}A40 40 0 0 1 ${P(i * 60 + 60, 40)}Z"><title>${e.name}</title></path>`).join('')}
    <circle cx="50" cy="50" r="40" fill="none" stroke="#fff3de" stroke-width="1.6" style="pointer-events:none"/>
    <g class="you" style="pointer-events:none"><path d="M0 -8L5 5L0 2L-5 5Z" fill="#fff" stroke="#2a1a08" stroke-width="1.4" style="opacity:1"/></g></svg>`);
  const you = map.querySelector('.you');

  const coarse = matchMedia('(pointer: coarse)').matches;
  const hint = el(coarse
    ? '<div class="ui-hint">drag to look · left stick to fly · ▲ ▼ for height</div>'
    : '<div class="ui-hint">click to look around · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>space</kbd> up · <kbd>Q</kbd> down · <kbd>shift</kbd> faster · <kbd>1</kbd>–<kbd>6</kbd> eras · <kbd>esc</kbd> release</div>');
  const joy = el('<div class="ui-stick"><i></i></div>');
  const updown = el('<div class="ui-lift"><button data-lift="up" aria-label="up">▲</button><button data-lift="down" aria-label="down">▼</button><button data-lift="fast" aria-label="faster">»</button></div>');
  root.append(title, caption, progress, map, eras, hint, joy, updown, top);

  root.addEventListener('click', (e) => {
    const hit = e.target.closest('[data-a], [data-era]');
    if (!hit) return;
    if (hit.dataset.era) onJump(hit.dataset.era);
    else if (hit.dataset.a === 'play') onPlay();
    else if (hit.dataset.a === 'fly') onFly();
    else if (hit.dataset.a === 'sound') onMute();
    hit.blur?.();
  });

  // thumb stick
  const knob = joy.firstElementChild;
  let pointer = null;
  const move = (e) => {
    const r = joy.getBoundingClientRect();
    let x = (e.clientX - r.left - r.width / 2) / (r.width * 0.38);
    let y = (e.clientY - r.top - r.height / 2) / (r.height * 0.38);
    const l = Math.hypot(x, y);
    if (l > 1) { x /= l; y /= l; }
    stick.x = x;
    stick.y = y;
    knob.style.transform = `translate(${x * 38}px, ${y * 38}px)`;
  };
  const release = (e) => {
    if (e.pointerId !== pointer) return;
    pointer = null;
    stick.x = stick.y = 0;
    knob.style.transform = '';
  };
  joy.addEventListener('pointerdown', (e) => { pointer = e.pointerId; joy.setPointerCapture(e.pointerId); move(e); });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === pointer) move(e); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) joy.addEventListener(t, release);
  for (const b of updown.children) {
    const key = b.dataset.lift;
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); lift[key] = true; });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { lift[key] = false; });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  let shownEra = null, hintTimer = 0;
  const fly = [eras, map, hint, joy, updown];

  return {
    root,
    show(mode) {
      title.hidden = mode !== 'title';
      top.hidden = mode === 'none';
      for (const b of top.querySelectorAll('[data-for]')) b.hidden = b.dataset.for !== mode;
      caption.hidden = progress.hidden = mode !== 'film';
      // (the map is an SVG, which ignores the .hidden property but not the attribute)
      for (const n of fly) n.toggleAttribute('hidden', mode !== 'fly');
      root.hidden = mode === 'none';
      if (mode === 'fly') {
        hint.classList.remove('off');
        clearTimeout(hintTimer);
        hintTimer = setTimeout(() => hint.classList.add('off'), 9000);
      }
      shownEra = null;
      caption.classList.remove('on');
    },
    /** Film caption: era index, or -1 for none. */
    caption(i) {
      if (i === shownEra) return;
      shownEra = i;
      if (i < 0) { caption.classList.remove('on'); return; }
      const e = ERAS[i];
      caption.classList.remove('on');
      void caption.offsetWidth;
      caption.querySelector('b').textContent = e.name;
      caption.querySelector('em').textContent = e.when;
      caption.querySelector('i').style.background = e.color;
      caption.classList.add('on');
    },
    progress(k) { progress.firstElementChild.style.transform = `scaleX(${k})`; },
    /** Free-flight map and the highlighted era. */
    where(position, target) {
      const r = Math.hypot(position[0], position[2]);
      const k = (Math.min(r, R * 1.25) / R) * 40;
      const b = bearing(position[0], position[2]);
      const head = bearing(target[0] - position[0], target[2] - position[2]);
      you.setAttribute('transform', `translate(${50 + Math.sin(b * DEG) * k} ${50 - Math.cos(b * DEG) * k}) rotate(${head})`);
      const over = r < R * 1.02 && position[1] < 420 ? Math.floor((((b % 360) + 360) % 360) / 60) : -1;
      for (const n of eras.children) n.setAttribute('aria-current', String(over >= 0 && n.dataset.era === ERAS[over].id));
      map.querySelectorAll('path[data-era]').forEach((n, i) => n.classList.toggle('on', i === over));
    },
    muted(m) { top.querySelector('[data-a="sound"]').innerHTML = m ? ICON.mute : ICON.sound; },
    locked(on) {
      if (on) { clearTimeout(hintTimer); hintTimer = setTimeout(() => hint.classList.add('off'), 3500); }
    },
  };
}
