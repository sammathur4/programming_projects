#!/usr/bin/env python3
"""Build the subliminal vision board: fetch CC photos + write index.html.

Run: python3 fetch_board.py    (idempotent, skips images already downloaded)
Output: img/*.jpg, credits.json, index.html
"""
import json
import os
import urllib.parse
import urllib.request
from io import BytesIO

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
IMG_DIR = os.path.join(HERE, "img")
API = "https://commons.wikimedia.org/w/api.php?"
UA = "vision-board/1.0 (personal manifestation board)"

# slug, caption, sub-caption, search queries, pinned Commons file (optional)
SLIDES = [
    ("rank", "All India Rank 1", "IAS officer, UPSC CSE 2027 · Sociology optional", ["Rashtrapati Bhavan front view"],
     "File:Rashtrapati bhawan new Delhi.jpg"),
    ("physique", "190 cm · 85 kg", "Lean, muscular, beautifully defined · 52-inch shoulders", ["bodybuilder gym training"], None),
    ("abs", "30-inch waist", "Six-pack abs that maintain themselves", ["bodybuilder abdominals"], None),
    ("face", "Clear, radiant skin", "Thick, dense, jet black curls", ["portrait photograph man smiling"], None),
    ("lungs", "Lungs clear and strong", "Every breath easy, deep and powerful", ["sunlight forest path morning"], None),
    ("dating", "20,000 likes", "They approach me — every single day", ["smartphone in hand"], None),
    ("love", "Chosen wholeheartedly", "A beautiful 23-year-old Mathur woman chooses me", ["couple holding hands"], None),
    ("abundance", "Abundance flows to me", "The universe's sugar baby · wealth with ease", ["gold coins"], None),
    ("luck", "Miracles and blessings", "Respect, admiration, opportunity, good fortune", ["sunbeams clouds"], None),
    ("vitality", "Year-round energy", "Health, vitality, strength, discipline", ["man running road"], None),
    ("mind", "Calm and razor sharp", "Fast, focused, powerful, quiet", ["monk meditating"],
     "File:The meditating monk.jpg"),
    ("hanuman", "Hanuman ji walks with me", "Every door open · courage, victory, protection", ["Hanuman murti"],
     "File:Panchmukhi-Hanuman-Idol-GoldArtIndia.jpg"),
    ("gratitude", "Thank you — it is done", "Every blessing already present, every miracle unfolding", ["writing in notebook"], None),
]

THANKS = [
    "my rank, my result, my name at the top of the UPSC CSE 2027 merit list",
    "my healthy, strong and beautiful body",
    "mutual, passionate and secure love",
    "my intelligence, confidence, discipline and good fortune",
    "Hanuman ji's blessings and divine protection",
    "my family, health, success and extraordinary life",
    "every blessing already present and every miracle unfolding now",
]

MIN_W, TARGET_W = 1000, 1100
BAD_WORDS = ("diagram", "map of", "logo", "coat of arms", "chart", "schema")


def get(url, timeout=45):
    return urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=timeout).read()


def commons_search(query, limit=8):
    params = {
        "action": "query", "format": "json", "generator": "search",
        "gsrsearch": f"filetype:bitmap {query}", "gsrnamespace": 6, "gsrlimit": limit,
        "prop": "imageinfo", "iiprop": "url|size|extmetadata", "iiurlwidth": TARGET_W,
    }
    try:
        data = json.loads(get(API + urllib.parse.urlencode(params), timeout=30))
    except Exception as exc:
        print(f"  search failed {query!r}: {exc}")
        return []
    hits = []
    for page in data.get("query", {}).get("pages", {}).values():
        info = (page.get("imageinfo") or [{}])[0]
        title, w, h = page.get("title", ""), info.get("width", 0), info.get("height", 0)
        if not info.get("thumburl") or w < MIN_W or h > w * 1.4:
            continue
        if any(b in title.lower() for b in BAD_WORDS):
            continue
        hits.append((title, info))
    return hits


def save(slug, raw):
    Image.open(BytesIO(raw)).convert("RGB").save(
        os.path.join(IMG_DIR, slug + ".jpg"), "JPEG", quality=86, optimize=True)


def credit(info):
    em = info.get("extmetadata", {})
    val = lambda k: (em.get(k) or {}).get("value", "")
    return {"license": val("LicenseShortName"), "artist": val("Artist"), "page": info.get("descriptionurl")}


def fetch_all():
    os.makedirs(IMG_DIR, exist_ok=True)
    path = os.path.join(HERE, "credits.json")
    credits = json.load(open(path)) if os.path.exists(path) else {}
    for slug, _, _, queries, pinned in SLIDES:
        if os.path.exists(os.path.join(IMG_DIR, slug + ".jpg")):
            print(f"{slug}: have it")
            continue
        hits = [h for h in commons_search(pinned) if h[0] == pinned] if pinned else []
        for q in ([] if hits else queries):
            hits = commons_search(q)
            if hits:
                break
        if not hits:
            print(f"{slug}: NOTHING FOUND")
            continue
        title, info = hits[0]
        try:
            save(slug, get(info["thumburl"]))
        except Exception as exc:
            print(f"{slug}: download failed {exc}")
            continue
        credits[slug] = dict(credit(info), file=title)
        print(f"{slug}: {title}")
    json.dump(credits, open(path, "w"), indent=2)
    return credits


def render(credits):
    tiles = []
    for slug, caption, sub, *_ in SLIDES:
        art = f'<img src="img/{slug}.jpg" alt="{caption}" loading="lazy">' if os.path.exists(
            os.path.join(IMG_DIR, slug + ".jpg")) else '<div class="missing">image pending</div>'
        tiles.append(f"""    <figure class="tile t-{slug}">
      {art}
      <figcaption><h2>{caption}</h2><p>{sub}</p></figcaption>
    </figure>""")
    thanks = "\n".join(f"      <li>Thank you for {t}.</li>" for t in THANKS)
    sources = sorted({(c.get("file", ""), c.get("artist", ""), c.get("license", ""))
                      for c in credits.values() if c.get("file")})
    credits_html = "\n".join(
        f"      <li>{f.replace('File:', '')} — {a or 'unknown'} ({l or 'free licence'})</li>"
        for f, a, l in sources)

    html = f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Vision Board · 2027</title>
<style>
  :root {{
    --ink: #0d0b09;
    --paper: #f4ece1;
    --gold: #c9a227;
    --dim: rgba(244,236,225,.68);
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    background: var(--ink);
    color: var(--paper);
    font-family: "Iowan Old Style", "Palatino Linotype", Palatino, Georgia, serif;
    -webkit-font-smoothing: antialiased;
  }}
  header {{
    padding: clamp(3rem, 9vw, 7rem) clamp(1.2rem, 5vw, 4rem) 2rem;
    max-width: 78rem; margin: 0 auto;
  }}
  header p.eyebrow {{
    font-family: ui-monospace, "SF Mono", Menlo, monospace;
    font-size: .7rem; letter-spacing: .42em; text-transform: uppercase;
    color: var(--gold); margin: 0 0 1.2rem;
  }}
  header h1 {{
    font-size: clamp(2.4rem, 7vw, 5rem);
    line-height: .98; font-weight: 400; margin: 0 0 1rem; letter-spacing: -.02em;
  }}
  header h1 em {{ color: var(--gold); font-style: italic; }}
  header p.lede {{ color: var(--dim); max-width: 34rem; font-size: 1.02rem; line-height: 1.65; margin: 0; }}

  .board {{
    max-width: 78rem; margin: 0 auto; padding: 1rem clamp(1.2rem, 5vw, 4rem) 2rem;
    display: grid; gap: clamp(.6rem, 1.2vw, 1rem);
    grid-template-columns: repeat(6, 1fr);
    grid-auto-rows: minmax(0, auto);
  }}
  .tile {{
    position: relative; margin: 0; overflow: hidden; border-radius: 10px;
    background: #191512; display: flex; flex-direction: column; justify-content: flex-end;
    aspect-ratio: 4 / 5;
  }}
  .tile img {{
    position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover;
    filter: saturate(.92) contrast(1.04) brightness(.86);
    transition: transform .7s cubic-bezier(.2,.7,.2,1), filter .5s ease;
  }}
  .tile:hover img {{ transform: scale(1.05); filter: saturate(1) contrast(1.05) brightness(1); }}
  .tile figcaption {{
    position: relative; padding: .9rem .95rem 1rem;
    background: linear-gradient(to top, rgba(8,6,5,.92) 12%, rgba(8,6,5,.55) 62%, transparent);
  }}
  .tile h2 {{
    font-size: clamp(.95rem, 1.35vw, 1.2rem); font-weight: 500; margin: 0 0 .2rem;
    letter-spacing: .01em; line-height: 1.2;
  }}
  .tile p {{
    margin: 0; font-size: clamp(.68rem, .92vw, .8rem); line-height: 1.45; color: var(--dim);
    font-family: ui-sans-serif, system-ui, sans-serif;
  }}
  .tile::after {{
    content: ""; position: absolute; inset: 0; pointer-events: none;
    box-shadow: inset 0 0 0 1px rgba(244,236,225,.09); border-radius: 10px;
  }}
  /* magazine layout: the big beats get the big cells */
  .t-rank      {{ grid-column: span 4; grid-row: span 2; aspect-ratio: 16 / 11; }}
  .t-physique  {{ grid-column: span 2; grid-row: span 2; }}
  .t-abs       {{ grid-column: span 2; }}
  .t-face      {{ grid-column: span 2; }}
  .t-lungs     {{ grid-column: span 2; }}
  .t-love      {{ grid-column: span 2; grid-row: span 2; }}
  .t-dating    {{ grid-column: span 2; }}
  .t-abundance {{ grid-column: span 2; grid-row: span 2; }}
  .t-luck      {{ grid-column: span 2; }}
  .t-vitality  {{ grid-column: span 2; }}
  .t-hanuman   {{ grid-column: span 3; aspect-ratio: 16 / 12; }}
  .t-mind      {{ grid-column: span 3; aspect-ratio: 16 / 12; }}
  .t-gratitude {{ grid-column: span 6; aspect-ratio: 21 / 7; }}

  .thanks {{
    max-width: 46rem; margin: 2rem auto 0; padding: clamp(2rem, 6vw, 4rem) clamp(1.2rem, 5vw, 2rem);
    border-top: 1px solid rgba(244,236,225,.14); text-align: center;
  }}
  .thanks h3 {{
    font-family: ui-monospace, Menlo, monospace; font-size: .68rem; letter-spacing: .42em;
    text-transform: uppercase; color: var(--gold); font-weight: 400; margin: 0 0 1.6rem;
  }}
  .thanks ul {{ list-style: none; margin: 0; padding: 0; }}
  .thanks li {{
    font-size: clamp(1rem, 2.2vw, 1.35rem); line-height: 1.75; color: rgba(244,236,225,.82);
    font-style: italic;
  }}
  footer {{
    max-width: 78rem; margin: 0 auto; padding: 2rem clamp(1.2rem, 5vw, 4rem) 5rem;
    font-family: ui-sans-serif, system-ui, sans-serif; font-size: .68rem; color: rgba(244,236,225,.35);
  }}
  footer details summary {{ cursor: pointer; letter-spacing: .08em; text-transform: uppercase; }}
  footer ul {{ padding-left: 1rem; line-height: 1.7; }}

  @media (max-width: 62rem) {{
    .board {{ grid-template-columns: repeat(4, 1fr); }}
    .t-rank {{ grid-column: span 4; grid-row: span 2; }}
    .t-hanuman, .t-mind {{ grid-column: span 2; }}
    .t-gratitude {{ grid-column: span 4; aspect-ratio: 16 / 8; }}
  }}
  @media (max-width: 40rem) {{
    .board {{ grid-template-columns: repeat(2, 1fr); }}
    .t-rank, .t-gratitude {{ grid-column: span 2; }}
    .t-rank {{ grid-row: span 1; aspect-ratio: 4 / 3; }}
    .t-physique, .t-love, .t-abundance {{ grid-column: span 2; grid-row: span 1; aspect-ratio: 4 / 3; }}
    .t-hanuman, .t-mind {{ grid-column: span 2; }}
  }}
</style>
</head>
<body>
<header>
  <p class="eyebrow">Manifestation Board · UPSC CSE 2027</p>
  <h1>It is already <em>mine</em>.</h1>
  <p class="lede">Every line on this board has already happened. Look at it once in the morning, once before sleep, and say thank you as if the day is done.</p>
</header>

<main class="board">
{chr(10).join(tiles)}
</main>

<section class="thanks">
  <h3>Thank you</h3>
  <ul>
{thanks}
  </ul>
</section>

<footer>
  <details>
    <summary>Image credits</summary>
    <ul>
{credits_html}
    </ul>
  </details>
</footer>
</body>
</html>
"""
    out = os.path.join(HERE, "index.html")
    open(out, "w").write(html)
    print(f"wrote {out}")


if __name__ == "__main__":
    render(fetch_all())
