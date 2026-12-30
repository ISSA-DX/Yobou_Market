"""Kan's stand-in voice until a real woman records her (docs/BAMBARA-MODEL.md).

    node training/voice/build.mjs --lines > lines.json
    python training/voice/sample.py lines.json kokoro-v1.0.onnx voices-v1.0.bin OUT_DIR

Kokoro (Apache-2.0) has no Bambara. It is given Bambara SOUNDS instead of
letters, spoken by its French woman's voice
(ff_siwis, made from the SIWIS recordings, CC-BY-4.0). An approximation: no Bambara tones.
Needs kokoro-onnx, soundfile, ffmpeg.
"""
import json, pathlib, re, subprocess, sys, tempfile

# Names and French words inside the sentences.
WORDS = {"yobou": "jobˈu", "panier": "panjˈe", "cash": "kˈaʃ", "compte": "kˈɔ̃t", "mot": "mˈo", "de": "də", "passe": "pˈas", "whatsapp": "watsˈap", "asalameliekum": "asalamˈalɛːkum",
         "bissimillah": "bismilˈa", "abaa": "abˈaː", "mungninina": "muŋɲˈinina", "riz": "ʁˈi", "huile": "ɥˈil", "sucre": "sˈykʁ", "riche": "ʁˈiʃ", "téléphone": "telefˈɔn", "simple": "sˈɛ̃pl", "salam": "salˈam", "waleikum": "walˈeːkum", "alhamdoulillah": "alhamdulilˈa"}
VOWEL = {"a": "a", "e": "e", "ɛ": "ɛ", "i": "i", "o": "o", "ɔ": "ɔ", "u": "u"}
NASAL = {"a": "ɑ̃", "e": "ɛ̃", "ɛ": "ɛ̃", "i": "in", "o": "ɔ̃", "ɔ": "ɔ̃", "u": "un"}
CONS = {"g": "ɡ", "c": "ʧ", "j": "ʤ", "y": "j", "r": "ɾ"}

def word(w):
    if w in WORDS: return WORDS[w]
    w = w.translate(str.maketrans("éèêàâôûîï", "eɛɛaaouii")).replace("ny", "ɲ").replace("sh", "ʃ")
    out = []; i = 0; stressed = False
    while i < len(w):
        ch = w[i]
        if ch in VOWEL:
            long = w[i + 1:i + 2] == ch; after = i + 1 + long
            nasal = w[after:after + 1] == "n" and w[after + 1:after + 2] not in VOWEL
            if not stressed and len(w) > 2: out.append("ˈ"); stressed = True
            out.append((NASAL[ch] if w[after + 1:after + 2] != "n" else VOWEL[ch]).replace("n", "ŋ" if w[after + 1:after + 2] in ("", "k", "g", "w") else "n") if nasal else VOWEL[ch] + ("ː" if long else "")); i = after + nasal
        elif w[i + 1:i + 2] == ch: out.append(CONS.get(ch, ch)); i += 2
        else: out.append(CONS.get(ch, ch)); i += 1
    return "".join(out)

def phonemes(text):
    text = text.lower().replace("’", "'")
    text = re.sub(r"\b([a-zɛɔɲ]+)'\s*", r"\1", text)  # k'a → ka, n'y'a → nya
    parts = re.findall(r"[a-zɛɔɲŋà-ü]+|[.,?!:]", text)
    return re.sub(r" ([.,?!:])", r"\1", " ".join(p if p in ".,?!:" else word(p) for p in parts)).replace(":", ",")

def main(lines, model, voices, out):
    import numpy as np
    import soundfile as sf
    from kokoro_onnx import Kokoro
    k = Kokoro(model, voices); out = pathlib.Path(out); out.mkdir(parents=True, exist_ok=True)
    for l in json.loads(pathlib.Path(lines).read_text(encoding="utf-8")):
        p = phonemes(l["bm"]); short = len(p) < 12
        # A lone word is rushed: end it like a sentence, a little slower.
        p = p if p[-1] in ".?!" else p + ("," if l.get("joined") else ".")
        if (out / f"{l['file']}.mp3").exists(): continue  # delete a file to make it again
        for speed in (0.82 if short else 0.9, 0.86, 0.95, 0.8):
            audio, rate = k.create(p, voice=l.get("voice", "ff_siwis"), speed=speed, lang="fr-fr", is_phonemes=True)
            if np.isfinite(audio).all() and np.abs(audio).max() > 0.05: break
        else: sys.exit(f"no sound for {l['file']}")
        loud = np.flatnonzero(np.abs(audio) > 0.012)
        audio = audio[max(0, loud[0] - rate // 50):loud[-1] + rate // 25]
        audio = audio * min(0.13 / np.sqrt(np.mean(audio ** 2)), 0.95 / np.abs(audio).max())
        audio = np.concatenate([audio, np.zeros(int(rate * (0.02 if l.get("joined") else 0.12)))])
        with tempfile.NamedTemporaryFile(suffix=".wav") as t:
            sf.write(t.name, audio, rate)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", t.name, "-ac", "1", "-b:a", "40k", str(out / f"{l['file']}.mp3")], check=True)

if __name__ == "__main__": main(*sys.argv[1:5]) if len(sys.argv) == 5 else sys.exit(__doc__)
