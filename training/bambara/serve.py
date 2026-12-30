"""Serve our trained model in the shape the Yobou API expects (VOICE_ASR_URL).

    pip install "nemo_toolkit[asr]" fastapi uvicorn   (+ ffmpeg)
    MODEL=yobou-bambara.nemo KEY=secret uvicorn serve:app --port 8080

Not yet run: written against NeMo's documented API, to be checked on the GPU
machine when the first model exists.
"""
import os, subprocess, tempfile
from fastapi import FastAPI, Header, HTTPException, Request
import nemo.collections.asr as nemo_asr

path = os.environ.get("MODEL", "RobotsMali/soloba-ctc-0.6b-v3")
model = nemo_asr.models.ASRModel.restore_from(path) if path.endswith(".nemo") else nemo_asr.models.ASRModel.from_pretrained(path)
model.eval()
app = FastAPI()

@app.post("/")
async def listen(request: Request, authorization: str = Header("")):
    if os.environ.get("KEY") and authorization != f"Bearer {os.environ['KEY']}": raise HTTPException(401)
    with tempfile.NamedTemporaryFile(suffix=".wav") as wav:  # deleted straight away
        run = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", "pipe:0", "-ac", "1", "-ar", "16000", wav.name], input=await request.body())
        if run.returncode: raise HTTPException(400, "unreadable audio")
        out = model.transcribe([wav.name])[0]
    return {"text": getattr(out, "text", out)}
