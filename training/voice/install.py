"""Put a recorded voice into the app.   python training/voice/install.py voix-kan-Awa.zip

kan/       → public/voice-prompts/<sentence>.mp3   used instead of the computer voice
words/     → public/voice-prompts/w-….mp3 + words.json   prices and numbers
customers/ → training/bambara/recordings/<speaker>/   for training the hearing
Prints the corrected sentences: copy them into phrases.js, then run build.mjs.
Needs ffmpeg.
"""
import json, pathlib, re, subprocess, sys, tempfile, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / "APP_shopper_and_buyer/public/voice-prompts"
NAME = re.compile(r"(kan|words|customers)/([A-Za-z0-9_-]{1,60})\.wav")

def main(path):
    with zipfile.ZipFile(path) as z, tempfile.TemporaryDirectory() as tmp:
        info = json.loads(z.read("texts.json"))
        if not info.get("agreed"): sys.exit("No agreement in this file: do not use these recordings.")
        who = re.sub(r"[^A-Za-z0-9]+", "", info.get("speaker", "")) or "x"
        people = ROOT / "training/bambara/recordings" / who
        studio = (ROOT / "APP_shopper_and_buyer/public/voix.html").read_text(encoding="utf-8")
        lists = {l["folder"]: {i["file"]: i["bm"] for i in l["items"]} for l in json.loads(re.search(r"const LISTS=(\[.*\]);", studio).group(1))}
        table = OUT / "words.json"; words = json.loads(table.read_text(encoding="utf-8")) if table.exists() else {}
        n = {"kan": 0, "words": 0, "customers": 0}
        for entry in z.namelist():
            m = NAME.fullmatch(entry)
            if not m: continue
            folder, name = m.groups(); src = pathlib.Path(tmp) / "a.wav"; src.write_bytes(z.read(entry))
            if name not in lists[folder]: print("unknown, skipped:", entry); continue
            if folder == "customers": people.mkdir(parents=True, exist_ok=True); (people / f"{name}.wav").write_bytes(src.read_bytes())
            else:
                OUT.mkdir(parents=True, exist_ok=True)
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(src), "-af", "highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=7", "-ar", "24000", "-ac", "1", "-b:a", "48k", str(OUT / f"{name}.mp3")], check=True)
                if folder == "words": words[info.get("corrected", {}).get(f"words/{name}") or lists["words"][name]] = f"{name}.mp3"
            n[folder] += 1
        if words: table.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"{who}: {n['kan']} sentences, {n['words']} words, {n['customers']} customer sentences")
    for k, t in info.get("corrected", {}).items(): print(f"corrected {k}: {t}")

if __name__ == "__main__": main(sys.argv[1]) if len(sys.argv) == 2 else sys.exit(__doc__)
