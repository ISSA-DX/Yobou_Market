"""Put a recorded voice to work.   python training/voice/install.py <file>.zip

One file from accent.html or voix.html can hold:
kan/ + words/    → the seller SPEAKS with this voice: public/voice-prompts (woman)
                   or voice-prompts-man (man)
way/              → new ways to say something, and Kan's own sentences this
                   person approved: ways.json; the refused ones are never tried again
hear/ customers/ → the seller UNDERSTANDS better: training/bambara/recordings/<speaker>/
                   (sound, never in git) + what was said → training/brain/heard.json
Prints the corrected sentences of the seller: copy them into phrases.js, then
run build.mjs. After it: node training/brain/train.mjs. Needs ffmpeg and node.
"""
import json, pathlib, re, subprocess, sys, tempfile, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
PUBLIC = ROOT / "APP_shopper_and_buyer/public"
NAME = re.compile(r"(kan|words|customers|hear|way)/([A-Za-z0-9_-]{1,60})\.wav")

def code36(t):  # same as in build.mjs
    h = 7
    for c in t: h = (h * 31 + ord(c)) % 2176782336
    s = ""
    while h: h, r = divmod(h, 36); s = "0123456789abcdefghijklmnopqrstuvwxyz"[r] + s
    return s or "0"

def page(name):
    return (PUBLIC / name).read_text(encoding="utf-8")

def main(path):
    with zipfile.ZipFile(path) as z, tempfile.TemporaryDirectory() as tmp:
        info = json.loads(z.read("texts.json"))
        if not info.get("agreed"): sys.exit("No agreement in this file: do not use these recordings.")
        who = re.sub(r"[^A-Za-z0-9]+", "", info.get("speaker", "")) or "x"
        people = ROOT / "training/bambara/recordings" / who
        out = PUBLIC / ("voice-prompts-man" if info.get("voice") == "man" else "voice-prompts")
        lists = {l["folder"]: {i["file"]: i["bm"] for i in l["items"]} for l in json.loads(re.search(r"const LISTS=(\[.*\]);", page("voix.html")).group(1))}
        src = page("accent.html"); cut = lambda a, b: json.loads(src.split(a, 1)[1].split(b, 1)[0])
        said = {w["id"]: (w["bm"], None) for w in cut("const WORDS=", ",SENTENCES=")}
        said.update({s["id"]: (s["bm"], s["intent"]) for s in cut(",SENTENCES=", ",KAN=")})
        ways = {w["id"]: w for w in cut(",WAYS=", ";\nconst HOW")}; book_p = ROOT / "training/voice/ways.json"; lessons = json.loads(book_p.read_text(encoding="utf-8")); taught = 0
        corrected = info.get("corrected", {})
        table = out / "words.json"; words = json.loads(table.read_text(encoding="utf-8")) if table.exists() else {}
        n = dict.fromkeys(["kan", "words", "customers", "hear", "way"], 0); texts = {}; learn = []
        for entry in z.namelist():
            m = NAME.fullmatch(entry)
            if not m: continue
            folder, name = m.groups()
            if (name.split("_")[0] not in said if folder == "hear" else name not in ways if folder == "way" else name not in lists[folder]): print("unknown, skipped:", entry); continue
            data = z.read(entry)
            if folder == "way":
                mean = name.rsplit("-", 1)[0]; bm = (corrected.get(entry[:-4]) or ways[name]["bm"]).strip()
                if not bm: print("no text, skipped:", entry); continue
                old = next((w for w in lessons[mean]["ways"] if w[0] == bm), None)
                if old: old[1] = "person"
                else: lessons[mean]["ways"].append([bm, "person"])
                name = f"way-{mean}-{code36(bm)}"; taught += 1
            if folder in ("customers", "hear"):
                people.mkdir(parents=True, exist_ok=True); (people / f"{name}.wav").write_bytes(data)
                if folder == "hear":
                    text, intent = said[name.split("_")[0]]; text = corrected.get(f"hear/{name}") or text
                    texts[name] = {"text": text, "intent": intent or "word"}
                    if intent and intent != "correction": learn.append([text, intent])
            else:
                out.mkdir(parents=True, exist_ok=True); wav = pathlib.Path(tmp) / "a.wav"; wav.write_bytes(data)
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", str(wav), "-af", "highpass=f=70,loudnorm=I=-17:TP=-1.5:LRA=7", "-ar", "24000", "-ac", "1", "-b:a", "48k", str(out / f"{name}.mp3")], check=True)
                if folder == "words": words[corrected.get(f"words/{name}") or lists["words"][name]] = f"{name}.mp3"
            n[folder] += 1
        if n["kan"] or n["words"]: table.write_text(json.dumps(words, ensure_ascii=False, indent=1), encoding="utf-8")
        if texts: (people / "texts.json").write_text(json.dumps(texts, ensure_ascii=False, indent=1), encoding="utf-8")
        if taught or info.get("refused"):
            book_p.write_text("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(v, ensure_ascii=False)}" for k, v in lessons.items()) + "\n}\n", encoding="utf-8")
            idea = ROOT / "training/voice/imagined.json"; box = json.loads(idea.read_text(encoding="utf-8")); no = set(info.get("refused", []))
            box["refused"] += [x for x in box["wait"] if x["bm"] in no]; box["wait"] = [x for x in box["wait"] if x["bm"] not in no and not any(x["bm"] == w[0] for m in lessons.values() for w in m["ways"])]
            idea.write_text(json.dumps(box, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
            print(f"{taught} ways taught or approved, {len(no)} refused. Next: imagine.mjs, build.mjs, sample.py")
        heard = ROOT / "training/brain/heard.json"; book = json.loads(heard.read_text(encoding="utf-8")); known = {tuple(x) for x in book["train"] + book["exam"]}
        new = [x for x in learn if tuple(x) not in known]; book["train"] += new
        heard.write_text(json.dumps(book, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{who} ({info.get('voice', 'woman')}): speaks {n['kan']} sentences and {n['words']} pieces; teaches {n['hear'] + n['customers']} clips, {len(new)} new sentences")
    for k, t in corrected.items():
        if k.startswith(("kan/", "words/")): print(f"corrected {k}: {t}")

if __name__ == "__main__": main(sys.argv[1]) if len(sys.argv) == 2 else sys.exit(__doc__)
