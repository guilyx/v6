"""Render the About documentary's narration with Kokoro, a local open-source TTS model. No provider, no key.

pip install kokoro-onnx soundfile   (and ffmpeg built with rubberband)
Model files (from the kokoro-onnx releases): kokoro-v1.0.int8.onnx, voices-v1.0.bin. Pass their folder as
the first argument. Reads scripts/documentary.json; writes public/doc/narration.mp3 and src/doc.json.
Usage: python3 scripts/narrate.py <model-dir> [voice] [semitones]
"""
import json, os, subprocess, sys, tempfile
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

model_dir = sys.argv[1]
spec = json.load(open("scripts/documentary.json", encoding="utf-8"))
voice = sys.argv[2] if len(sys.argv) > 2 else spec["voice"]
pitch = float(sys.argv[3]) if len(sys.argv) > 3 else spec.get("pitch", 0)
k = Kokoro(os.path.join(model_dir, "kokoro-v1.0.int8.onnx"), os.path.join(model_dir, "voices-v1.0.bin"))

sr = 24000
lead = 0.9
parts = [np.zeros(int(sr * lead), dtype=np.float32)]
t = lead
lines = []
for line in spec["lines"]:
    audio, sr = k.create(line["say"], voice=voice, speed=spec["speed"], lang="en-gb" if voice.startswith("b") else "en-us")
    dur = len(audio) / sr
    lines.append({"shot": line["shot"], "sub": line["sub"], "start": round(t, 2), "end": round(t + dur, 2)})
    parts += [audio.astype(np.float32), np.zeros(int(sr * spec["gap"]), dtype=np.float32)]
    t += dur + spec["gap"]
    print(f"{t:6.2f}s  {line['sub'][:60]}")

# A deeper, warmer narrator: pitch down (formants with it), lift the lows, soften the highs, a little
# compression and a small room. Durations don't change, so the timings above stay true.
chain = []
if pitch:
    chain.append(f"rubberband=pitch={2 ** (pitch / 12):.4f}:formant=shifted")
chain += [
    "bass=g=4:f=110",
    "equalizer=f=3500:t=q:w=1:g=-2",
    "acompressor=threshold=-18dB:ratio=3:attack=10:release=150:makeup=2",
    "aecho=0.8:0.5:40|70:0.10|0.06",
    "loudnorm=I=-16:TP=-1.5",
]
os.makedirs("public/doc", exist_ok=True)
with tempfile.NamedTemporaryFile(suffix=".wav") as f:
    sf.write(f.name, np.concatenate(parts), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-af", ",".join(chain), "-ar", "44100", "-ac", "1", "-b:a", "56k", "public/doc/narration.mp3"], check=True)
json.dump({"voice": voice, "duration": round(t, 2), "lines": lines}, open("src/doc.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("total", round(t, 2), "s")
