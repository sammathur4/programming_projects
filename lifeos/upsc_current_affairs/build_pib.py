#!/usr/bin/env python3
import argparse, json, re, time
from datetime import date, datetime, timedelta
from html import unescape
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE = "https://pib.gov.in/PressReleasePage.aspx?PRID="
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}


def clean_text(s):
    s = re.sub(r"\r", "", s or "")
    s = re.sub(r"[ \t]+\n", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    s = re.sub(r"[ \t]{2,}", " ", s)
    return s.strip()


def is_english(text):
    if not text:
        return False
    letters = re.findall(r"[A-Za-z]", text)
    non_ascii = re.findall(r"[^\x00-\x7F]", text)
    return len(letters) >= 30 and len(letters) >= len(non_ascii)


def parse_dt(text):
    m = re.search(r"(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4})\s+(\d{1,2}:\d{2}\s*[AP]M)", text, re.I)
    if not m:
        return None, None
    d = None
    for fmt in ("%d %b %Y", "%d %B %Y"):
        try:
            d = datetime.strptime(m.group(1).strip(), fmt).date()
            break
        except Exception:
            pass
    if not d:
        return None, None
    t = re.sub(r"\s+", "", m.group(2).upper())
    return d, f"{d.day:02d} {d.strftime('%b %Y')} {t}"


def classify(title, body=""):
    t = f"{title} {body[:800]}".lower()
    rules = [
        (r"agriculture|horticulture|farmer|crop|irrigation|msme|food|fertil", "GS3/Agriculture"),
        (r"environment|forest|wildlife|climate|carbon|pollution|biodiversity|tiger|cop\d+|renewable", "GS3/Environment & Ecology"),
        (r"economy|gdp|inflation|budget|tax|bank|rbi|trade|export|import|investment|infrastructure|industry", "GS3/Economy"),
        (r"science|technology|space|isro|digital|ai\b|cyber|health|vaccine|medicine", "GS3/Science & Technology"),
        (r"defence|military|security|border|terror|police|disaster", "GS3/Internal Security & Defence"),
        (r"constitution|parliament|court|judiciary|governance|law|bill|policy|scheme|ministry|election", "GS2/Polity & Governance"),
        (r"international|bilateral|treaty|un\b|g20|brics|diaspora|foreign|ambassador", "GS2/International Relations"),
        (r"society|education|women|child|tribal|health|poverty|welfare", "GS1/Society & Social Justice"),
        (r"history|culture|heritage|monument|festival", "GS1/History & Culture"),
        (r"geography|river|monsoon|earthquake|cyclone", "GS1/Geography"),
    ]
    hits = []
    for pat, label in rules:
        if re.search(pat, t):
            hits.append(label)
    if not hits:
        hits = ["GS2/Polity & Governance"]
    return "; ".join(dict.fromkeys(hits)) + " (Current Affairs)"


def parse_page(html, prid):
    soup = BeautifulSoup(html, "html.parser")
    title_el = soup.select_one("#Titleh2, h1")
    title = title_el.get_text(" ", strip=True) if title_el else ""
    title = re.sub(r"\s+", " ", title).strip()
    if not title or len(title) < 8:
        return None

    dt_text = ""
    for sel in [".ReleaseDateSubHeaddateTime", "div.ReleaseDateSubHeaddateTime", "span.ReleaseDateSubHeaddateTime"]:
        el = soup.select_one(sel)
        if el:
            dt_text = el.get_text(" ", strip=True)
            break
    d, dt_display = parse_dt(dt_text)
    if not d:
        # fallback: search whole page
        d, dt_display = parse_dt(soup.get_text(" ", strip=True)[:3000])
    if not d:
        return None

    bureau = "PIB"
    m = re.search(r"by\s+(PIB\s+[A-Za-z ]+)", dt_text, re.I)
    if m:
        bureau = re.sub(r"\s+", " ", m.group(1)).strip()

    content = soup.select_one(".innner-page-main-about-us-content-right-part, #PetalContent, span#ltrDescription")
    body = clean_text(content.get_text("\n", strip=True) if content else soup.get_text("\n", strip=True))
    # trim obvious nav/footer
    for marker in ["Read this release in:", "Subscribe to releases", "*****"]:
        i = body.find(marker)
        if i > 200:
            body = body[:i].rstrip()
    return {
        "prid": str(prid),
        "url": BASE + str(prid),
        "title": title,
        "date": d.isoformat(),
        "datetime": dt_display,
        "bureau": bureau,
        "body": body,
    }


def fetch(session, prid):
    r = session.get(BASE + str(prid), headers=UA, timeout=30)
    if r.status_code != 200:
        return None, r.status_code
    if len(r.text) < 500 or "cannot be found" in r.text.lower():
        return None, 404
    item = parse_page(r.text, prid)
    return item, 200 if item else 404


def daily_path(out, d):
    dt = datetime.strptime(d, "%Y-%m-%d").date()
    p = out / f"{dt:%Y}" / f"{dt:%m}"
    p.mkdir(parents=True, exist_ok=True)
    return p / f"{dt.day:02d} {dt.strftime('%B %Y')} - PIB.md"


def render_item(n, it):
    title = it["title"]
    body = it.get("body") or ""
    lines = [ln.strip() for ln in body.split("\n") if ln.strip()]
    facts = []
    for ln in lines:
        if title[:40].lower() in ln.lower() and len(ln) < len(title) + 60:
            continue
        if re.match(r"^(Posted On:|Ministry of|Read this release in:)", ln, re.I):
            continue
        facts.append(ln)
    facts = facts[:120]
    fact_block = "\n".join(f"  > {ln}" for ln in facts) if facts else "  > (text unavailable)"
    upsc = classify(title, body)
    src = f"{it.get('bureau','PIB')} | PRID [{it['prid']}]({it['url']}) | {it.get('datetime','')}"
    return (
        f"## {n}. {title}\n"
        f"- **Why in news:** {title}\n"
        f"- **Key facts (full text):**\n{fact_block}\n"
        f"- **UPSC:** {upsc}\n"
        f"- **Source:** {src}\n\n---\n\n"
    )


def write_daily(out, d, items):
    path_out = daily_path(out, d)
    dt = datetime.strptime(d, "%Y-%m-%d").date()
    header = f"# {dt.day:02d} {dt.strftime('%B %Y')} - PIB (Daily Digest)\n\n---\n\n\n"
    items = sorted(items, key=lambda x: int(x.get("prid", 0)), reverse=True)
    content = header + "".join(render_item(i, it) for i, it in enumerate(items, 1))
    tmp = path_out.with_suffix(".tmp")
    tmp.write_text(content, encoding="utf-8")
    tmp.replace(path_out)
    return path_out


def load_state(out):
    state_path = out / "pib_state.json"
    seen_path = out / "pib_seen_prids.txt"
    seen = set(x.strip() for x in seen_path.read_text().splitlines() if x.strip()) if seen_path.exists() else set()
    state = {}
    if state_path.exists():
        try:
            state = json.loads(state_path.read_text())
        except Exception:
            state = {}
    return state_path, seen_path, seen, state


def save_state(state_path, state):
    state_path.write_text(json.dumps(state, ensure_ascii=False))


def scan_range(session, prids, out, seen, seen_path, since, until, day_items, sleep_s):
    saved = 0
    misses = 0
    for prid in prids:
        sp = str(prid)
        if sp in seen:
            continue
        try:
            item, status = fetch(session, prid)
        except Exception as e:
            print(f"PIB {prid}: ERR {e}", flush=True)
            session = requests.Session()
            time.sleep(1)
            misses += 1
            continue
        seen.add(sp)
        with seen_path.open("a", encoding="utf-8") as f:
            f.write(sp + "\n")
        if status == 200 and item and item.get("date"):
            blob = (item.get("title", "") + " " + (item.get("body") or "")[:800])
            if not is_english(blob):
                misses += 1
            else:
                d = datetime.strptime(item["date"], "%Y-%m-%d").date()
                if since <= d <= until:
                    day_items.setdefault(item["date"], []).append(item)
                    saved += 1
                    misses = 0
                    if saved % 25 == 0:
                        print(f"PIB saved {saved} prid={prid} date={item['date']}", flush=True)
                else:
                    misses += 1
        else:
            misses += 1
        time.sleep(sleep_s)
    return saved, misses, session


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="/home/saksham/Desktop/upsc/09_Current_Affairs/PIB (2023-2027)")
    ap.add_argument("--since", default=None, help="YYYY-MM-DD")
    ap.add_argument("--until", default=None, help="YYYY-MM-DD")
    ap.add_argument("--days", type=int, default=7, help="default window when since not given")
    ap.add_argument("--sleep", type=float, default=0.3)
    ap.add_argument("--forward-limit", type=int, default=4000)
    ap.add_argument("--miss-stop", type=int, default=250)
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    until = datetime.strptime(args.until, "%Y-%m-%d").date() if args.until else date.today()
    since = datetime.strptime(args.since, "%Y-%m-%d").date() if args.since else (until - timedelta(days=args.days))

    state_path, seen_path, seen, state = load_state(out)
    max_prid = int(state.get("max_prid", 2337325))
    # seed from existing seen if state missing
    if seen and "max_prid" not in state:
        try:
            max_prid = max(int(x) for x in seen if x.isdigit())
        except Exception:
            pass

    session = requests.Session()
    day_items = {}
    total = 0

    # forward scan for new PRIDs
    forward_prids = list(range(max_prid + 1, max_prid + 1 + args.forward_limit))
    print(f"PIB forward scan {forward_prids[0]}..{forward_prids[-1]} window {since}..{until}", flush=True)
    saved, misses, session = scan_range(session, forward_prids, out, seen, seen_path, since, until, day_items, args.sleep)
    total += saved
    # update max_prid to highest seen numeric
    if seen:
        try:
            max_prid = max(max_prid, max(int(x) for x in seen if x.isdigit()))
        except Exception:
            pass

    for ds, items in day_items.items():
        try:
            p = write_daily(out, ds, items)
            print(f"PIB wrote {p} ({len(items)} items)", flush=True)
        except Exception as e:
            print(f"PIB write err {ds}: {e}", flush=True)

    state["max_prid"] = max_prid
    state["updated"] = datetime.now().isoformat()
    state["last_window"] = {"since": since.isoformat(), "until": until.isoformat(), "saved": total}
    save_state(state_path, state)
    print(f"PIB done saved={total} max_prid={max_prid}", flush=True)


if __name__ == "__main__":
    main()
