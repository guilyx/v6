"""Render the About documentary's narration with Kokoro, a local open-source TTS model. No provider, no key.

pip install kokoro-onnx soundfile
Model files (from the kokoro-onnx releases): kokoro-v1.0.int8.onnx, voices-v1.0.bin. Pass their folder as
the first argument. Writes public/doc/narration.mp3 (needs ffmpeg) and src/doc.json (lines with start times).
Usage: python3 scripts/narrate.py <model-dir> [voice]
"""
import json, subprocess, sys, tempfile, os
import numpy as np, soundfile as sf
from kokoro_onnx import Kokoro

model_dir = sys.argv[1]
spec = json.load(open("scripts/documentary.json", encoding="utf-8"))
voice = sys.argv[2] if len(sys.argv) > 2 else spec["voice"]
k = Kokoro(os.path.join(model_dir, "kokoro-v1.0.int8.onnx"), os.path.join(model_dir, "voices-v1.0.bin"))

sr = 24000
lead = 0.8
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

wav = np.concatenate(parts)
wav = wav / max(1e-6, np.abs(wav).max()) * 0.9
os.makedirs("public/doc", exist_ok=True)
with tempfile.NamedTemporaryFile(suffix=".wav") as f:
    sf.write(f.name, wav, sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-ac", "1", "-b:a", "48k", "public/doc/narration.mp3"], check=True)
json.dump({"voice": voice, "duration": round(t, 2), "lines": lines}, open("src/doc.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("total", round(t, 2), "s")
