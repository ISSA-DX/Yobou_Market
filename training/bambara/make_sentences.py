"""Write sentences.csv: what shoppers should say when recording training data.

The Bambara is a draft built from docs/BAMBARA-VOICE.md. A native speaker
corrects the CSV before anyone records.   python make_sentences.py
"""
import csv, pathlib

PRODUCTS = [("malo", "riz"), ("sukaro", "sucre"), ("tulu", "huile"), ("safunɛ", "savon"), ("jaba", "oignon"), ("bazin", "bazin"), ("fini", "tissu"),
            ("sabara", "chaussures"), ("telefɔni", "téléphone"), ("nɔnɔ", "lait"), ("te", "thé"), ("jɛgɛ", "poisson")]
NUMBERS = ["kelen", "fila", "saba", "naani", "duuru", "wɔɔrɔ", "wolonwula", "segin", "kɔnɔntɔn", "tan"]
rows = []
def add(intent, bm, fr, expect=""): rows.append([f"{len(rows) + 1:03d}", intent, bm, fr, expect])

for i, (bm, fr) in enumerate(PRODUCTS):
    add("search", f"N bɛ {bm} ɲini", f"Je cherche {fr}", fr)
    if i % 2 == 0: add("search", f"I bɛ {bm} feere wa?", f"Vendez-vous {fr} ?", fr)
    if i % 3 == 0: add("price", f"{bm.capitalize()} sɔngɔ ye joli ye?", f"Combien coûte {fr} ?", fr)
for n, bm in enumerate(NUMBERS, 1): add("quantity", bm.capitalize(), str(n), str(n))
# The two words that decide about money are recorded most, alone and in noise.
for _ in range(4): add("yes", "Ɔwɔ", "oui", "yes")
for _ in range(4): add("no", "Ayi", "non", "no")
for bm, fr, intent in [("Ban", "annuler", "cancel"), ("N t'a fɛ tugun", "je n'en veux plus", "cancel"), ("Fɛn wɛrɛ", "autre chose", "more"), ("N b'a fɛ ka san sisan", "je veux acheter maintenant", "buy"),
                       ("A bɔ", "enlève-le", "remove"), ("Sɔngɔ ka gelen", "c'est cher", "too_expensive"), ("Segin k'a fɔ", "répète", "repeat"), ("N bɛ mɔgɔ dɔ fɛ", "je veux une personne", "human"),
                       ("A bɛ na tuma jumɛn?", "ça arrive quand ?", "delivery"), ("N bɛ sara cogo di?", "comment je paie ?", "payment")]: add(intent, bm, fr, intent)
for q in ["Kalaban, sugu kɛrɛfɛ", "Badalabugu, misiri kɛrɛfɛ", "Lafiabugu, lekɔli ɲɛfɛ"]: add("place", q, q, "place")

out = pathlib.Path(__file__).with_name("sentences.csv")
with out.open("w", newline="", encoding="utf-8") as f:
    w = csv.writer(f); w.writerow(["id", "intent", "bambara", "french", "expected"]); w.writerows(rows)
print(f"{len(rows)} sentences -> {out.name}")
