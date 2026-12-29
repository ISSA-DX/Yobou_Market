"""Rebuild Yobou_face.ipynb from make_face.py and the app's phrases.js.
Run after changing either:  python build_notebook.py
"""
import json, pathlib, sys
here = pathlib.Path(__file__).resolve().parent; sys.modules.setdefault("cv2", type(sys)("cv2")); sys.modules.setdefault("numpy", type(sys)("numpy"))
from make_face import phrases
book = phrases(str(here.parents[1] / "APP_shopper_and_buyer/src/pages/voice/phrases.js"))
PINS = "torch==2.6.0 torchvision==0.21.0 diffusers==0.32.2 transformers==4.48.3 accelerate==1.3.0 huggingface_hub==0.27.1 mediapipe==0.10.21 opencv-contrib-python-headless==4.10.0.84 librosa==0.10.2.post1 soundfile einops tqdm"
MUSETALK = (here / "musetalk.commit").read_text().strip()
md = lambda t: {"cell_type": "markdown", "metadata": {}, "source": t}
code = lambda t, title: {"cell_type": "code", "metadata": {"cellView": "form"}, "execution_count": None, "outputs": [], "source": f"#@title {title}\n{t}"}
cells = [
 md("# Yobou: a real person who talks\nPress the round ▶ button of each step, from top to bottom, and wait until it finishes.\n\n"
    "**Before starting:** menu *Runtime → Change runtime type → T4 GPU → Save*. You need the video of the person, their written agreement, and a Djelia key (or your own recordings)."),
 code(f"""!nvidia-smi -L || echo "NO GPU: choose Runtime > Change runtime type > T4 GPU, then start again"
!pip -q install uv
!uv venv -q -p 3.12 /content/env
!uv pip install -q -p /content/env/bin/python {PINS}
!git clone -q https://github.com/TMElyralab/MuseTalk && git -C MuseTalk checkout -q {MUSETALK}
get = '''from huggingface_hub import hf_hub_download as g
for repo, folder, files in [("TMElyralab/MuseTalk", "models", ["musetalkV15/musetalk.json", "musetalkV15/unet.pth"]), ("stabilityai/sd-vae-ft-mse", "models/sd-vae", ["config.json", "diffusion_pytorch_model.bin"]), ("openai/whisper-tiny", "models/whisper", ["config.json", "pytorch_model.bin", "preprocessor_config.json"])]:
    for f in files: g(repo, f, local_dir=folder); print("ok", f)'''
open("get.py", "w").write(get)
!/content/env/bin/python get.py""", "Step 1: install (the longest step)"),
 {"cell_type": "code", "metadata": {"cellView": "form"}, "execution_count": None, "outputs": [], "source": "%%writefile make_face.py\n" + (here / "make_face.py").read_text(encoding="utf-8")},
 {"cell_type": "code", "metadata": {"cellView": "form"}, "execution_count": None, "outputs": [], "source": "%%writefile phrases.json\n" + json.dumps(book, ensure_ascii=False, indent=0)},
 code("""from google.colab import files
import os, shutil
up = files.upload(); name = next(iter(up)); video = "person" + os.path.splitext(name)[1].lower(); shutil.move(name, video)
!/content/env/bin/python make_face.py check $video""", "Step 2: choose the video, and check it"),
 code("""voice = "Djelia" #@param ["Djelia", "My own recordings"]
import os, getpass
if voice == "Djelia":
    os.environ["DJELIA_API_KEY"] = getpass.getpass("Djelia key (hidden): ").strip(); source = "djelia"
else:
    from google.colab import files
    os.makedirs("recordings", exist_ok=True); source = "recordings"
    print("Choose all the sound files. Names as in the filming list, for example 44_greeting_issa.m4a")
    for n, data in files.upload().items(): open(f"recordings/{n}", "wb").write(data)""", "Step 3: the voice"),
 code("""person_who_agreed_in_writing = "" #@param {type:"string"}
import shlex
who = shlex.quote(person_who_agreed_in_writing)
!/content/env/bin/python make_face.py render $video --phrases phrases.json --voice $source --consent $who --only greetingIssa --out try
from IPython.display import Video, display
import os
if os.path.exists("try/44_greeting_issa.mp4"): display(Video("try/44_greeting_issa.mp4", embed=True, width=360))""", "Step 4: try ONE sentence. Look at the lips and the teeth before going on"),
 code("""sentences = "The 20 most used" #@param ["The 20 most used", "All"]
extra = "--all" if sentences == "All" else ""
!/content/env/bin/python make_face.py render $video --phrases phrases.json --voice $source --consent $who $extra --out voice-face
!rm -f voice-face.zip && zip -qr voice-face.zip voice-face
from google.colab import files
files.download("voice-face.zip")""", "Step 5: make all the clips and download them"),
 md("Send `voice-face.zip` to Claude, or unzip it into `APP_shopper_and_buyer/public/`. The real person then replaces the drawing by itself."),
]
nb = {"nbformat": 4, "nbformat_minor": 0, "metadata": {"accelerator": "GPU", "colab": {"provenance": [], "gpuType": "T4"}, "kernelspec": {"name": "python3", "display_name": "Python 3"}}, "cells": cells}
for c in cells: c["source"] = c["source"].splitlines(keepends=True)
(here / "Yobou_face.ipynb").write_text(json.dumps(nb, ensure_ascii=False, indent=1), encoding="utf-8"); print(f"{len(book)} sentences, {len(cells)} cells")
