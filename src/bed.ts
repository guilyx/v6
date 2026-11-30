// A quiet, slightly muffled chiptune bed under the narration: 25% pulse arpeggio, triangle bass,
// a hat. Am, F, C, G at 80 bpm. Synthesized, so it costs nothing to download.

let ctx: AudioContext | null = null;
let out: GainNode | null = null;
let timer = 0;
let next = 0;
let step = 0;

const STEP = 60 / 80 / 4;
const midi = (n: number) => 440 * Math.pow(2, (n - 69) / 12);
const CHORDS = [
  [57, 60, 64, 69, 72],
  [53, 57, 60, 65, 69],
  [55, 60, 64, 67, 72],
  [55, 59, 62, 67, 71],
];
const BASS = [45, 41, 48, 43];
const ARP = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 4, 3, 2, 1, 2, 3];

function note(f: number, at: number, dur: number, vol: number, wave: OscillatorType | PeriodicWave): void {
  if (!ctx || !out) return;
  const o = ctx.createOscillator();
  if (typeof wave === "string") o.type = wave as OscillatorType;
  else o.setPeriodicWave(wave);
  o.frequency.value = f;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(vol, at + 0.006);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

let pulse: PeriodicWave | null = null;
function schedule(): void {
  if (!ctx) return;
  if (!pulse) {
    const n = 24;
    const im = new Float32Array(n);
    for (let k = 1; k < n; k++) im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25);
    pulse = ctx.createPeriodicWave(new Float32Array(n), im);
  }
  while (next < ctx.currentTime + 0.15) {
    const bar = Math.floor(step / 16) % 4;
    const s = step % 16;
    note(midi(CHORDS[bar][ARP[s]]), next, STEP * 0.9, 0.05, pulse);
    if (s % 2 === 0) note(midi(BASS[bar] + (s % 4 === 2 ? 12 : 0)), next, STEP * 1.8, 0.12, "triangle");
    next += STEP;
    step++;
  }
}

export function startBed(): void {
  if (!ctx) {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    out = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1500;
    out.gain.value = 0;
    out.connect(lp).connect(ctx.destination);
  }
  void ctx.resume();
  out!.gain.cancelScheduledValues(ctx.currentTime);
  out!.gain.setTargetAtTime(0.32, ctx.currentTime, 0.8);
  if (!timer) {
    next = ctx.currentTime + 0.1;
    timer = window.setInterval(schedule, 50);
  }
}

export function stopBed(): void {
  if (!ctx || !out) return;
  out.gain.setTargetAtTime(0, ctx.currentTime, 0.25);
  clearInterval(timer);
  timer = 0;
}
