// Free flight: mouse look with pointer lock, WASD, up and down, shift for speed, and the same by touch.
// Jumping to an era swings round the disc instead of cutting through the mountain.
import { clamp, lerp, mod, easeInOut } from '../core/math.js';
import { R, heightAt, polar, bearing } from '../world/layout.js';

const KEYS = {
  KeyW: 'fwd', ArrowUp: 'fwd', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'up', KeyE: 'up', KeyQ: 'down', KeyC: 'down',
  ShiftLeft: 'fast', ShiftRight: 'fast',
};

export function createFreeFly({ canvas, onLock, onInput }) {
  const pos = [0, 100, -900];
  let yaw = Math.PI, pitch = -0.2, fov = 55, active = false;
  const vel = [0, 0, 0];
  const held = new Set();
  const stick = { x: 0, y: 0 };
  const lift = { up: false, down: false, fast: false };
  let jump = null;
  let drag = null;

  const clear = () => { held.clear(); stick.x = stick.y = 0; lift.up = lift.down = lift.fast = false; drag = null; };

  const turn = (dx, dy, k) => {
    yaw += dx * k;
    pitch = clamp(pitch - dy * k, -1.45, 1.2);
    jump = null;
    onInput?.();
  };

  window.addEventListener('keydown', (e) => {
    const k = KEYS[e.code];
    if (!k || !active || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'Space' && e.target instanceof HTMLButtonElement) e.target.blur();
    held.add(k);
    if (k !== 'fast') { jump = null; onInput?.(); }
    e.preventDefault();
  });
  window.addEventListener('keyup', (e) => { const k = KEYS[e.code]; if (k) held.delete(k); });
  window.addEventListener('blur', clear);
  document.addEventListener('visibilitychange', clear);

  document.addEventListener('pointerlockchange', () => onLock?.(document.pointerLockElement === canvas));
  document.addEventListener('mousemove', (e) => {
    if (active && document.pointerLockElement === canvas) turn(e.movementX, e.movementY, 0.0022);
  });
  canvas.addEventListener('click', (e) => {
    if (!active || e.pointerType === 'touch' || matchMedia('(pointer: coarse)').matches) return;
    if (document.pointerLockElement !== canvas) canvas.requestPointerLock?.()?.catch?.(() => {});
  });
  // drag to look (touch, or a mouse that is not locked)
  canvas.addEventListener('pointerdown', (e) => {
    if (!active || document.pointerLockElement === canvas || drag) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY };
    canvas.setPointerCapture?.(e.pointerId);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag || e.pointerId !== drag.id || document.pointerLockElement === canvas) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    drag.x = e.clientX;
    drag.y = e.clientY;
    turn(-dx, -dy, 0.0036);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (e) => { if (drag && e.pointerId === drag.id) drag = null; });
  }

  const forward = () => [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];

  function look(position, target) {
    pos[0] = position[0]; pos[1] = position[1]; pos[2] = position[2];
    const dx = target[0] - pos[0], dy = target[1] - pos[1], dz = target[2] - pos[2];
    yaw = Math.atan2(dx, -dz);
    pitch = Math.atan2(dy, Math.hypot(dx, dz));
  }

  /** Keep above the ground on the disc, above the clouds off it, and not lost in space. */
  function bound() {
    const r = Math.hypot(pos[0], pos[2]);
    const floor = r < R + 4 ? Math.max(heightAt(pos[0], pos[2]), 0) + 5 : -150;
    if (pos[1] < floor) { pos[1] = floor; vel[1] = Math.max(0, vel[1]); }
    pos[1] = Math.min(pos[1], 2600);
    if (r > 3600) { pos[0] *= 3600 / r; pos[2] *= 3600 / r; }
  }

  return {
    stick,
    lift,
    get active() { return active; },
    get jumping() { return !!jump; },
    setActive(on) {
      active = on;
      clear();
      if (!on && document.pointerLockElement === canvas) document.exitPointerLock();
    },
    /** Start from a camera pose. */
    from(position, target, lens = 55) {
      look(position, target);
      fov = lens;
      vel.fill(0);
      jump = null;
    },
    /** Glide to a named view. */
    jumpTo(view, seconds = 2.6) {
      const f = forward();
      const from = { position: [...pos], target: [pos[0] + f[0] * 300, pos[1] + f[1] * 300, pos[2] + f[2] * 300], fov };
      jump = { from, to: view, t: 0, seconds };
      vel.fill(0);
    },
    update(dt) {
      if (jump) {
        jump.t += dt / jump.seconds;
        const k = easeInOut(Math.min(1, jump.t));
        const arc = Math.sin(k * Math.PI);
        // interpolate round the disc: bearing the short way, radius, height
        const blend = (a, b, rise) => {
          const ra = Math.hypot(a[0], a[2]), rb = Math.hypot(b[0], b[2]);
          let ba = bearing(a[0], a[2]), bb = bearing(b[0], b[2]);
          if (ra < 1) ba = bb;
          if (rb < 1) bb = ba;
          const swing = mod(bb - ba + 180, 360) - 180;
          const [x, z] = polar(ba + swing * k, lerp(ra, rb, k));
          return [x, lerp(a[1], b[1], k) + rise, z];
        };
        const height = Math.min(240, Math.hypot(jump.to.position[0] - jump.from.position[0], jump.to.position[2] - jump.from.position[2]) * 0.2);
        look(blend(jump.from.position, jump.to.position, arc * height), blend(jump.from.target, jump.to.target, 0));
        fov = lerp(jump.from.fov, jump.to.fov, k);
        if (jump.t >= 1) jump = null;
        bound();
        return;
      }
      const axis = (plus, minus) => (held.has(plus) ? 1 : 0) - (held.has(minus) ? 1 : 0);
      const ahead = clamp(axis('fwd', 'back') - stick.y, -1, 1);
      const side = clamp(axis('right', 'left') + stick.x, -1, 1);
      const up = clamp(axis('up', 'down') + (lift.up ? 1 : 0) - (lift.down ? 1 : 0), -1, 1);
      const speed = clamp(30 + Math.max(0, pos[1]) * 0.3, 30, 340) * (held.has('fast') || lift.fast ? 3.2 : 1);
      const f = forward();
      const want = [
        (f[0] * ahead + Math.cos(yaw) * side) * speed,
        (f[1] * ahead + up * 0.75) * speed,
        (f[2] * ahead + Math.sin(yaw) * side) * speed,
      ];
      const ease = 1 - Math.exp(-dt * 5);
      for (let i = 0; i < 3; i++) {
        vel[i] += (want[i] - vel[i]) * ease;
        pos[i] += vel[i] * dt;
      }
      fov += (55 - fov) * (1 - Math.exp(-dt * (ahead || side || up ? 2 : 0)));
      bound();
    },
    get pose() {
      const f = forward();
      return { position: [...pos], target: [pos[0] + f[0] * 200, pos[1] + f[1] * 200, pos[2] + f[2] * 200], fov };
    },
  };
}
