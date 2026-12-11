// Every sound is made here, out of oscillators and noise. The same code runs live (AudioContext) and offline
// (OfflineAudioContext) so the film is recorded with exactly the page's own sound.
import { Rng, clamp, smooth } from '../core/math.js';
import { eraWeights } from '../world/layout.js';

const LAYERS = ['wind', 'birds', 'drums', 'fire', 'market', 'bells', 'mill', 'steam', 'traffic', 'hum'];
// what each slice of the disc sounds like, in era order
const ERA_MIX = [
  { drums: 0.9, fire: 1, birds: 0.5, wind: 0.35 },
  { market: 1, birds: 0.35, wind: 0.3 },
  { bells: 1, mill: 1, birds: 0.45, market: 0.15, wind: 0.2 },
  { steam: 1, wind: 0.15 },
  { traffic: 1, birds: 0.1, wind: 0.2 },
  { hum: 1, birds: 0.35, wind: 0.25 },
];

const W = new Float32Array(6);
/** Layer levels for a camera at `position` looking at `target`. High up there is only wind, birds and a hint of life. */
export function mixAt(position, target) {
  const x = position[0] + (target[0] - position[0]) * 0.4;
  const z = position[2] + (target[2] - position[2]) * 0.4;
  const near = 1 - smooth(170, 620, position[1]);
  eraWeights(x, z, W);
  const mix = Object.fromEntries(LAYERS.map((k) => [k, 0]));
  // sharpen so one era leads and the border is a short crossfade
  let sum = 0;
  const w = Array.from(W, (v) => v * v * v);
  for (const v of w) sum += v;
  w.forEach((v, i) => {
    for (const [layer, level] of Object.entries(ERA_MIX[i])) mix[layer] += (level * v) / (sum || 1) * near;
  });
  mix.wind = clamp(mix.wind + (1 - near) * 0.95);
  mix.birds = clamp(mix.birds + (1 - near) * 0.22);
  mix.hum += (1 - near) * 0.16 * smooth(0, 1, (position[1] - 300) / 600);
  return mix;
}

export function createSoundscape(ctx, { seed = 7 } = {}) {
  const rng = new Rng(seed);
  const rate = ctx.sampleRate;

  const master = ctx.createGain();
  master.gain.value = 0.85;
  const squeeze = ctx.createDynamicsCompressor();
  squeeze.threshold.value = -16;
  squeeze.ratio.value = 3.5;
  squeeze.attack.value = 0.008;
  squeeze.release.value = 0.28;
  master.connect(squeeze).connect(ctx.destination);

  // one shared outdoor reverb, built from decaying noise
  const impulse = ctx.createBuffer(2, Math.floor(rate * 2.4), rate);
  for (let c = 0; c < 2; c++) {
    const d = impulse.getChannelData(c);
    let low = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      low += (rng.next() * 2 - 1 - low) * (0.55 - t * 0.4);
      d[i] = low * Math.pow(1 - t, 2.6);
    }
  }
  const reverb = ctx.createConvolver();
  reverb.buffer = impulse;
  const wet = ctx.createGain();
  wet.gain.value = 0.55;
  reverb.connect(wet).connect(master);

  const bus = {};
  const send = { wind: 0.1, birds: 0.5, drums: 0.35, fire: 0.1, market: 0.4, bells: 0.75, mill: 0.2, steam: 0.35, traffic: 0.2, hum: 0.6 };
  for (const name of LAYERS) {
    const g = ctx.createGain();
    g.gain.value = 0;
    g.connect(master);
    const s = ctx.createGain();
    s.gain.value = send[name];
    g.connect(s).connect(reverb);
    bus[name] = g;
  }

  const noiseBuffer = (kind, seconds) => {
    const buf = ctx.createBuffer(1, Math.floor(rate * seconds), rate);
    const d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0, brown = 0;
    for (let i = 0; i < d.length; i++) {
      const white = rng.next() * 2 - 1;
      if (kind === 'white') d[i] = white;
      else if (kind === 'pink') {
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        d[i] = (b0 + b1 + b2 + white * 0.1848) * 0.18;
      } else {
        brown = (brown + white * 0.02) / 1.02;
        d[i] = brown * 3.2;
      }
    }
    // fade the loop point
    const n = Math.floor(rate * 0.05);
    for (let i = 0; i < n; i++) { const k = i / n; d[i] = d[i] * k + d[d.length - n + i] * (1 - k); }
    return buf;
  };
  const white = noiseBuffer('white', 2.3);
  const pink = noiseBuffer('pink', 5.1);
  const brown = noiseBuffer('brown', 4.7);

  const filter = (type, frequency, Q = 0.7) => {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    f.Q.value = Q;
    return f;
  };
  const gain = (value) => { const g = ctx.createGain(); g.gain.value = value; return g; };
  const bed = (buffer, nodes, level, to, offset = 0) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;
    let last = src;
    for (const node of nodes) last = last.connect(node);
    const g = gain(level);
    last.connect(g).connect(to);
    src.start(0, offset % buffer.duration);
    return g;
  };
  const lfo = (frequency, depth, param) => {
    const o = ctx.createOscillator();
    o.frequency.value = frequency;
    const g = gain(depth);
    o.connect(g).connect(param);
    o.start(0);
  };

  // ---------------- continuous beds
  {
    const f = filter('bandpass', 420, 0.8);
    lfo(0.071, 190, f.frequency);
    const g = bed(pink, [f], 0.55, bus.wind);
    lfo(0.133, 0.22, g.gain);
    bed(white, [filter('highpass', 3800), filter('lowpass', 9000)], 0.014, bus.wind, 0.7);
    bed(brown, [filter('lowpass', 150)], 0.18, bus.wind, 1.9);
  }
  bed(brown, [filter('lowpass', 210)], 0.2, bus.fire, 0.4);
  {
    const a = bed(pink, [filter('bandpass', 520, 1.6)], 0.2, bus.market, 1.1);
    lfo(0.9, 0.07, a.gain);
    const b = bed(pink, [filter('bandpass', 1250, 2.2)], 0.09, bus.market, 3.2);
    lfo(1.37, 0.04, b.gain);
    bed(white, [filter('bandpass', 5200, 0.9)], 0.008, bus.market);
  }
  {
    const f = filter('bandpass', 290, 1.8);
    lfo(0.82, 110, f.frequency);
    const g = bed(pink, [f], 0.34, bus.mill, 2.4);
    lfo(0.82, 0.3, g.gain);
  }
  bed(brown, [filter('lowpass', 130)], 0.5, bus.steam, 2.9);
  bed(white, [filter('bandpass', 2600, 0.5)], 0.012, bus.steam, 0.3);
  bed(brown, [filter('lowpass', 360)], 0.55, bus.traffic, 0.9);
  bed(pink, [filter('bandpass', 880, 0.6)], 0.12, bus.traffic, 2.1);
  {
    const soft = filter('lowpass', 1100);
    soft.connect(bus.hum);
    for (const [f, level, beat] of [[110, 0.11, 0.09], [110.6, 0.09, 0.07], [164.9, 0.07, 0.11], [220.5, 0.05, 0.13], [329.8, 0.025, 0.17], [440.9, 0.012, 0.21]]) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = gain(level);
      lfo(beat, level * 0.45, g.gain);
      o.connect(g).connect(soft);
      o.start(0);
    }
    bed(pink, [filter('bandpass', 1900, 5)], 0.03, bus.hum, 4.0);
  }

  // ---------------- one-shot voices
  /** attack up to `peak`, then fall away over `length` */
  const envelope = (t, peak, attack, length, to, pan = 0) => {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + length);
    if (pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = clamp(pan, -1, 1);
      g.connect(p).connect(to);
    } else g.connect(to);
    return g;
  };
  const tone = (t, type, frequency, dest, length, { end = null, glide = length } = {}) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(frequency, t);
    if (end) o.frequency.exponentialRampToValueAtTime(end, t + glide);
    o.connect(dest);
    o.start(t);
    o.stop(t + length + 0.05);
    return o;
  };
  const burst = (t, buffer, dest, length) => {
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.loop = true;
    s.connect(dest);
    s.start(t, rng.range(0, buffer.duration - 0.1));
    s.stop(t + length + 0.05);
    return s;
  };

  const chirp = (t) => {
    const base = rng.range(2300, 4900), pan = rng.range(-0.85, 0.85), notes = rng.int(2, 5);
    const level = rng.range(0.025, 0.085);
    let at = t;
    for (let i = 0; i < notes; i++) {
      const len = rng.range(0.04, 0.12);
      const f = base * rng.range(0.85, 1.18);
      tone(at, 'sine', f, envelope(at, level, 0.01, len, bus.birds, pan), len + 0.02, { end: f * rng.range(0.72, 1.4), glide: len });
      at += len + rng.range(0.02, 0.07);
    }
  };
  let beat = 0;
  const DRUM = [1, 0, 0, 2, 1, 0, 2, 0, 1, 1, 0, 2, 1, 0, 2, 2];
  const drum = (t) => {
    const hit = DRUM[beat++ % DRUM.length];
    if (hit === 1) {
      const accent = beat % 8 === 1 ? 1 : 0.7;
      tone(t, 'sine', 108, envelope(t, 0.75 * accent, 0.004, 0.42, bus.drums, -0.1), 0.45, { end: 52, glide: 0.2 });
      const f = filter('lowpass', 420);
      f.connect(envelope(t, 0.35 * accent, 0.002, 0.09, bus.drums, -0.1));
      burst(t, white, f, 0.1);
    } else if (hit === 2) {
      const f = filter('bandpass', rng.range(1300, 1750), 3.5);
      f.connect(envelope(t, 0.3, 0.002, 0.07, bus.drums, 0.25));
      burst(t, white, f, 0.08);
      tone(t, 'triangle', 235, envelope(t, 0.18, 0.003, 0.12, bus.drums, 0.25), 0.13, { end: 180 });
    }
  };
  const crackle = (t) => {
    const len = rng.range(0.004, 0.025);
    const f = filter('bandpass', rng.range(1100, 5200), rng.range(1, 5));
    f.connect(envelope(t, rng.range(0.1, 0.7) * (rng.chance(0.06) ? 2 : 1), 0.001, len, bus.fire, rng.range(-0.4, 0.4)));
    burst(t, white, f, len);
  };
  /** A syllable from a distant voice: a buzzy source through two formants. */
  const babble = (t) => {
    const f0 = rng.range(105, 250), len = rng.range(0.08, 0.22);
    const out = envelope(t, rng.range(0.07, 0.2), 0.03, len, bus.market, rng.range(-0.9, 0.9));
    const a = filter('bandpass', rng.range(320, 780), 7), b = filter('bandpass', rng.range(950, 2100), 9);
    a.connect(out);
    b.connect(out);
    const o = tone(t, 'sawtooth', f0, a, len + 0.04, { end: f0 * rng.range(0.82, 1.2) });
    o.connect(b);
  };
  const knock = (t) => {
    const f = rng.range(280, 520);
    tone(t, 'triangle', f, envelope(t, rng.range(0.07, 0.16), 0.002, 0.09, bus.market, rng.range(-0.7, 0.7)), 0.1, { end: f * 0.6 });
  };
  const PENTA = [293.66, 329.63, 392, 440, 523.25, 587.33, 659.25];
  let lyreAt = 2;
  const lyre = (t) => {
    lyreAt = clamp(lyreAt + rng.int(-2, 2), 0, PENTA.length - 1);
    const f = PENTA[lyreAt];
    tone(t, 'triangle', f, envelope(t, 0.15, 0.004, 0.85, bus.market, 0.35), 0.9);
    tone(t, 'sine', f * 3.01, envelope(t, 0.035, 0.003, 0.3, bus.market, 0.35), 0.32);
  };
  let toll = 0;
  const bell = (t) => {
    const f = [392, 329.63, 440, 293.66][toll % 4] * (toll % 8 > 5 ? 0.5 : 1);
    toll++;
    const pan = toll % 2 ? -0.25 : 0.2;
    for (const [ratio, level, length] of [[0.5, 0.07, 3.8], [1, 0.14, 2.9], [1.19, 0.07, 2.2], [1.5, 0.045, 1.8], [2, 0.08, 1.5], [2.52, 0.04, 1.0], [3.01, 0.028, 0.75], [4.17, 0.016, 0.45]]) {
      tone(t, 'sine', f * ratio * rng.range(0.998, 1.002), envelope(t, level, 0.003, length, bus.bells, pan), length);
    }
  };
  const creak = (t) => {
    const f = filter('bandpass', rng.range(420, 640), 9);
    f.connect(envelope(t, rng.range(0.2, 0.34), 0.08, 0.28, bus.mill, 0.45));
    tone(t, 'sawtooth', rng.range(62, 84), f, 0.4, { end: rng.range(70, 96) });
  };
  let stroke = 0;
  const chuff = (t) => {
    const accent = stroke++ % 4 === 0;
    const f = filter('bandpass', accent ? 850 : 1250, 0.9);
    f.connect(envelope(t, accent ? 0.5 : 0.27, 0.012, accent ? 0.19 : 0.13, bus.steam, -0.3 + 0.1 * Math.sin(t * 0.4)));
    burst(t, white, f, 0.22);
  };
  const whistle = (t) => {
    const soft = filter('lowpass', 2100);
    const g = ctx.createGain();
    const len = rng.range(0.9, 1.7);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.085, t + 0.14);
    g.gain.setValueAtTime(0.085, t + len);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len + 0.5);
    soft.connect(g).connect(bus.steam);
    const root = rng.pick([415, 466, 370]);
    for (const k of [1, 1.26, 1.5]) tone(t, 'square', root * k * 0.96, soft, len + 0.55, { end: root * k, glide: 0.22 });
    const hiss = filter('bandpass', 2400, 1.2);
    hiss.connect(envelope(t, 0.09, 0.08, len, bus.steam));
    burst(t, white, hiss, len + 0.1);
  };
  const clank = (t) => {
    const pan = rng.range(-0.8, 0.8);
    for (const [f, level] of [[1210, 0.06], [1987, 0.045], [3310, 0.025]]) tone(t, 'sine', f * rng.range(0.94, 1.06), envelope(t, level, 0.002, 0.3, bus.steam, pan), 0.32);
  };
  const passby = (t) => {
    const len = rng.range(1.2, 2.3), dir = rng.sign();
    const f = filter('bandpass', 420, 1.1);
    f.frequency.setValueAtTime(420, t);
    f.frequency.linearRampToValueAtTime(rng.range(900, 1500), t + len * 0.5);
    f.frequency.linearRampToValueAtTime(330, t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(rng.range(0.13, 0.32), t + len * 0.5);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(-dir * 0.8, t);
    p.pan.linearRampToValueAtTime(dir * 0.8, t + len);
    f.connect(g).connect(p).connect(bus.traffic);
    burst(t, pink, f, len);
  };
  const horn = (t) => {
    const soft = filter('lowpass', 1100);
    soft.connect(envelope(t, 0.045, 0.02, rng.range(0.25, 0.55), bus.traffic, rng.range(-0.7, 0.7)));
    tone(t, 'square', 349, soft, 0.6);
    tone(t, 'square', 440, soft, 0.6);
  };
  const CHIME = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.5];
  const chime = (t) => {
    const f = rng.pick(CHIME), pan = rng.range(-0.7, 0.7);
    tone(t, 'sine', f, envelope(t, 0.06, 0.04, 2.4, bus.hum, pan), 2.5);
    tone(t, 'sine', f * 2.003, envelope(t, 0.015, 0.03, 1.3, bus.hum, pan), 1.4);
  };
  const glide = (t) => {
    const len = rng.range(1.6, 2.6), dir = rng.sign();
    const f = filter('bandpass', 300, 4);
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(rng.range(1400, 2300), t + len);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.22, t + len * 0.6);
    g.gain.linearRampToValueAtTime(0.0001, t + len);
    const p = ctx.createStereoPanner();
    p.pan.setValueAtTime(-dir * 0.7, t);
    p.pan.linearRampToValueAtTime(dir * 0.7, t + len);
    f.connect(g).connect(p).connect(bus.hum);
    burst(t, pink, f, len);
  };

  const voices = [
    ['birds', chirp, () => rng.range(0.28, 1.5)],
    ['drums', drum, () => 0.155],
    ['fire', crackle, () => rng.range(0.018, 0.16)],
    ['market', babble, () => rng.range(0.03, 0.13)],
    ['market', knock, () => rng.range(0.4, 1.4)],
    ['market', lyre, () => rng.pick([0.31, 0.31, 0.62, 0.93])],
    ['bells', bell, () => 1.12],
    ['mill', creak, () => 1.22],
    ['steam', chuff, () => 0.235],
    ['steam', whistle, () => rng.range(3.6, 5.5)],
    ['steam', clank, () => rng.range(0.7, 2.1)],
    ['traffic', passby, () => rng.range(0.28, 0.9)],
    ['traffic', horn, () => rng.range(3, 7)],
    ['hum', chime, () => rng.range(0.6, 1.5)],
    ['hum', glide, () => rng.range(1.9, 3.8)],
  ].map(([layer, fire, gap]) => ({ layer, fire, gap, next: 0 }));

  const level = Object.fromEntries(LAYERS.map((k) => [k, 0]));

  return {
    master,
    /** Move every layer toward `mix` starting at time t. */
    automate(t, mix, ease = 0.35) {
      for (const name of LAYERS) {
        level[name] = mix[name] ?? 0;
        bus[name].gain.setTargetAtTime(level[name], t, ease);
      }
    },
    /** Create the one-shot sounds that start in [from, to). */
    schedule(from, to) {
      for (const v of voices) {
        if (v.next < from - 0.5) v.next = from + rng.range(0, 0.25);
        while (v.next < to) {
          if (level[v.layer] > 0.06 && v.next >= ctx.currentTime) v.fire(v.next);
          else if (v.fire === drum) beat++;
          v.next += v.gap();
        }
      }
    },
    setVolume(v, t = ctx.currentTime) { master.gain.setTargetAtTime(v * 0.85, t, 0.12); },
  };
}

/** Sound for the page: starts on the first user gesture. */
export function createLiveSound() {
  let ctx = null, scape = null, muted = false, lastAutomate = 0;
  return {
    get muted() { return muted; },
    start() {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC({ latencyHint: 'playback' });
        scape = createSoundscape(ctx);
      }
      if (ctx.state === 'suspended' && !document.hidden) ctx.resume();
    },
    setMuted(m) {
      muted = m;
      if (!m) this.start();
      scape?.setVolume(m ? 0 : 1);
    },
    update(position, target) {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;
      if (now - lastAutomate > 0.08) {
        lastAutomate = now;
        scape.automate(now, mixAt(position, target));
      }
      scape.schedule(now + 0.02, now + 0.3);
    },
    suspend() { ctx?.suspend(); },
    resume() { if (ctx && !muted) ctx.resume(); },
  };
}

/** The film's soundtrack, rendered faster than real time. `cameraAt(t)` gives { position, target }. */
export async function renderSoundtrack(duration, cameraAt, sampleRate = 48000) {
  const ctx = new OfflineAudioContext(2, Math.ceil(duration * sampleRate), sampleRate);
  const scape = createSoundscape(ctx);
  for (let i = 0; i * 0.1 < duration; i++) {
    const t = i * 0.1;
    const c = cameraAt(t);
    scape.automate(t, mixAt(c.position, c.target));
    scape.schedule(t, Math.min(duration, t + 0.1));
  }
  scape.master.gain.setValueAtTime(0.0001, 0);
  scape.master.gain.linearRampToValueAtTime(0.85, 0.7);
  scape.master.gain.setValueAtTime(0.85, duration - 1.8);
  scape.master.gain.linearRampToValueAtTime(0.0001, duration - 0.05);
  return ctx.startRendering();
}

/** 16-bit WAV bytes from an AudioBuffer. */
export function toWav(buffer) {
  const channels = buffer.numberOfChannels, n = buffer.length;
  const out = new DataView(new ArrayBuffer(44 + n * channels * 2));
  const text = (at, s) => { for (let i = 0; i < s.length; i++) out.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF');
  out.setUint32(4, 36 + n * channels * 2, true);
  text(8, 'WAVEfmt ');
  out.setUint32(16, 16, true);
  out.setUint16(20, 1, true);
  out.setUint16(22, channels, true);
  out.setUint32(24, buffer.sampleRate, true);
  out.setUint32(28, buffer.sampleRate * channels * 2, true);
  out.setUint16(32, channels * 2, true);
  out.setUint16(34, 16, true);
  text(36, 'data');
  out.setUint32(40, n * channels * 2, true);
  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let at = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < channels; c++, at += 2) out.setInt16(at, clamp(data[c][i], -1, 1) * 32767, true);
  }
  return new Uint8Array(out.buffer);
}
