"""Einmaliges Hilfsskript: sucht frei lizenzierte Bilder auf Wikimedia Commons für den Zeitstrahl
und speichert die Kandidaten (mit Urheber und Lizenz) in scripts/commons_candidates.json."""
import json, time, urllib.parse, urllib.request

UA = "Zueri1930-Fanseite/1.0 (unofficial fan site; GitHub Actions)"
API = "https://commons.wikimedia.org/w/api.php"
CATS = ["Category:ZSC Lions", "Category:ZSC Lions matches", "Category:ZSC Lions players", "Category:Hallenstadion",
        "Category:Swiss Life Arena", "Category:Dolder Kunsteisbahn", "Category:Kunsteisbahn Dolder", "Category:Spengler Cup",
        "Category:Victoria Cup", "Category:Champions Hockey League", "Category:Ice hockey in Zürich"]
SEARCH = ["ZSC Lions", "Zürcher Schlittschuh Club", "ZSC Eishockey", "Hallenstadion Eishockey", "Dolder Eisbahn", "ZSC Meister"]


def get(params):
    params.update(format="json")
    req = urllib.request.Request(API + "?" + urllib.parse.urlencode(params), headers={"User-Agent": UA})
    time.sleep(1.5)
    return json.load(urllib.request.urlopen(req, timeout=30))


def collect(gen):
    out = {}
    base = dict(action="query", prop="imageinfo", iiprop="url|extmetadata", iiurlwidth=1200,
                iiextmetadatafilter="Artist|LicenseShortName|DateTimeOriginal|ImageDescription")
    base.update(gen)
    d = get(base)
    for p in d.get("query", {}).get("pages", {}).values():
        ii = (p.get("imageinfo") or [{}])[0]
        md = ii.get("extmetadata", {})
        out[p["title"]] = {"thumb": ii.get("thumburl"), "page": ii.get("descriptionurl"),
                           "artist": md.get("Artist", {}).get("value", ""), "license": md.get("LicenseShortName", {}).get("value", ""),
                           "date": md.get("DateTimeOriginal", {}).get("value", ""), "desc": md.get("ImageDescription", {}).get("value", "")[:300]}
    return out


res = {}
for c in CATS:
    try:
        res[c] = collect(dict(generator="categorymembers", gcmtitle=c, gcmtype="file", gcmlimit=50))
        sub = get(dict(action="query", list="categorymembers", cmtitle=c, cmtype="subcat", cmlimit=50))
        for s in sub.get("query", {}).get("categorymembers", [])[:12]:
            res[s["title"]] = collect(dict(generator="categorymembers", gcmtitle=s["title"], gcmtype="file", gcmlimit=30))
    except Exception as e:
        res[c] = {"error": str(e)}
for q in SEARCH:
    try:
        res["search:" + q] = collect(dict(generator="search", gsrsearch=q, gsrnamespace=6, gsrlimit=30))
    except Exception as e:
        res["search:" + q] = {"error": str(e)}
json.dump(res, open("scripts/commons_candidates.json", "w"), ensure_ascii=False, indent=1)
print(sum(len(v) for v in res.values()), "Kandidaten")
