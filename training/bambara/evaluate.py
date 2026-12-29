"""Compare speech services on our own test set, with the numbers that matter.

    python evaluate.py out/test.jsonl --djelia            (DJELIA_API_KEY)
    python evaluate.py out/test.jsonl --url http://…/asr  (our own model)
    python evaluate.py out/test.jsonl --predictions p.jsonl   {"text": …} per line

WER/CER  words / letters wrong (lower is better)
FALSE YES  « ɔwɔ » heard when it was not said: would place an order nobody
           wanted. Must be 0 before a model goes live.
"""
import argparse, json, mimetypes, os, pathlib, re, unicodedata, urllib.request, uuid

FOLD = str.maketrans({"ɛ": "e", "ɔ": "o", "ɲ": "ny", "ŋ": "ng"})
def norm(s):
    s = unicodedata.normalize("NFD", s.lower().translate(FOLD)); s = "".join(c for c in s if not unicodedata.combining(c))
    return re.sub(r"[^a-z0-9 ]+", " ", s).split()
def distance(a, b):
    prev = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        cur = [i]
        for j, y in enumerate(b, 1): cur.append(min(prev[j] + 1, cur[-1] + 1, prev[j - 1] + (x != y)))
        prev = cur
    return prev[-1]
# Same rule as saysOwo() in the app's dialogue.js.
def is_yes(words): return len(words) <= 4 and any(w in ("owo", "awo", "awou", "avoue") for w in words) and "ayi" not in words and "non" not in words

def post(url, body, headers):
    with urllib.request.urlopen(urllib.request.Request(url, data=body, headers=headers), timeout=60) as r: return json.load(r)
def djelia(path):
    edge = uuid.uuid4().hex
    body = (f'--{edge}\r\nContent-Disposition: form-data; name="model"\r\n\r\nsunjata-1\r\n--{edge}\r\nContent-Disposition: form-data; name="file"; filename="a.wav"\r\n'
            "Content-Type: audio/wav\r\n\r\n").encode() + pathlib.Path(path).read_bytes() + f"\r\n--{edge}--\r\n".encode()
    return post("https://api.djelia.cloud/openai/v1/audio/transcriptions", body, {"Authorization": f"Bearer {os.environ['DJELIA_API_KEY']}", "Content-Type": f"multipart/form-data; boundary={edge}"})["text"]
def own(url, path): return post(url, pathlib.Path(path).read_bytes(), {"Content-Type": mimetypes.guess_type(path)[0] or "audio/wav"})["text"]

def main():
    a = argparse.ArgumentParser(); a.add_argument("manifest", type=pathlib.Path); g = a.add_mutually_exclusive_group(required=True)
    g.add_argument("--djelia", action="store_true"); g.add_argument("--url"); g.add_argument("--predictions", type=pathlib.Path); a = a.parse_args()
    items = [json.loads(l) for l in a.manifest.open(encoding="utf-8")]
    if a.predictions: heard = [json.loads(l)["text"] for l in a.predictions.open(encoding="utf-8")]
    else: heard = [djelia(i["audio_filepath"]) if a.djelia else own(a.url, i["audio_filepath"]) for i in items]
    if len(heard) != len(items): raise SystemExit(f"{len(heard)} predictions for {len(items)} clips")
    we = wn = ce = cn = 0; by = {}; false_yes = []; missed = 0; yes = 0
    for i, h in zip(items, heard):
        r, p = norm(i["text"]), norm(h); w = distance(r, p); we += w; wn += len(r); ce += distance(" ".join(r), " ".join(p)); cn += len(" ".join(r))
        n, e = by.get(i["intent"], (0, 0)); by[i["intent"]] = (n + len(r), e + w)
        if i["intent"] == "yes": yes += 1; missed += not is_yes(p)
        elif is_yes(p): false_yes.append(f"« {i['text']} » heard as « {h} »")
    print(f"clips {len(items)}   WER {we / wn:.1%}   CER {ce / cn:.1%}")
    print(f"FALSE YES {len(false_yes)} of {len(items) - yes}   missed ɔwɔ {missed} of {yes}")
    for f in false_yes: print("  ", f)
    for k, (n, e) in sorted(by.items(), key=lambda kv: -kv[1][1] / kv[1][0]): print(f"  {k:14} WER {e / n:.0%}")
if __name__ == "__main__": main()
