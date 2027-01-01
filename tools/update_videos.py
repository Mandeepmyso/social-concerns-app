"""Writes data/videos.json from the channel's public feed (newest 15), keeping older ones already listed until they are deleted on YouTube."""
import json, pathlib, urllib.error, urllib.request, xml.etree.ElementTree as ET
OUT = pathlib.Path(__file__).parent.parent / "data/videos.json"
URL = "https://www.youtube.com/feeds/videos.xml?channel_id=UC7JNbSzKX42ajGp80Sdk1cQ"
A, Y = "{http://www.w3.org/2005/Atom}", "{http://www.youtube.com/xml/schemas/2015}"
seen = {v["id"]: v for v in json.loads(OUT.read_text("utf-8"))} if OUT.exists() else {}
try:
    feed = list(ET.fromstring(urllib.request.urlopen(URL, timeout=30).read()).iter(A + "entry"))
except (OSError, ET.ParseError) as e:          # feed down: keep the list, still check for deletions
    print("feed not available:", e); feed = []
for e in feed:
    vid = e.find(Y + "videoId").text
    seen[vid] = {"id": vid, "title": e.find(A + "title").text.strip(), "date": e.find(A + "published").text,
                 "short": "/shorts/" in e.find(A + "link").get("href")}
vids = sorted(seen.values(), key=lambda v: v["date"], reverse=True)[:60]

def gone(v):                                   # only a clear "not found" counts as deleted
    try:
        urllib.request.urlopen(f"https://www.youtube.com/oembed?url=https://youtu.be/{v['id']}&format=json", timeout=20).close()
    except urllib.error.HTTPError as e:
        return e.code == 404
    except OSError:
        pass
    return False
dead = [v["id"] for v in vids if gone(v)]
if len(dead) <= len(vids) // 3:                # many at once means YouTube is having trouble, not deletions
    vids = [v for v in vids if v["id"] not in dead]
print("removed:", dead)
OUT.write_text(json.dumps(vids, ensure_ascii=False, indent=1), "utf-8")
print(len(vids), "videos,", sum(v["short"] for v in vids), "shorts")
