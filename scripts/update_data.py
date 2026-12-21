"""Holt aktuelle Daten der ZSC Lions und speichert sie als JSON in site/data/.

Quelle ist die offizielle Club-Website (zsclions.ch). Es werden nur Fakten
(Resultate, Tabelle, Statistiken) und Schlagzeilen mit Link übernommen.
Nur Python-Standardbibliothek, damit nichts installiert werden muss.
"""

import html
import json
import os
import re
import sys
import time
import urllib.request
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from zoneinfo import ZoneInfo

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

GAME_RE = re.compile(r'(<li class="c-gamecenter-list__item[^"]*"[^>]*>.*?</li>)\s*(?=<li class="c-gamecenter-list__item|</ul>)', re.S)


def first(pattern, text, default=""):
    m = re.search(pattern, text, re.S)
    return m.group(1) if m else default


def parse_game(block: str):
    game_id = first(r'data-ext-id="(\d+)"', block) or first(r'/spielplan/detail/(\d+)/', block)
    detail_path = first(r'href="(/1-mannschaft/spielplan/detail/\d+/)"', block) or None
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
        "id": game_id,
        "detail": detail_path,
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
# Drei Quellen, jeweils nur Titel + Link + Quelle (keine Artikeltexte):
#  1. zsclions.ch Newsroom, nur Artikel zur 1. Mannschaft
#  2. National League (RSS), nur Meldungen mit ZSC-Bezug (z.B. Sperren, Bussen)
#  3. SRF Sport, nur Artikel mit ZSC-Bezug

CLUB_SKIP = {"Frauen", "Fun", "TV", "Lions TV", "Highlights", "Nachwuchs", "GCK Lions", "Business", "Gastronomie", "Jobs"}
DISCIPLINE_RE = re.compile(r"Spielsperre|Busse|gebüsst|Verfahren|Disziplinar|Sperre", re.I)
ZSC_RE = re.compile(r"\bZSC\b|ZSC Lions|Zürcher Löwen", re.I)


def roster_names():
    f = OUT / "players.json"
    if not f.exists():
        return []
    d = json.loads(f.read_text(encoding="utf-8"))
    return [p["name"] for p in d.get("skaters", []) + d.get("goalies", []) if " " in p["name"]]


def club_news():
    page = fetch(BASE + "/news/newsroom/zsc-lions/")
    items = []
    for card in re.split(r'<div class="c-card c-card--news', page)[1:]:
        date = first(r'datetime="([\d-]+)"', card)
        tags = [clean(x) for x in re.findall(r'href="/news/newsroom/[^"]*"><span>([^<]*)</span>', card)]
        title = clean(first(r'c-card__link" title="([^"]*)"', card))
        href = first(r'c-card__link" title="[^"]*" href="([^"]+)"', card)
        if not (date and title and href) or "ZSC Lions" not in tags or CLUB_SKIP & set(tags):
            continue
        cat = next((t for t in tags if t not in {"ZSC Lions", "Artikel", "Matchbilder"} and not re.match(r"\d{4}/\d{2}", t)), "News")
        items.append({"date": date, "title": title, "url": abs_url(href), "source": "ZSC Lions", "category": cat})
    return items


def league_news(names):
    xml = fetch("https://www.nationalleague.ch/rss-feed/")
    items = []
    for it in re.findall(r"<item>(.*?)</item>", xml, re.S)[:150]:
        def tag(k):
            v = first(rf"<{k}>(.*?)</{k}>", it)
            return clean(re.sub(r"<!\[CDATA\[|\]\]>", "", v))
        title, link, desc = tag("title"), tag("link"), strip_tags(html.unescape(tag("description")))
        text = f"{title} {desc}"
        if not (ZSC_RE.search(text) or any(n in text for n in names)):
            continue
        try:
            date = datetime.strptime(tag("pubDate")[:25].strip(), "%a, %d %b %Y %H:%M:%S").date().isoformat()
        except ValueError:
            continue
        if (datetime.now().date() - datetime.fromisoformat(date).date()).days > 120:
            continue
        cat = "Disziplinar" if DISCIPLINE_RE.search(title) else "Liga"
        items.append({"date": date, "title": title, "url": link, "source": "National League", "category": cat})
    return items


def srf_news(names):
    page = fetch("https://www.srf.ch/sport/eishockey/national-league")
    items = []
    for a in re.findall(r'<a href="(/sport/eishockey/[^"]+)"\s+class="teaser[^"]*"([^>]*)>(.*?)</a>', page, re.S):
        href, attrs, body = a
        title = clean(html.unescape(first(r'data-title="([^"]*)"', attrs)))
        date = first(r'data-date-published="(\d{4}-\d{2}-\d{2})', attrs)
        kicker = clean(first(r'teaser__kicker-text">(.*?)</span>', body))
        text = f"{kicker} {title}"
        if not title or not date or not (ZSC_RE.search(text) or re.search(r"\bLions\b", text) or "zsc" in href):
            continue
        items.append({"date": date, "title": title, "url": "https://www.srf.ch" + href, "source": "SRF Sport", "category": "Bericht"})
    return items


def get_news(limit=40):
    names = roster_names()
    items, failed = [], []
    for name, fn in [("club", club_news), ("league", lambda: league_news(names)), ("srf", lambda: srf_news(names))]:
        try:
            items += fn()
        except Exception as e:  # eine ausgefallene Quelle soll die anderen nicht blockieren
            failed.append(name)
            print(f"News-Quelle {name} fehlgeschlagen: {e}", file=sys.stderr)
    if len(failed) == 3:
        raise RuntimeError("alle News-Quellen fehlgeschlagen")
    seen, out = set(), []
    for it in sorted(items, key=lambda x: x["date"], reverse=True):
        if it["url"] in seen:
            continue
        seen.add(it["url"])
        out.append(it)
    return out[:limit]


# ---------- Spiel-Details (Tore, Strafen, Statistik) ----------

EVENT_RE = re.compile(r'<div class="c-score c-score--(home|guest)">(.*?)</li>', re.S)


def period_of(clock: str) -> str:
    m = re.match(r"(\d+):(\d+)", clock)
    if not m:
        return ""
    minute = int(m.group(1))
    return "1" if minute < 20 else "2" if minute < 40 else "3" if minute < 60 else "OT"


def parse_events(frag: str):
    events = []
    for side, body in EVENT_RE.findall(frag):
        clock = strip_tags(first(r'c-score__time[^>]*>(.*?)</div>\s*</div>', body))
        player = strip_tags(first(r'<b>(.*?)</b>', body))
        text = strip_tags(first(r'c-score__text[^>]*>(.*?)</div>\s*</div>', body))
        rest = text[len(player):].strip() if text.startswith(player) else text
        state = re.sub(r"<svg.*?</svg>", "", first(r'c-score__state[^>]*>(.*?)</div>', body), flags=re.S)
        label = strip_tags(first(r'class="u-sr-only">([^<]+)<', body))
        score = strip_tags(state)
        ev = {"time": clock, "period": period_of(clock), "team": side, "player": player}
        if re.fullmatch(r"\d+:\d+", score):
            ev["type"] = "goal"
            ev["score"] = score
            ev["assists"] = [a.strip() for a in rest.strip("() ").split(",") if a.strip()] if rest.startswith("(") else []
        elif "Torhüter" in label or "Torhüter" in body:
            ev["type"] = "goalie"
            ev["note"] = rest.strip("() ")
        else:
            m = re.match(r"\((\d+)'?,?\s*(.*?)\)", rest)
            ev["type"] = "penalty"
            ev["minutes"] = int(m.group(1)) if m else None
            ev["reason"] = m.group(2) if m else rest.strip("() ")
        events.append(ev)
    return events


def nums_after(text: str, label: str, count: int):
    i = text.find(label)
    if i < 0:
        return None
    vals = re.findall(r"(\d+:\d+)|(\d+(?:\.\d+)?)\s*%?", text[i + len(label):])
    out = [a or b for a, b in vals][:count]
    return out if len(out) == count else None


def parse_team_stats(frag: str):
    text = strip_tags(frag)
    st = {}
    m = re.search(r"(\d+) Schüsse aufs Tor (\d+) (\d+) Schüsse neben das Tor (\d+) (\d+) Geblockte Schüsse (\d+) "
                  r"(\d+) Gewonnene Bullys (\d+) (\d+) Strafminuten (\d+) (\d+) Powerplaytore (\d+)", text)
    if m:
        v = list(map(int, m.groups()))
        st.update({"sog": v[0:2], "missed": v[2:4], "blocked": v[4:6], "faceoffs": v[6:8], "pim": v[8:10], "ppg": v[10:12]})
    hdr = re.search(r"SOG Total((?: SOG (?:\dP|OT|SO))+)", text)
    if hdr:
        cols = ["Total"] + re.findall(r"SOG (\dP|OT|SO)", hdr.group(1))
        vals = nums_after(text, hdr.group(0), 2 * len(cols))
        if vals:
            n = len(cols)
            st["sogByPeriod"] = {"labels": cols[1:], "home": list(map(int, vals[1:n])), "guest": list(map(int, vals[n + 1:]))}
    hdr = re.search(r"FO% Total((?: FO% (?:\dP|OT|SO))+)", text)
    if hdr:
        n = 1 + hdr.group(1).count("FO%")
        vals = nums_after(text, hdr.group(0), 2 * n)
        if vals:
            st["foPct"] = [float(vals[0]), float(vals[n])]
    vals = nums_after(text, "PPT PP OP", 4)
    if vals:
        st["ppTime"] = [vals[0], vals[2]]
        st["ppOpp"] = [int(vals[1]), int(vals[3])]
    vals = nums_after(text, "PPG PP % PP GA", 6)
    if vals:
        st["ppPct"] = [float(vals[1]), float(vals[4])]
    vals = nums_after(text, "PK SI PK GA PK %", 6)
    if vals:
        st["pkPct"] = [float(vals[2]), float(vals[5])]
    m = re.search(r"Statistiken (\S+) (\S+) SOG", text)
    if m:
        st["abbr"] = [m.group(1), m.group(2)]
    return st


def parse_extras(frag: str):
    out = {}
    best = []
    for num, name in re.findall(r'c-box-game-player__number[^>]*>(\d+)</span>\s*<span class="c-box-game-player__name[^>]*>(.*?)</span>', frag, re.S):
        best.append({"nr": num, "name": strip_tags(name.replace("<br>", " "))})
    out["bestPlayers"] = best
    text = strip_tags(frag)
    m = re.search(r"ZUSCHAUER ([\d'’]+) (.*?) SCHIEDSRICHTER (.*?) LINIENRICHTER (.*?)$", text)
    if m:
        out["spectators"] = m.group(1).replace("'", "’")
        out["arena"] = m.group(2)
        out["referees"] = m.group(3)
        out["linesmen"] = m.group(4).strip()
    return out


def get_game_detail(path: str):
    page = fetch(abs_url(path))
    urls = {}
    for u in data_src_urls(page):
        m = re.search(r"action%5D=(\w+)", u)
        if m and "cloaderGameDetail" in u:
            urls[m.group(1)] = abs_url(u)
    if "cloaderTelegram" not in urls:
        raise RuntimeError("keine Detaildaten")
    tele = fetch(urls["cloaderTelegram"])
    detail = {"events": parse_events(tele)}
    detail.update(parse_extras(tele))
    if "cloaderStatisticsTeam" in urls:
        detail["stats"] = parse_team_stats(fetch(urls["cloaderStatisticsTeam"]))
    return detail


def update_game_details(games, max_new=40):
    """Lädt Details für gespielte Spiele. Bereits gespeicherte Spiele (älter als 3 Tage) werden nicht neu geladen."""
    folder = OUT / "games"
    folder.mkdir(exist_ok=True)
    now = datetime.now(ZoneInfo("Europe/Zurich")).replace(tzinfo=None)  # Spielzeiten sind Schweizer Zeit
    fetched = 0
    for g in games:
        if not g["played"] or not g.get("detail") or not g.get("id"):
            continue
        f = folder / f"{g['id']}.json"
        age_days = (now - datetime.fromisoformat(g["date"])).days if g["date"] else 99
        if f.exists() and age_days > 3:
            g["hasDetail"] = True
            continue
        if fetched >= max_new:
            g["hasDetail"] = f.exists()
            continue
        try:
            d = get_game_detail(g["detail"])
            f.write_text(json.dumps(d, ensure_ascii=False, indent=1), encoding="utf-8")
            g["hasDetail"] = True
            fetched += 1
            time.sleep(0.5)  # Server schonen
        except Exception as e:
            g["hasDetail"] = f.exists()
            print(f"Detail {g['id']} fehlgeschlagen: {e}", file=sys.stderr)
    print(f"ok   details ({fetched} neu geladen)")


# ---------- Team-Logos ----------

LOGO_DIR = OUT.parent / "logos"


def slug(name: str) -> str:
    import unicodedata
    n = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", n).strip("-")


def update_logos():
    """Speichert die Team-Logos lokal (site/logos/<team>.png) und gibt die Zuordnung zurück."""
    LOGO_DIR.mkdir(exist_ok=True)
    found = {}
    for path in ["/1-mannschaft/tabelle/", "/1-mannschaft/spielplan/"]:
        page = fetch(BASE + path)
        for u in data_src_urls(page)[:1]:
            frag = fetch(u)
            for tag in re.findall(r"<img\b[^>]*>", frag, re.S):
                alt = first(r'alt="([^"]+)"', tag)
                src = first(r'(\S+) 2x', tag) or first(r'src="([^"]+)"', tag)
                if "/fileadmin/" in src and alt and alt not in found:
                    found[alt] = src
    mapping = {}
    for team, src in found.items():
        f = LOGO_DIR / f"{slug(team)}.png"
        if not f.exists():
            req = urllib.request.Request(abs_url(src), headers={"User-Agent": UA})
            with urllib.request.urlopen(req, timeout=30) as r:
                f.write_bytes(r.read())
        mapping[team] = f"logos/{f.name}"
    old = {}
    mfile = OUT / "logos.json"
    if mfile.exists():
        old = json.loads(mfile.read_text(encoding="utf-8"))
    old.update(mapping)
    return old


# ---------- Video-Zusammenfassungen (YouTube-Kanal der National League) ----------

YT_FEED = "https://www.youtube.com/feeds/videos.xml?channel_id=UCpcNPLRXF-DU2YzNAinU9wQ"

# Stichworte, an denen man einen Club im Videotitel erkennt
TEAM_KEYS = {
    "ZSC Lions": ["zsc", "zürich", "zurich"],
    "EV Zug": ["zug"],
    "HC Davos": ["davos", "hcd"],
    "SC Bern": ["bern", "scb"],
    "HC Lugano": ["lugano"],
    "Lausanne HC": ["lausanne"],
    "Genève-Servette HC": ["genève", "geneve", "servette", "gshc"],
    "Fribourg-Gottéron": ["fribourg", "gottéron", "gotteron"],
    "EHC Biel-Bienne": ["biel", "bienne"],
    "EHC Kloten": ["kloten"],
    "HC Ambri-Piotta": ["ambri", "ambrì"],
    "SCL Tigers": ["tigers", "langnau"],
    "SC Rapperswil-Jona Lakers": ["rapperswil", "lakers", "scrj"],
    "HC Ajoie": ["ajoie"],
}


def _has_team(title, team):
    t = title.lower()
    return any(re.search(r"(?<![a-zà-ü])" + re.escape(k) + r"(?![a-zà-ü])", t) for k in TEAM_KEYS.get(team, []))


def get_highlights(games):
    """Ordnet neue Videos aus dem Kanal-Feed den gespielten Spielen zu.
    Der Feed zeigt nur die letzten ~15 Videos, darum werden alte Treffer behalten."""
    path = OUT / "highlights.json"
    known = json.loads(path.read_text(encoding="utf-8")) if path.exists() else {}
    xml = fetch(YT_FEED)
    entries = []
    for e in re.findall(r"<entry>(.*?)</entry>", xml, re.S):
        vid = first(r"<yt:videoId>([^<]+)</yt:videoId>", e)
        title = html.unescape(first(r"<title>([^<]*)</title>", e) or "")
        pub = first(r"<published>([^<]+)</published>", e)
        if vid and pub:
            entries.append({"videoId": vid, "title": title, "published": pub[:10]})
    for g in games:
        if not g.get("played") or g["id"] in known or g["home"] not in TEAM_KEYS or g["guest"] not in TEAM_KEYS:
            continue
        day = datetime.fromisoformat(g["date"]).date()
        for v in entries:
            pub = datetime.fromisoformat(v["published"]).date()
            if 0 <= (pub - day).days <= 1 and _has_team(v["title"], g["home"]) and _has_team(v["title"], g["guest"]):
                known[g["id"]] = v
                break
    return known



def report_missing_highlights(games, known):
    """Meldet per GitHub-Issue (Fabio bekommt eine E-Mail), wenn 1 Tag nach einem Spiel kein Video gefunden wurde.
    Jedes Spiel wird nur einmal gemeldet."""
    token, repo = os.environ.get("GITHUB_TOKEN"), os.environ.get("GITHUB_REPOSITORY")
    path = OUT / "highlights_reported.json"
    reported = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
    now = datetime.now(ZoneInfo("Europe/Zurich")).replace(tzinfo=None)  # Spielzeiten sind Schweizer Zeit
    missing = []
    for g in games:
        if not g.get("played") or g["id"] in known or g["id"] in reported or g.get("league") != "NL":
            continue
        start = datetime.fromisoformat(g["date"])
        if timedelta(hours=26) <= now - start <= timedelta(days=4):
            missing.append(g)
    if not missing or not token or not repo:
        return
    for g in missing:
        body = (f"Für das Spiel **{g['home']} – {g['guest']}** vom {g['dateLabel']} "
                f"({g['homeScore']}:{g['guestScore']}) wurde 1 Tag nach dem Spiel kein Video auf dem "
                "YouTube-Kanal der National League gefunden.\n\nDie Seite zeigt für dieses Spiel deshalb keine Zusammenfassung. "
                "Du kannst diese Meldung schliessen, sobald du sie gesehen hast.")
        req = urllib.request.Request(
            f"https://api.github.com/repos/{repo}/issues", method="POST",
            data=json.dumps({"title": f"Kein Video gefunden: {g['home']} – {g['guest']} ({g['dateLabel']})", "body": body}).encode(),
            headers={"Authorization": f"Bearer {token}", "Accept": "application/vnd.github+json"})
        try:
            urllib.request.urlopen(req, timeout=20).read()
            reported.append(g["id"])
            print(f"Meldung erstellt: kein Video für {g['id']}")
        except Exception as e:
            print(f"FAIL Meldung {g['id']}: {e}", file=sys.stderr)
    path.write_text(json.dumps(reported), encoding="utf-8")


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    jobs = {
        "standings": get_standings,
        "games": get_games,
        "players": get_player_stats,
        "news": get_news,
        "logos": update_logos,
    }
    failed = []
    for name, fn in jobs.items():
        try:
            data = fn()
            if name == "games":
                update_game_details(data)
                try:
                    hl = get_highlights(data)
                    (OUT / "highlights.json").write_text(json.dumps(hl, ensure_ascii=False, indent=1), encoding="utf-8")
                    print(f"ok   highlights ({len(hl)})")
                    report_missing_highlights(data, hl)
                except Exception as e:
                    print(f"FAIL highlights: {e}", file=sys.stderr)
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
