"""Render the story's narration and its score. The voice is Kokoro, an open TTS model run locally (no
provider, no key); the score (rain, a low drone, two pads, a hit at the last act) is synthesized here with numpy.

pip install kokoro-onnx soundfile numpy, and ffmpeg (with rubberband not needed).
Model files from the kokoro-onnx releases: kokoro-v1.0.int8.onnx and voices-v1.0.bin, in one folder.
Reads scripts/story.json; writes src/assets/story/narration.mp3 (what the page plays) and src/story.json (the
timings the shots are cut to, and the subtitles).
Usage: python3 scripts/narrate.py <model-dir> [voice]
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

model_dir = sys.argv[1]
spec = json.load(open("scripts/story.json", encoding="utf-8"))
voice = sys.argv[2] if len(sys.argv) > 2 else spec["voice"]
k = Kokoro(os.path.join(model_dir, "kokoro-v1.0.int8.onnx"), os.path.join(model_dir, "voices-v1.0.bin"))
lang = "en-gb" if voice.startswith("b") else "en-us"
rng = np.random.default_rng(7)

# ---------- the voice: one take per line, with the pause written after it ----------
VSR = 24000
lead = 3.5  # rain and drone alone before the first word
clips, lines, t = [], [], lead
for ln in spec["lines"]:
    a, _ = k.create(ln["say"], voice=voice, speed=spec["speed"], lang=lang)
    a = np.trim_zeros(a.astype(np.float32), "fb")
    d = len(a) / VSR
    lines.append({"act": ln["act"], "shot": ln["shot"], "sub": ln["sub"], "start": round(t, 2), "end": round(t + d, 2)})
    clips.append((t, a))
    t += d + ln["pause"]
    print(f"{t:6.1f}s  {ln['sub'][:60]}")
total = t + 2.5
vox = np.zeros(int(total * VSR) + VSR, np.float32)
for st, a in clips:
    i = int(st * VSR)
    vox[i : i + len(a)] += a
tmp = tempfile.mkdtemp()
sf.write(f"{tmp}/voice.wav", vox, VSR)

# ---------- the score: rain, a drone, two chords, a hit. Synth layers at 8 kHz, rain at 44.1 kHz ----------
SR, LSR = 44100, 8000
N, n = int(total * SR), int(total * LSR)
tl = np.arange(n) / LSR
ts = {ln["act"]: ln["start"] for ln in reversed(lines)}  # first start of each act
T_MAN, T_NIGHT, T_REVEAL = ts["legend"], ts["night"], ts["end"]
T_LAST = lines[-1]["start"]


def ramp(t, a, b):  # 0 before a, 1 after b, smooth between
    x = np.clip((t - a) / max(b - a, 1e-3), 0, 1)
    return x * x * (3 - 2 * x)


def smooth_noise(n, sr, hz, rng):  # slow random curve in [-1, 1]
    k = max(2, int(n / sr * hz) + 2)
    pts = rng.uniform(-1, 1, k)
    return np.interp(np.linspace(0, k - 1, n), np.arange(k), pts)


def fft_filter(x, sr, gain_fn):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / sr)
    return np.fft.irfft(X * gain_fn(f), len(x))


def saw(f0, t, cutoff, nh=28, phase=0.0):
    y = np.zeros_like(t)
    for h in range(1, nh + 1):
        if h * f0 > LSR / 2 - 200:
            break
        y += np.sin(2 * np.pi * h * f0 * t + phase * h) / h * np.exp(-(h * f0) / cutoff)
    return y


def tone(f0, t, nh=4):
    return sum(np.sin(2 * np.pi * h * f0 * t) / (h * h) for h in range(1, nh + 1))


L = np.zeros(n)
R = np.zeros(n)
# drone: D1 / A1 / D2, detuned left and right, a filter that breathes
cut = 260 + 140 * np.sin(2 * np.pi * tl / 23) + 220 * ramp(tl, T_MAN, T_MAN + 6) - 120 * ramp(tl, T_REVEAL - 0.5, T_REVEAL)
for f0, g in ((36.71, 1.0), (55.0, 0.6), (73.42, 0.45)):
    L += g * saw(f0 - 0.11, tl, cut, phase=0.3)
    R += g * saw(f0 + 0.13, tl, cut, phase=1.1)
drone_env = 0.35 + 0.65 * ramp(tl, 0, 6)
L *= 0.1 * drone_env
R *= 0.1 * drone_env

# pad: D minor add 9 for the man, B-flat major 7 for the night, gone at the reveal
def pad(notes, a, b, fade_in, fade_out):
    env = ramp(tl, a, a + fade_in) * (1 - ramp(tl, b - fade_out, b))
    for i, (f, pan) in enumerate(notes):
        lfo = 0.75 + 0.25 * np.sin(2 * np.pi * tl / (7 + i * 1.7) + i)
        y = tone(f, tl) * lfo * env * 0.05
        L[:] += y * (1 - pan)
        R[:] += y * pan

pad([(146.83, 0.3), (220.0, 0.6), (261.63, 0.45), (329.63, 0.7), (349.23, 0.25)], T_MAN - 1, T_NIGHT + 1, 7, 3)
pad([(116.54, 0.4), (174.61, 0.6), (220.0, 0.3), (293.66, 0.7)], T_NIGHT - 1, T_REVEAL, 5, 1.2)

# the hit at the reveal: low saw stack, driven, long decay
hit_env = np.where(tl >= T_REVEAL - 0.15, np.exp(-np.maximum(tl - (T_REVEAL - 0.15), 0) / 2.2), 0) * ramp(tl, T_REVEAL - 0.15, T_REVEAL - 0.05)
hit = np.tanh(2.2 * (saw(36.71, tl, 900) + 0.7 * saw(73.42, tl, 900) + 0.4 * saw(110.0, tl, 700))) * hit_env * 0.33
L += hit
R += hit

# a thin, beating high tone under the last lines (minor second, very quiet)
eerie = (np.sin(2 * np.pi * 1318.5 * tl) + np.sin(2 * np.pi * 1396.9 * tl)) * 0.006 * ramp(tl, T_REVEAL + 1, T_LAST) * (1 - ramp(tl, total - 2, total))
L += eerie
R += eerie * 0.8

# city hum
hum = fft_filter(np.cumsum(rng.normal(0, 1, n)), LSR, lambda f: (f > 25) * np.exp(-f / 140))
hum = hum / (np.abs(hum).max() + 1e-9) * 0.05
L += hum
R += hum[::-1]


def up(x):  # 8 kHz -> 44.1 kHz by zero-padding the spectrum
    X = np.fft.rfft(x)
    Y = np.zeros(N // 2 + 1, complex)
    Y[: len(X)] = X
    return np.fft.irfft(Y, N) * (N / n)


L, R = up(L), up(R)
t44 = np.arange(N) / SR

# rain: shaped noise with gusts, plus droplets
def rain_ch(seed):
    r = np.random.default_rng(seed)
    x = fft_filter(r.normal(0, 1, N), SR, lambda f: np.clip((f - 250) / 400, 0, 1) * (1000 / np.maximum(f, 1000)) ** 0.6 * np.exp(-f / 9000))
    x = x / np.abs(x).max()
    gust = 0.7 + 0.3 * smooth_noise(N, SR, 0.15, r)
    drops = np.zeros(N)
    idx = r.integers(0, N - 2000, int(total * 7))
    drops[idx] = r.uniform(0.2, 1, len(idx)) * r.choice([-1, 1], len(idx))
    ker = r.normal(0, 1, 600) * np.exp(-np.arange(600) / 90)
    drops = np.convolve(drops, ker, "same")
    drops = fft_filter(drops, SR, lambda f: np.clip((f - 1500) / 1500, 0, 1))
    drops = drops / (np.abs(drops).max() + 1e-9)
    return (x * gust * 0.11 + drops * 0.05) * ramp(t44, 0, 2.5)

L += rain_ch(1)
R += rain_ch(2)
bed = np.stack([L, R], 1)
bed = bed / np.abs(bed).max() * 0.6
sf.write(f"{tmp}/bed.wav", bed.astype(np.float32), SR)

# reverb impulse: a dark room, 1.7 s
m = int(1.7 * SR)
ir = np.stack([rng.normal(0, 1, m), rng.normal(0, 1, m)], 1) * np.exp(-np.arange(m) / (0.32 * SR))[:, None]
ir[:, 0] = fft_filter(ir[:, 0], SR, lambda f: np.exp(-f / 3500))
ir[:, 1] = fft_filter(ir[:, 1], SR, lambda f: np.exp(-f / 3500))
ir[: int(0.012 * SR)] = 0  # pre-delay
ir = ir / np.abs(ir).sum(0).max() * 8
sf.write(f"{tmp}/ir.wav", ir.astype(np.float32), SR)

# ---------- mix: the voice close and warm in a dark room, the score ducked under it ----------
voice_eq = "highpass=f=65,bass=g=3.5:f=115,equalizer=f=250:t=q:w=1:g=-1.5,equalizer=f=3200:t=q:w=1.2:g=1.5,acompressor=threshold=-22dB:ratio=3:attack=8:release=180:makeup=2"
fc = (
    f"[0:a]aresample={SR},{voice_eq},pan=stereo|c0=c0|c1=c0,asplit=3[dry][wetin][sc];"
    f"[wetin][2:a]afir=dry=0:wet=1[wet];"
    f"[dry][wet]amix=inputs=2:weights=1 0.22:normalize=0[vox];"
    f"[1:a][sc]sidechaincompress=threshold=0.015:ratio=6:attack=25:release=700:makeup=1[duck];"
    f"[vox][duck]amix=inputs=2:weights=1 0.3:normalize=0[out]"
)
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{tmp}/voice.wav", "-i", f"{tmp}/bed.wav", "-i", f"{tmp}/ir.wav",
                "-filter_complex", fc, "-map", "[out]", "-ar", str(SR), "-c:a", "pcm_f32le", f"{tmp}/mix.wav"], check=True)
# two-pass loudness, linear: one gain for the whole piece, so the quiet opening stays quiet
probe = subprocess.run(["ffmpeg", "-hide_banner", "-i", f"{tmp}/mix.wav", "-af", "loudnorm=I=-16:TP=-1.5:LRA=20:print_format=json", "-f", "null", "-"],
                       capture_output=True, text=True).stderr
m = json.loads(probe[probe.rindex("{"):])
ln = (f"loudnorm=I=-16:TP=-1.5:LRA=20:linear=true:measured_I={m['input_i']}:measured_TP={m['input_tp']}"
      f":measured_LRA={m['input_lra']}:measured_thresh={m['input_thresh']}:offset={m['target_offset']}")
subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f"{tmp}/mix.wav", "-af", ln, "-ar", str(SR), "-b:a", "96k", "src/assets/story/narration.mp3"], check=True)
json.dump({"voice": voice, "duration": round(total, 2), "lines": lines}, open("src/story.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print(f"src/assets/story/narration.mp3, src/story.json: {total:.1f} s")
