"""Turn recordings into a training and a test set (NVIDIA NeMo manifests).

recordings/<speaker>/<sentence id>[_anything].wav|m4a|ogg|mp3|webm
    python prepare.py recordings out --test-speakers 0.2

Whole speakers go to the test set, never single clips: otherwise the score
says how well the model knows those voices, not how it hears a new customer.
Needs ffmpeg.
"""
import argparse, csv, json, pathlib, subprocess, sys, wave, zlib

def main():
    a = argparse.ArgumentParser(); a.add_argument("recordings", type=pathlib.Path); a.add_argument("out", type=pathlib.Path)
    a.add_argument("--sentences", type=pathlib.Path, default=pathlib.Path(__file__).with_name("sentences.csv"))
    a.add_argument("--test-speakers", type=float, default=0.2); a = a.parse_args()
    lines = {r["id"]: r for r in csv.DictReader(a.sentences.open(encoding="utf-8"))}
    speakers = sorted(p for p in a.recordings.iterdir() if p.is_dir())
    if len(speakers) < 2: sys.exit("Record at least two people: one is needed for the test set.")
    order = sorted(speakers, key=lambda p: zlib.crc32(p.name.encode())); test = {p.name for p in order[:max(1, round(len(order) * a.test_speakers))]}
    sets = {"train": [], "test": []}; skipped = []
    for sp in speakers:
        # accent.html: what this person really said
        own = {k: {"bambara": v["text"], "intent": v["intent"], "expected": ""} for k, v in json.loads((sp / "texts.json").read_text(encoding="utf-8")).items()} if (sp / "texts.json").exists() else {}
        for src in sorted(sp.iterdir()):
            if src.name == "texts.json": continue
            row = lines.get(src.stem.split("_")[0]) or own.get(src.stem)
            if not row: skipped.append(f"{sp.name}/{src.name}: unknown sentence id"); continue
            dst = a.out / "audio" / sp.name / f"{src.stem}.wav"; dst.parent.mkdir(parents=True, exist_ok=True)
            run = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-ac", "1", "-ar", "16000", str(dst)], capture_output=True, text=True)
            if run.returncode: skipped.append(f"{sp.name}/{src.name}: unreadable"); continue
            with wave.open(str(dst)) as w: secs = w.getnframes() / w.getframerate()
            if not 0.3 <= secs <= 20: skipped.append(f"{sp.name}/{src.name}: {secs:.1f}s"); continue
            sets["test" if sp.name in test else "train"].append({"audio_filepath": str(dst.resolve()), "duration": round(secs, 2),
                "text": row["bambara"].lower().strip(" ?.!"), "speaker": sp.name, "intent": row["intent"], "expected": row["expected"]})
    for name, items in sets.items():
        (a.out / f"{name}.jsonl").write_text("".join(json.dumps(i, ensure_ascii=False) + "\n" for i in items), encoding="utf-8")
        print(f"{name}: {len(items)} clips, {sum(i['duration'] for i in items) / 60:.1f} min")
    for s in skipped: print("skipped", s)
if __name__ == "__main__": main()
