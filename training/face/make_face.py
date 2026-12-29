"""Make the clips of a real person speaking for the Yobou voice screen.

One minute of video of one consenting person + the Bambara audio of each fixed
sentence -> voice-face/ (idle, talk, one clip per sentence, manifest.json).
Copy that folder to APP_shopper_and_buyer/public/. See docs/VOICE-FACE.md.

    python make_face.py check  me.mp4
    python make_face.py render me.mp4 --start 2 --consent "Full name" --voice recordings/ --out voice-face
    python make_face.py render ...    --voice djelia          (needs DJELIA_API_KEY)

Lip movement: MuseTalk 1.5 (needs an NVIDIA GPU). Run from a folder holding its
source in MuseTalk/ and its weights in models/ — Yobou_face.ipynb does all that.
Faces are found with MediaPipe (Apache-2.0) instead of the helper models in
MuseTalk's own script: one of those was trained on non-commercial data, and
they are what usually breaks its installation.
"""
import argparse, json, os, pathlib, re, shutil, subprocess, sys, tempfile, urllib.request, wave
os.environ.setdefault("GLOG_minloglevel", "3"); os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")
import cv2, numpy as np

FPS, SIZE = 25, 480
# Said in nearly every conversation: made first, and by default only these.
MOST_USED = ["greetingIssa", "wellbeingAsk", "wellbeingGood", "knowYobou", "presentIntro", "whatSeek", "ack", "searching", "found", "notFound",
             "choose", "howMany", "addedAsk", "phone", "phoneCheck", "quartier", "readBackIntro", "confirm", "ordered", "notUnderstood"]
OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109]
NOSE, CHIN, LIP_TOP, LIP_LOW = 5, 152, 13, 14

def stop(message):
    print("STOPPED:", message, flush=True); sys.exit(1)
def sh(*cmd):
    run = subprocess.run([str(c) for c in cmd], capture_output=True, text=True)
    if run.returncode: stop(f"{cmd[0]} failed:\n{run.stderr[-800:]}")
    return run.stdout
ffmpeg = lambda *a: sh("ffmpeg", "-y", "-loglevel", "error", *a)

# ---------------------------------------------------------------- the video
def read(path, start=0.0, seconds=None):
    """Frames at 25 per second, the right way up."""
    with tempfile.TemporaryDirectory() as d:
        ffmpeg("-ss", start, "-i", path, *(["-t", seconds] if seconds else []), "-vf", f"fps={FPS},scale='min(1080,iw)':-2", "-qscale:v", 2, f"{d}/%06d.jpg")
        return [cv2.imread(str(f)) for f in sorted(pathlib.Path(d).glob("*.jpg"))]

def landmarks(frames, faces=1):
    """Per frame: 468 points in pixels, or None. Also the most faces seen at once."""
    import mediapipe as mp
    out, most = [], 0
    with mp.solutions.face_mesh.FaceMesh(max_num_faces=faces, refine_landmarks=False, min_detection_confidence=0.5) as mesh:
        for f in frames:
            res = mesh.process(cv2.cvtColor(f, cv2.COLOR_BGR2RGB)).multi_face_landmarks
            most = max(most, len(res or [])); h, w = f.shape[:2]
            out.append(np.array([[p.x * w, p.y * h] for p in res[0].landmark], np.float32) if res else None)
    return out, most

def problems(frames, points, most, whole=True):
    """What to film again, in plain words. Empty = good."""
    bad = []; seen = [p for p in points if p is not None]
    if len(frames) < 4 * FPS: bad.append("Too short: film at least 10 seconds.")
    if len(seen) < 0.98 * len(points): return bad + [f"The face is not visible in {len(points) - len(seen)} of {len(points)} pictures: face the camera, nothing in front of the face."]
    if most > 1: bad.append("More than one person is visible: film one person alone.")
    face = np.median([np.ptp(p[OVAL, 1]) for p in seen]); h, w = frames[0].shape[:2]
    if face < 220: bad.append(f"The face is too small ({face:.0f} px high, 220 needed): come closer.")
    mid = np.array([p[OVAL].mean(0) for p in seen])
    if np.any(np.ptp(mid, axis=0) > 0.35 * face): bad.append("The head moves a lot: keep it almost still.")
    if np.any([p[OVAL].min(0).min() < 0 or p[OVAL, 0].max() > w or p[OVAL, 1].max() > h for p in seen]): bad.append("The face is cut by the edge of the picture.")
    if whole:
        gap = np.mean([(p[LIP_LOW, 1] - p[LIP_TOP, 1]) / np.ptp(p[OVAL, 1]) > 0.025 for p in seen])
        if gap > 0.1: bad.append("The mouth is open in part of this piece: choose a moment where the person is silent (--start).")
    x0, y0 = np.maximum(seen[0][OVAL].min(0), 0).astype(int); x1, y1 = seen[0][OVAL].max(0).astype(int)
    skin = cv2.cvtColor(frames[0][y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    if np.percentile(skin, 95) < 70: bad.append("Too dark: put a window or a lamp in front of the person.")
    if np.percentile(skin, 90) > 250: bad.append("Too bright on the face: move away from direct sun.")
    side = [abs((p[1, 0] - p[234, 0]) / max(1, p[454, 0] - p[234, 0]) - 0.5) for p in seen]
    if np.median(side) > 0.13: bad.append("The person looks to the side: look straight at the camera.")
    sharp = cv2.Laplacian(cv2.resize(skin, (256, 256)), cv2.CV_64F).var()
    if sharp < 15: bad.append("The picture is blurred: clean the lens and tap the face to focus.")
    return bad

def quiet_start(path, seconds):
    """Best place to cut the base piece: longest calm stretch, mouth closed."""
    frames = read(path); points, most = landmarks(frames, faces=2); n = int(seconds * FPS)
    gaps = np.array([1.0 if p is None else (p[LIP_LOW, 1] - p[LIP_TOP, 1]) / np.ptp(p[OVAL, 1]) for p in points])
    if len(gaps) <= n: return 0.0, frames, points, most
    move = np.array([0 if a is None or b is None else np.abs(a[OVAL] - b[OVAL]).mean() / np.ptp(b[OVAL, 1]) for a, b in zip(points[1:], points)] + [0])
    cost = np.convolve(np.clip(gaps, 0, None) * 10 + move * 20, np.ones(n), "valid")
    return float(np.argmin(cost[:: FPS // 5]) * (FPS // 5) / FPS), frames, points, most

def square(frames, points):
    """Crop to a square with the face in the upper middle, 480 x 480."""
    pts = np.array(points); face = np.ptp(pts[:, OVAL, 1], axis=1).mean(); cx = pts[:, OVAL, 0].mean(); cy = pts[:, OVAL, 1].mean()
    h, w = frames[0].shape[:2]; s = int(min(h, w, face * 1.9)); x = int(np.clip(cx - s / 2, 0, w - s)); y = int(np.clip(cy - s * 0.47, 0, h - s)); k = SIZE / s
    return [cv2.resize(f[y:y + s, x:x + s], (SIZE, SIZE), interpolation=cv2.INTER_AREA if k < 1 else cv2.INTER_LANCZOS4) for f in frames], (pts - [x, y]) * k

def steady(pts, k=5):
    pad = np.concatenate([pts[k // 2:0:-1], pts, pts[-2:-k // 2 - 1:-1]])
    return np.stack([pad[i:i + k].mean(0) for i in range(len(pts))])

def mouth_box(p):
    """MuseTalk's box: chin to as far above the nose bridge, face width."""
    low = p[OVAL][p[OVAL][:, 1] > p[NOSE, 1] - 0.15 * (p[CHIN, 1] - p[NOSE, 1])]; chin = p[OVAL, 1].max(); half = p[NOSE, 1]
    x0, x1 = low[:, 0].min(), low[:, 0].max(); y0 = half - (chin - half); y1 = chin + 0.03 * (chin - y0)
    return [int(np.clip(v, 0, SIZE)) for v in (x0, y0, x1, y1)]

def blend(frame, mouth, box, p):
    """Paste the new lower face through a soft mask that follows the jaw."""
    x0, y0, x1, y1 = box; full = frame.copy(); full[y0:y1, x0:x1] = cv2.resize(mouth, (x1 - x0, y1 - y0), interpolation=cv2.INTER_LANCZOS4)
    mask = np.zeros(frame.shape[:2], np.float32); jaw = p[OVAL].copy(); mid = jaw.mean(0); jaw = mid + (jaw - mid) * [0.93, 1.0]
    cv2.fillPoly(mask, [jaw.astype(np.int32)], 1.0); mask[: int(p[NOSE, 1])] = 0; mask[y1 - 2:] = 0
    k = int((x1 - x0) * 0.09) | 1; mask = cv2.GaussianBlur(mask, (k, k), 0)[..., None]
    return (frame * (1 - mask) + full * mask).round().astype(np.uint8)

# ---------------------------------------------------------------- the voice
def phrases(path):
    """{key: (audio name, Bambara)} from phrases.js, or from a .json copy."""
    text = pathlib.Path(path).read_text(encoding="utf-8")
    if path.endswith(".json"): return {k: tuple(v) for k, v in json.loads(text).items()}
    found = re.findall(r'^\s{2}(\w+): \{ bm: "((?:[^"\\]|\\.)*)".*?audio: "([\w]+)\.mp3"', text, re.M)
    return {k: (a, bm.replace('\\"', '"')) for k, bm, a in found}

def djelia(text, out):
    req = urllib.request.Request("https://api.djelia.cloud/openai/v1/audio/speech", json.dumps({"model": "jifili-1", "input": text, "voice": os.environ.get("DJELIA_VOICE", "moussa")}).encode(),
                                 {"Authorization": f"Bearer {os.environ['DJELIA_API_KEY']}", "Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=60) as r: pathlib.Path(out).write_bytes(r.read())

def get_voice(name, text, source, work):
    """-> 16 kHz wav with a breath of silence at both ends, or None."""
    raw = None
    if source != "djelia": raw = next((f for f in pathlib.Path(source).iterdir() if f.stem == name), None)
    elif os.environ.get("DJELIA_API_KEY"): raw = work / f"{name}.mp3"; raw.exists() or djelia(text, raw)
    if raw is None: return None
    wav = work / f"{name}.wav"; ffmpeg("-i", raw, "-ac", 1, "-ar", 16000, "-af", "adelay=120,apad=pad_dur=0.25,loudnorm=I=-16:TP=-1.5", "-ar", 16000, wav)
    return wav

# ---------------------------------------------------------------- the lips
class Lips:
    def __init__(self, repo="MuseTalk", models="models"):
        import torch; from transformers import WhisperModel
        sys.path.insert(0, str(pathlib.Path(repo).resolve()))
        from musetalk.models.unet import UNet, PositionalEncoding; from musetalk.models.vae import VAE; from musetalk.utils.audio_processor import AudioProcessor
        self.torch = torch; self.dev = torch.device("cuda" if torch.cuda.is_available() else "cpu"); half = self.dev.type == "cuda"
        if not half: print("No NVIDIA GPU found: this will be extremely slow.")
        self.vae = VAE(f"{models}/sd-vae", use_float16=half); self.unet = UNet(f"{models}/musetalkV15/musetalk.json", f"{models}/musetalkV15/unet.pth", use_float16=half, device=self.dev)
        self.type = self.unet.model.dtype; self.pe = PositionalEncoding(384).to(self.dev, self.type)
        self.ears = AudioProcessor(f"{models}/whisper"); self.whisper = WhisperModel.from_pretrained(f"{models}/whisper").to(self.dev, self.type).eval()
        for m in (self.vae.vae, self.unet.model, self.whisper): m.requires_grad_(False)
    def study(self, frames, pts):
        """Prepare the person once; every sentence reuses it."""
        self.frames = frames + frames[::-1]; self.pts = list(pts) + list(pts[::-1]); self.boxes = [mouth_box(p) for p in self.pts]
        crop = lambda f, b: cv2.resize(f[b[1]:b[3], b[0]:b[2]], (256, 256), interpolation=cv2.INTER_LANCZOS4)
        one = [self.vae.get_latents_for_unet(crop(f, b)) for f, b in zip(frames, self.boxes)]; self.latents = one + one[::-1]
    def speak(self, wav, count=None, batch=8):
        t = self.torch
        with t.no_grad():
            feats, length = self.ears.get_audio_feature(str(wav), weight_dtype=self.type)
            sound = self.ears.get_whisper_chunk(feats, self.dev, self.type, self.whisper, length, fps=FPS)
            out = []; n = min(count or len(sound), len(sound)); c = len(self.frames)
            for i in range(0, n, batch):
                at = range(i, min(i + batch, n)); lat = t.cat([self.latents[j % c] for j in at]).to(self.dev, self.type)
                pred = self.unet.model(lat, t.tensor([0], device=self.dev), encoder_hidden_states=self.pe(sound[i:at.stop].to(self.dev, self.type))).sample
                out += [blend(self.frames[j % c], m, self.boxes[j % c], self.pts[j % c]) for j, m in zip(at, self.vae.decode_latents(pred))]
        return out

def save(frames, path, wav=None):
    path.parent.mkdir(parents=True, exist_ok=True)
    cmd = ["ffmpeg", "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "bgr24", "-s", f"{SIZE}x{SIZE}", "-r", str(FPS), "-i", "-", *(["-i", str(wav), "-c:a", "aac", "-b:a", "64k", "-shortest"] if wav else ["-an"]),
           "-c:v", "libx264", "-preset", "slow", "-crf", "25", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)]
    run = subprocess.run(cmd, input=b"".join(f.tobytes() for f in frames), capture_output=True)
    if run.returncode: stop(run.stderr.decode()[-800:])

# ---------------------------------------------------------------- commands
def check(a):
    start, frames, points, most = quiet_start(a.video, a.seconds); n = int(a.seconds * FPS); i = int(start * FPS)
    bad = problems(frames, points, most, whole=False) + [b for b in problems(frames[i:i + n], points[i:i + n], 1) if "mouth" in b]
    for b in bad: print("FILM AGAIN:", b)
    if not bad: print(f"GOOD. {len(frames) / FPS:.0f} s of video; the calmest silent piece starts at {start:.1f} s.")
    return start, bad

def render(a):
    if not a.consent.strip(): stop("Write the full name of the person who agreed in writing: --consent \"Full name\"")
    start = a.start
    if start is None:
        start, bad = check(a)
        if bad and not a.force: stop("Film again, or add --force to go on anyway.")
    frames = read(a.video, start, a.seconds); points, most = landmarks(frames, faces=2)
    if any(p is None for p in points): stop("The face disappears in this piece: choose another --start.")
    frames, pts = square(frames, steady(np.array(points))); out = pathlib.Path(a.out); work = out.with_name(out.name + "-work"); work.mkdir(parents=True, exist_ok=True)
    book = phrases(a.phrases); keys = a.only.split(",") if a.only else list(book) if a.all else [k for k in MOST_USED if k in book]
    if unknown := [k for k in keys if k not in book]: stop(f"Unknown sentences: {', '.join(unknown)}")
    voice = {book[k][0]: get_voice(*book[k], a.voice, work) for k in keys}; missing = [n for n, w in voice.items() if not w]; voice = {n: w for n, w in voice.items() if w}
    if not voice: stop("No sound found. Use --voice djelia with DJELIA_API_KEY, or a folder of recordings named like 44_greeting_issa.m4a")
    lips = Lips(a.repo, a.models); lips.study(frames, pts); save(lips.frames, out / "idle.mp4")
    # Muted chatting, exactly one there-and-back, so that it loops without a jump.
    both = b""
    while len(both) < 2 * a.seconds * 32000 * 1.1:
        for w in voice.values():
            with wave.open(str(w)) as f: both += f.readframes(f.getnframes())
    with wave.open(str(work / "talk.wav"), "wb") as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(16000); f.writeframes(both)
    save(lips.speak(work / "talk.wav", len(lips.frames)), out / "talk.mp4")
    for i, (name, wav) in enumerate(voice.items(), 1): save(lips.speak(wav), out / f"{name}.mp4", wav); print(f"{i}/{len(voice)} {name}", flush=True)
    done = sorted(f.stem for f in out.glob("*.mp4") if f.stem not in ("idle", "talk"))
    (out / "manifest.json").write_text(json.dumps({"name": a.consent.split()[0], "idle": "idle.mp4", "talk": "talk.mp4", "sentences": done}, ensure_ascii=False, indent=1), encoding="utf-8")
    if missing: print("No sound for:", ", ".join(missing), "- the drawn or talking loop is used there.")
    print(f"{len(done)} sentences, {sum(f.stat().st_size for f in out.iterdir()) / 1e6:.1f} MB in {out}/")

if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); sub = p.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("check"); r = sub.add_parser("render")
    for q in (c, r): q.add_argument("video"); q.add_argument("--seconds", type=float, default=6)
    r.add_argument("--start", type=float); r.add_argument("--consent", default=""); r.add_argument("--voice", default="djelia"); r.add_argument("--out", default="voice-face"); r.add_argument("--only"); r.add_argument("--all", action="store_true")
    r.add_argument("--phrases", default=str(pathlib.Path(__file__).resolve().parents[2] / "APP_shopper_and_buyer/src/pages/voice/phrases.js")); r.add_argument("--repo", default="MuseTalk"); r.add_argument("--models", default="models"); r.add_argument("--force", action="store_true")
    a = p.parse_args(); (check if a.cmd == "check" else render)(a)
