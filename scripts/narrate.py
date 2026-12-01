"""Render the About documentary's narration with Kokoro, a local open-source TTS model. No provider, no key.

pip install kokoro-onnx soundfile   (and ffmpeg built with rubberband)
Model files (from the kokoro-onnx releases): kokoro-v1.0.int8.onnx, voices-v1.0.bin. Pass their folder as
the first argument. Reads scripts/documentary.json; writes bake/narration.mp3 (the film's soundtrack) and
src/doc.json (the timings the film is cut to).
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

# Light finishing only: a touch of warmth and level. Optional pitch (semitones) for a deeper voice, though
# it makes the voice sound more synthetic. Durations don't change, so the timings above stay true.
chain = []
if pitch:
    chain.append(f"rubberband=pitch={2 ** (pitch / 12):.4f}:formant=shifted")
chain += [
    "bass=g=2.5:f=120",
    "equalizer=f=4000:t=q:w=1:g=-1.5",
    "acompressor=threshold=-20dB:ratio=2:attack=15:release=200:makeup=1.5",
    "loudnorm=I=-16:TP=-1.5",
]
with tempfile.NamedTemporaryFile(suffix=".wav") as f:
    sf.write(f.name, np.concatenate(parts), sr)
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", f.name, "-af", ",".join(chain), "-ar", "44100", "-ac", "1", "-b:a", "96k", "bake/narration.mp3"], check=True)
json.dump({"voice": voice, "duration": round(t, 2), "lines": lines}, open("src/doc.json", "w", encoding="utf-8"), ensure_ascii=False, indent=1)
print("total", round(t, 2), "s")
