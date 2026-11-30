// Every sound here is synthesized with WebAudio: square-wave blips, a noise crack, a room tone, and a small
// original chiptune loop (Am, F, C, G). Nothing plays until someone turns sound on.

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let musicBus: GainNode | null = null;
let roomBus: GainNode | null = null;
let enabled = false;
let musicTimer = 0;
let nextStep = 0;
let step = 0;
let roomNodes: AudioScheduledSourceNode[] = [];
let musicWanted = false;
const subs = new Set<(on: boolean) => void>();

try {
  enabled = localStorage.getItem("v6-sound") === "on";
} catch {
  /* private mode */
}

export function soundOn(): boolean {
  return enabled;
}

export function onSound(fn: (on: boolean) => void): void {
  subs.add(fn);
  fn(enabled);
}

function ensure(): AudioContext | null {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 3;
    master.connect(comp).connect(ctx.destination);
    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    // A short echo makes the arpeggio sound like it's playing in a room.
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.47;
    const fb = ctx.createGain();
    fb.gain.value = 0.28;
    const wet = ctx.createGain();
    wet.gain.value = 0.35;
    musicBus.connect(master);
    musicBus.connect(delay);
    delay.connect(fb).connect(delay);
    delay.connect(wet).connect(master);
    roomBus = ctx.createGain();
    roomBus.gain.value = 0;
    roomBus.connect(master);
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

export function setSound(on: boolean): void {
  enabled = on;
  try {
    localStorage.setItem("v6-sound", on ? "on" : "off");
  } catch {
    /* ignore */
  }
  const c = ensure();
  if (c && master) {
    master.gain.cancelScheduledValues(c.currentTime);
    master.gain.setTargetAtTime(on ? 0.9 : 0, c.currentTime, 0.08);
  }
  if (on) {
    startRoomTone();
    if (musicWanted) startMusic();
  } else {
    stopMusic();
  }
  subs.forEach((fn) => fn(on));
}

/** Call from a user gesture so the context is allowed to start. */
export function unlock(): void {
  if (enabled) {
    ensure();
    if (master && ctx) master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.05);
    startRoomTone();
  }
}

function tone(freq: number, at: number, dur: number, type: OscillatorType, vol: number, dest?: AudioNode, slideTo?: number): void {
  if (!ctx || !master) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, at + dur);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(dest ?? master);
  o.start(at);
  o.stop(at + dur + 0.02);
}

let noiseBuf: AudioBuffer | null = null;
function noise(): AudioBuffer | null {
  if (!ctx) return null;
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  return noiseBuf;
}

function burst(at: number, dur: number, vol: number, filter: BiquadFilterType, freq: number, q = 0.7, dest?: AudioNode): void {
  if (!ctx || !master) return;
  const b = noise();
  if (!b) return;
  const s = ctx.createBufferSource();
  s.buffer = b;
  const f = ctx.createBiquadFilter();
  f.type = filter;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(dest ?? master);
  s.start(at, Math.random());
  s.stop(at + dur + 0.02);
}

function live(): AudioContext | null {
  if (!enabled) return null;
  return ensure();
}

export const sfx = {
  cursor(): void {
    const c = live();
    if (!c) return;
    tone(1568, c.currentTime, 0.035, "square", 0.05);
  },
  select(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(784, t, 0.07, "square", 0.06);
    tone(1175, t + 0.06, 0.12, "square", 0.06);
  },
  back(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(880, t, 0.06, "square", 0.05);
    tone(587, t + 0.05, 0.1, "square", 0.05);
  },
  coin(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(988, t, 0.08, "square", 0.06);
    tone(1319, t + 0.08, 0.35, "square", 0.06);
  },
  chime(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(1318.5, t, 0.5, "sine", 0.07);
    tone(1760, t + 0.11, 0.7, "sine", 0.06);
  },
  buzz(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    for (let i = 0; i < 2; i++) {
      tone(150, t + i * 0.22, 0.14, "square", 0.035);
      burst(t + i * 0.22, 0.14, 0.03, "lowpass", 300);
    }
  },
  crack(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    burst(t, 0.09, 0.9, "highpass", 1800, 0.5);
    burst(t, 0.35, 0.35, "bandpass", 3600, 1.2);
    burst(t + 0.01, 0.5, 0.25, "lowpass", 500);
    tone(90, t, 0.25, "sine", 0.4, undefined, 40);
    for (let i = 0; i < 7; i++) {
      tone(3000 + Math.random() * 5000, t + 0.04 + Math.random() * 0.35, 0.12 + Math.random() * 0.2, "sine", 0.03);
    }
  },
  powerOn(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(60, t, 0.5, "sine", 0.35, undefined, 120);
    burst(t, 0.45, 0.18, "bandpass", 2400, 0.8);
    tone(220, t + 0.05, 0.6, "triangle", 0.05, undefined, 880);
  },
  static(): void {
    const c = live();
    if (!c) return;
    burst(c.currentTime, 0.32, 0.12, "highpass", 900, 0.4);
  },
  clunk(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    burst(t, 0.08, 0.35, "lowpass", 900);
    tone(110, t, 0.12, "sine", 0.3, undefined, 55);
    burst(t + 0.09, 0.05, 0.2, "bandpass", 2200, 2);
  },
  click(): void {
    const c = live();
    if (!c) return;
    burst(c.currentTime, 0.03, 0.25, "bandpass", 3000, 3);
  },
  whir(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(180, t, 0.5, "sawtooth", 0.025, undefined, 420);
    tone(240, t + 0.25, 0.4, "square", 0.015, undefined, 160);
  },
  drop(): void {
    const c = live();
    if (!c) return;
    const t = c.currentTime;
    tone(880, t, 0.9, "square", 0.04, undefined, 110);
  },
};

function startRoomTone(): void {
  const c = ctx;
  if (!c || !roomBus || roomNodes.length) return;
  const b = noise();
  if (!b) return;
  // An AC unit and a city twelve floors down: brown-ish noise, and a 50 Hz hum.
  const s = c.createBufferSource();
  s.buffer = b;
  s.loop = true;
  const f = c.createBiquadFilter();
  f.type = "lowpass";
  f.frequency.value = 260;
  const g = c.createGain();
  g.gain.value = 0.11;
  s.connect(f).connect(g).connect(roomBus);
  s.start();
  const hum = c.createOscillator();
  hum.frequency.value = 50;
  const hg = c.createGain();
  hg.gain.value = 0.012;
  hum.connect(hg).connect(roomBus);
  hum.start();
  roomNodes = [s, hum];
  roomBus.gain.setTargetAtTime(1, c.currentTime, 1.5);
}

// ── The loop. 92 bpm, sixteenth notes, four bars. ──
const BPM = 92;
const STEP = 60 / BPM / 4;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [
  [57, 60, 64, 69, 72], // Am
  [53, 57, 60, 65, 69], // F
  [55, 60, 64, 67, 72], // C
  [55, 59, 62, 67, 71], // G
];
const BASS = [45, 41, 48, 43];
const ARP = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3];
// A sparse lead over the second pass only, so the loop breathes.
const LEAD: Record<number, number> = { 64: 76, 70: 74, 72: 72, 80: 77, 86: 76, 88: 72, 96: 74, 102: 79, 104: 76, 112: 71, 118: 72, 120: 74 };

let pulse: PeriodicWave | null = null;
function pulseWave(c: AudioContext): PeriodicWave {
  if (pulse) return pulse;
  // 25% duty cycle, the thin square of the era.
  const n = 32;
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
  pulse = c.createPeriodicWave(re, im);
  return pulse;
}

function schedule(): void {
  const c = ctx;
  if (!c || !musicBus) return;
  while (nextStep < c.currentTime + 0.12) {
    const bar = Math.floor(step / 16) % 4;
    const s16 = step % 16;
    const chord = CHORDS[bar];
    const at = nextStep;
    // arpeggio
    const o = c.createOscillator();
    o.setPeriodicWave(pulseWave(c));
    o.frequency.value = midi(chord[ARP[s16]]);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0, at);
    g.gain.linearRampToValueAtTime(0.028, at + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, at + STEP * 0.95);
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 2600;
    o.connect(lp).connect(g).connect(musicBus);
    o.start(at);
    o.stop(at + STEP);
    // bass, eighth notes with an octave jump on the off-beat
    if (s16 % 2 === 0) {
      const n = BASS[bar] + (s16 % 4 === 2 ? 12 : 0);
      tone(midi(n), at, STEP * 1.7, "triangle", 0.09, musicBus);
    }
    // hats
    if (s16 % 4 === 2) burst(at, 0.04, 0.025, "highpass", 7000, 0.7, musicBus);
    if (s16 === 8) burst(at, 0.12, 0.04, "bandpass", 1800, 0.9, musicBus);
    // lead
    const leadStep = step % 128;
    if (LEAD[leadStep]) tone(midi(LEAD[leadStep]), at, STEP * 5, "square", 0.022, musicBus);
    nextStep += STEP;
    step++;
  }
}

export function wantMusic(on: boolean): void {
  musicWanted = on;
  if (on && enabled) startMusic();
  if (!on) stopMusic();
}

function startMusic(): void {
  const c = ensure();
  if (!c || !musicBus || musicTimer) return;
  nextStep = c.currentTime + 0.1;
  musicBus.gain.cancelScheduledValues(c.currentTime);
  musicBus.gain.setTargetAtTime(1, c.currentTime, 0.6);
  musicTimer = window.setInterval(schedule, 40);
  schedule();
}

function stopMusic(): void {
  if (musicTimer) {
    clearInterval(musicTimer);
    musicTimer = 0;
  }
  if (ctx && musicBus) musicBus.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
}

document.addEventListener("visibilitychange", () => {
  if (!ctx) return;
  if (document.hidden) void ctx.suspend();
  else if (enabled) void ctx.resume();
});
