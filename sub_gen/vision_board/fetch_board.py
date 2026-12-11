#!/usr/bin/env python3
"""Pull CC-licensed images from Openverse for the subliminal vision board.

Usage: python3 fetch_board.py   (idempotent - skips images already downloaded)
Creates img/<slug>.jpg plus credits.json, then index.html renders them.
"""
import json
import os
import urllib.parse
import urllib.request

from PIL import Image
from io import BytesIO

HERE = os.path.dirname(os.path.abspath(__file__))
IMG_DIR = os.path.join(HERE, "img")
API = "https://api.openverse.org/v1/images/?"
UA = "vision-board/1.0 (personal manifestation board)"

# slug, search query, caption, fallback queries
SLIDES = [
    ("rank", "Indian Parliament House Delhi", "All India Rank 1", ["Sansad Bhavan", "civil service India"]),
    ("physique", "muscular man fitness gym", "190 cm / 85 kg lean", ["athletic male body", "bodybuilder"]),
    ("abs", "male abs fitness workout", "30 inch waist, six pack", ["fitness torso", "gym training"]),
    ("face", "handsome man portrait face", "clear radiant skin", ["male portrait studio", "man face closeup"]),
    ("hair", "curly black hair man", "thick jet black curls", ["dark curly hair", "mens curly hairstyle"]),
    ("lungs", "lungs breathing anatomy", "lungs clear and strong", ["fresh air breathing", "forest breathe"]),
    ("dating", "dating app smartphone", "20,000 likes", ["smartphone social media", "phone match"]),
    ("love", "romantic couple in love", "chosen wholeheartedly", ["couple sunset", "couple holding hands"]),
    ("abundance", "gold coins abundance", "abundance flows to me", ["gold ingots wealth", "treasure gold"]),
    ("luck", "sunrise golden sky", "miracles and blessings", ["sunbeam clouds", "golden light sky"]),
    ("vitality", "man running sunrise", "year round energy", ["runner trail morning", "marathon runner"]),
    ("mind", "meditation calm silence", "calm sharp mind", ["meditate mountain", "stillness meditation"]),
    ("hanuman", "Hanuman statue", "Hanuman ji protects me", ["Hanuman temple", "Hanuman murti"]),
    ("gratitude", "gratitude journal notebook", "thank you", ["journal writing pen", "notebook gratitude"]),
]

MIN_W, MIN_H, MAX_BYTES = 1100, 700, 8_000_000
TARGET_W = 1000


def get(url, timeout=45):
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    return urllib.request.urlopen(req, timeout=timeout).read()


def search(query):
    params = {
        "q": query,
        "license_type": "all-cc",
        "size": "large",
        "page_size": 12,
        "mature": "false",
    }
    try:
        data = json.loads(get(API + urllib.parse.urlencode(params), timeout=25))
    except Exception as exc:
        print(f"  search failed for {query!r}: {exc}")
        return []
    return [
        r
        for r in data.get("results", [])
        if r.get("url")
        and (r.get("width") or 0) >= MIN_W
        and (r.get("height") or 0) >= MIN_H
        and (r.get("filesize") or 0) < MAX_BYTES
        and r.get("filetype") in ("jpg", "jpeg", "png")
    ]


def store(slug, raw):
    im = Image.open(BytesIO(raw))
    im = im.convert("RGB")
    if im.width > TARGET_W:
        im = im.resize((TARGET_W, round(im.height * TARGET_W / im.width)), Image.LANCZOS)
    path = os.path.join(IMG_DIR, slug + ".jpg")
    im.save(path, "JPEG", quality=86, optimize=True)
    return path


def main():
    os.makedirs(IMG_DIR, exist_ok=True)
    credits = {}
    credits_path = os.path.join(HERE, "credits.json")
    if os.path.exists(credits_path):
        credits = json.load(open(credits_path))

    for slug, caption, query, fallbacks in [(s[0], s[2], s[1], s[3]) for s in SLIDES]:
        path = os.path.join(IMG_DIR, slug + ".jpg")
        if os.path.exists(path):
            print(f"{slug}: already have it")
            continue
        for q in [query] + fallbacks:
            picked = None
            for r in search(q)[:6]:
                try:
                    raw = get(r["url"])
                    if len(raw) < 20_000:
                        continue
                    store(slug, raw)
                    picked = r
                    break
                except Exception as exc:
                    print(f"  skip {r.get('title')!r}: {exc}")
            if picked:
                credits[slug] = {
                    "title": picked.get("title"),
                    "creator": picked.get("creator"),
                    "license": f"{picked.get('license')} {picked.get('license_version') or ''}".strip(),
                    "source": picked.get("foreign_landing_url"),
                    "query": q,
                }
                print(f"{slug}: {picked.get('title')!r} from {q!r}")
                break
        else:
            print(f"{slug}: NOTHING FOUND")

    json.dump(credits, open(credits_path, "w"), indent=2)
    print(f"\n{len(os.listdir(IMG_DIR))} images in {IMG_DIR}")


if __name__ == "__main__":
    main()
