#!/usr/bin/env python3
"""Generate FREE AI voice sample MP3s (gTTS, no paid service/card).
French AI voice reading Issa's Bambara ASR transcripts. Sample only;
Issa clean recordings in public/voice-prompts/ replace these.
Usage: pip install gTTS && python3 scripts/generate-ai-voice-sample.py
"""
from gtts import gTTS
import os
PHRASES = {
 "01_greeting.mp3":"Assalamualaikum. Idanse yobu sukuka.",
 "02_what_seek.mp3":"Ibemuninina.",
 "04_found.mp3":"Nyenin soro.",
 "05_price_is.mp3":"Asongo ye drome biduru ye.",
 "06_want_buy.mp3":"Ibe feka asanwa.",
 "11_how_many.mp3":"Iba denjolife.",
 "12_phone.mp3":"Ega telefon nimero ye juman ye?",
 "14_quartier.mp3":"Iba fe anga ti ka minan diima yoro jumen na. Ika karche.",
 "17_total_cod.mp3":"Iga minan sanen belajele ye ni drome biduru ye.",
 "17b_cod.mp3":"Niga minantara dima wakati mina ibe soro ka wari sara cash la.",
 "18_confirm.mp3":"Iko chogo diola. Ibata wa.",
 "19_order_received.mp3":"Awo. Komandi sorola.",
 "20_not_understood.mp3":"Haketo mafamiya itesegakan tukuni wa doni doni wa.",
}
out = os.path.join(os.path.dirname(__file__), "..", "APP_shopper_and_buyer/public/voice-prompts-sample")
os.makedirs(out, exist_ok=True)
for fn, text in PHRASES.items():
    gTTS(text, lang="fr").save(os.path.join(out, fn)); print(fn)
