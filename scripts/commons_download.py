"""Einmaliges Hilfsskript: lädt ausgewählte, frei lizenzierte Commons-Bilder (960 px) für den Zeitstrahl herunter."""
import json, re, time, urllib.parse, urllib.request
from pathlib import Path

UA = "Zueri1930-Fanseite/1.0 (unofficial fan site; GitHub Actions)"
OUT = Path("site/img/geschichte"); OUT.mkdir(parents=True, exist_ok=True)
FILES = json.load(open("scripts/commons_wanted.json"))
cand = {}
for v in json.load(open("scripts/commons_candidates.json")).values():
    if isinstance(v, dict) and "error" not in v: cand.update(v)
credits = {}
for key, title in FILES.items():
    m = cand.get("File:" + title)
    if not m or not m.get("thumb"):
        print("fehlt", title); continue
    url = re.sub(r"/\d+px-", "/960px-", m["thumb"])
    time.sleep(3)
    try:
        data = urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60).read()
    except Exception as e:
        print("FAIL", title, e); continue
    ext = ".png" if url.lower().endswith(".png") else ".jpg"
    (OUT / (key + ext)).write_bytes(data)
    credits[key] = {"file": key + ext, "title": title, "page": m["page"], "license": m["license"],
                    "artist": re.sub(r"<[^>]+>", "", m["artist"]).strip()}
    print("ok", key, title)
json.dump(credits, open(OUT / "credits.json", "w"), ensure_ascii=False, indent=1)
