"""Holt aktuelle Daten der ZSC Lions und speichert sie als JSON in site/data/.

Quelle ist die offizielle Club-Website (zsclions.ch). Es werden nur Fakten
(Resultate, Tabelle, Statistiken) und Schlagzeilen mit Link übernommen.
Nur Python-Standardbibliothek, damit nichts installiert werden muss.
"""

import html
import json
import re
import sys
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path

BASE = "https://www.zsclions.ch"
OUT = Path(__file__).resolve().parent.parent / "site" / "data"
UA = "Mozilla/5.0 (compatible; ZSC-Fanseite/1.0)"


def fetch(url: str) -> str:
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read().decode("utf-8", errors="replace")


def clean(text: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(text)).strip()


def strip_tags(fragment: str) -> str:
    return clean(re.sub(r"<[^>]+>", " ", fragment))


def data_src_urls(page_html: str) -> list[str]:
    return [html.unescape(u) for u in re.findall(r'data-src="([^"]+)"', page_html)]


def abs_url(path: str) -> str:
    return path if path.startswith("http") else BASE + path


# ---------- Tabellen-Parser (für <table>) ----------

class TableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tables = []
        self._row = None
        self._cell = None
        self._img = None

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "table":
            self.tables.append([])
        elif tag == "tr" and self.tables:
            self._row = {"cells": [], "logo": None}
        elif tag in ("td", "th") and self._row is not None:
            self._cell = []
        elif tag == "img" and self._row is not None and not self._row["logo"]:
            self._row["logo"] = a.get("src")

    def handle_endtag(self, tag):
        if tag in ("td", "th") and self._cell is not None and self._row is not None:
            self._row["cells"].append(clean(" ".join(self._cell)))
            self._cell = None
        elif tag == "tr" and self._row is not None:
            if self._row["cells"]:
                self.tables[-1].append(self._row)
            self._row = None

    def handle_data(self, data):
        if self._cell is not None:
            self._cell.append(data)


def parse_tables(fragment: str):
    p = TableParser()
    p.feed(fragment)
    return p.tables


# ---------- Tabelle (Rangliste) ----------

def get_standings():
    page = fetch(BASE + "/1-mannschaft/tabelle/")
    urls = [u for u in data_src_urls(page) if "TeamTable" in u]
    if not urls:
        raise RuntimeError("Tabellen-URL nicht gefunden")
    tables = parse_tables(fetch(urls[0]))
    rows = max(tables, key=len)
    header = ["RT"] + rows[0]["cells"][1:]  # erste Zelle enthält Rang + Team
    result = []
    for r in rows[1:]:
        c = r["cells"]
        if len(c) < len(header):
            continue
        entry = dict(zip(header, c))
        m = re.match(r"(\d+)\s+(.*)", entry["RT"])
        if not m:
            continue
        result.append({
            "rank": int(m.group(1)),
            "team": m.group(2),
            "gp": int(entry["GP"]),
            "pts": int(entry["PTS"]),
            "diff": int(entry["GDF"]),
            "w": int(entry["W"]),
            "otw": int(entry["OTW"]),
            "sow": int(entry["SOW"]),
            "sol": int(entry["SOL"]),
            "otl": int(entry["OTL"]),
            "l": int(entry["L"]),
            "gf": int(entry["GF"]),
            "ga": int(entry["GA"]),
        })
    return result


# ---------- Spielplan / Resultate ----------

GAME_RE = re.compile(r'<li class="c-gamecenter-list__item[^"]*"[^>]*>(.*?)</li>\s*(?=<li class="c-gamecenter-list__item|</ul>)', re.S)


def first(pattern, text, default=""):
    m = re.search(pattern, text, re.S)
    return m.group(1) if m else default


def parse_game(block: str):
    date = strip_tags(first(r'c-gamecenter-list__date[^>]*>(.*?)</div>', block))
    time = strip_tags(first(r'c-gamecenter-list__time[^>]*>(.*?)</div>', block)).replace(" UHR", "")
    home = strip_tags(first(r'c-gamecenter-list__home-team.*?<h5[^>]*>(.*?)</h5>', block))
    guest = strip_tags(first(r'c-gamecenter-list__guest-team.*?<h5[^>]*>(.*?)</h5>', block))
    league = strip_tags(first(r'c-gamecenter-list__league[^>]*>(.*?)</div>\s*</div>', block))
    score = strip_tags(first(r'c-gamecenter-list__score u-[^"]*"[^>]*>(.*?)</div>', block)).replace(" ", "")
    detail = strip_tags(first(r'c-gamecenter-list__score-detail[^>]*>(.*?)</div>', block))
    detail = re.sub(r"\s*/\s*", " / ", detail)

    m = re.search(r"(\d{2})\.(\d{2})\.(\d{2})", date)
    iso = None
    if m:
        d, mo, y = m.groups()
        hh, mm = (time.split(":") + ["00"])[:2] if ":" in time else ("00", "00")
        iso = f"20{y}-{mo}-{d}T{hh.zfill(2)}:{mm[:2]}"
    played = bool(re.match(r"^\d+:\d+$", score))
    hs, gs = (score.split(":") if played else (None, None))
    return {
        "date": iso,
        "dateLabel": date,
        "time": time,
        "league": league,
        "home": home,
        "guest": guest,
        "played": played,
        "homeScore": int(hs) if played else None,
        "guestScore": int(gs) if played else None,
        "periods": detail,
        "overtime": "n.V" in detail,
        "shootout": "n.P" in detail,
    }


def get_games():
    page = fetch(BASE + "/1-mannschaft/spielplan/")
    urls = [u for u in data_src_urls(page) if "cloaderListAll" in u]
    if not urls:
        raise RuntimeError("Spielplan-URL nicht gefunden")
    frag = fetch(urls[0])
    games = [parse_game(b) for b in GAME_RE.findall(frag)]
    games = [g for g in games if g["date"]]
    games.sort(key=lambda g: g["date"])
    return games


# ---------- Spieler-Statistik ----------

def get_player_stats():
    page = fetch(BASE + "/1-mannschaft/statistik/")
    tables = parse_tables(page)
    skaters, goalies = [], []
    for t in tables:
        if not t:
            continue
        header = t[0]["cells"]
        if not header or "NAME" not in header[0]:
            continue
        # Die erste Zelle enthält Nummer + Name ("62 Denis Malgin")
        header = ["NR.", "NAME"] + header[1:]
        rows = []
        for r in t[1:]:
            c = r["cells"]
            m = re.match(r"(\d*)\s*(.*)", c[0]) if c else None
            if not m or len(c) < len(header) - 1:
                continue
            rows.append(dict(zip(header, [m.group(1), m.group(2)] + c[1:])))
        if "SVS%" in header:
            for r in rows:
                goalies.append({
                    "nr": r["NR."], "name": r["NAME"], "gp": int(r["SP"]),
                    "sa": int(r["SA"]), "ga": int(r["GA"]), "svs": int(r["SVS"]),
                    "svsPct": r["SVS%"], "min": r["MIP"].replace("'", ""),
                })
        else:
            for r in rows:
                skaters.append({
                    "nr": r["NR."], "name": r["NAME"], "gp": int(r["SP"]),
                    "g": int(r["G"]), "a": int(r["A"]), "pts": int(r["PTS"]),
                    "pim": int(r["PIM"]), "plusMinus": int(r["+/-"]),
                    "sog": int(r["SOG"]), "toi": r.get("TOI/GP", ""),
                })
    # Team-Kennzahlen aus dem Text der Seite
    team = {}
    text = strip_tags(page)
    patterns = {
        "shots": r"Schüsse aufs Tor (\d+) Erzielte Tore",
        "goals": r"Erzielte Tore (\d+) Schusseffizienz",
        "shotPct": r"Schusseffizienz ([\d.]+%)",
        "ppPct": r"Powerplaytore ([\d.]+%)",
        "pkPct": r"Penaltykilling in % ([\d.]+%)",
    }
    for key, pat in patterns.items():
        m = re.search(pat, text)
        if m:
            team[key] = m.group(1)
    m = re.search(r"Saison (\d{4}/\d{2})", text)
    season = m.group(1) if m else ""
    skaters.sort(key=lambda p: (-p["pts"], -p["g"]))
    return {"season": season, "team": team, "skaters": skaters, "goalies": goalies}


# ---------- News ----------

NEWS_RE = re.compile(
    r'<time datetime="([\d-]+)">.*?href="/news/newsroom/[^"]*"><span>([^<]*)</span>.*?'
    r'<a class="c-card__link" title="([^"]*)" href="([^"]+)"',
    re.S,
)


def get_news(limit=12):
    page = fetch(BASE + "/news/newsroom/")
    seen, items = set(), []
    for date, cat, title, href in NEWS_RE.findall(page):
        url = abs_url(href)
        if url in seen:
            continue
        seen.add(url)
        items.append({"date": date, "category": clean(cat), "title": clean(title), "url": url})
        if len(items) >= limit:
            break
    return items


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = {
        "standings": get_standings,
        "games": get_games,
        "players": get_player_stats,
        "news": get_news,
    }
    failed = []
    for name, fn in jobs.items():
        try:
            data = fn()
            (OUT / f"{name}.json").write_text(json.dumps(data, ensure_ascii=False, indent=1), encoding="utf-8")
            print(f"ok   {name}")
        except Exception as e:  # alte Daten bleiben stehen, wenn eine Quelle ausfällt
            failed.append(name)
            print(f"FAIL {name}: {e}", file=sys.stderr)
    meta = {"updated": datetime.now(timezone.utc).isoformat(timespec="minutes"), "failed": failed}
    (OUT / "meta.json").write_text(json.dumps(meta), encoding="utf-8")
    if len(failed) == len(jobs):
        sys.exit(1)


if __name__ == "__main__":
    main()
