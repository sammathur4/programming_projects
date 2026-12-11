#!/usr/bin/env python3
import json, os, re, time, argparse
from datetime import date, datetime, timedelta
from pathlib import Path

import requests
from bs4 import BeautifulSoup

BASE = "https://www.rbi.org.in/Scripts/BS_PressReleaseDisplay.aspx?prid="
UA = {"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36"}

UPSC_KW = [
 'monetary','repo','reverse repo','crr','slr','inflation','gdp','growth','fiscal','deficit',
 'bank','banking','nbfc','payment','upi','digital','fintech','currency','rupee','forex','exchange',
 'reserve','liquidity','credit','deposit','lending','loan','npa','prudential','regulation','supervision',
 'financial inclusion','rbi','monetary policy','mpc','government securities','bond','debt','capital',
 'current account','balance of payments','trade','external','fdi','fpi','sovereign','gold bond',
 'kyc','fraud','cyber','consumer','grievance','ombudsman','priority sector','microfinance',
 'insurance','pension','cooperative','urban cooperative','small finance','payments bank',
 'climate','green','sustainable','export','import','remittance','neft','rtgs','imps'
]


def is_english(text):
    if not text: return False
    letters = re.findall(r'[A-Za-z]', text)
    non_ascii_letters = re.findall(r'[^\x00-\x7F]', text)
    return len(letters) >= 30 and len(letters) >= len(non_ascii_letters)


def upsc_relevant(title, body):
    blob = f"{title} {body[:2500]}".lower()
    score = sum(1 for k in UPSC_KW if k in blob)
    return score >= 1, score


def clean_text(s):
    s = re.sub(r'\r', '', s or '')
    s = re.sub(r'[ \t]+\n', '\n', s)
    s = re.sub(r'\n{3,}', '\n\n', s)
    s = re.sub(r'[ \t]{2,}', ' ', s)
    return s.strip()


def parse_date(text, soup):
    m = re.search(r'Date\s*:\s*([A-Za-z]{3,9}\s+\d{1,2},\s*\d{4})', text)
    if m:
        for fmt in ('%b %d, %Y', '%B %d, %Y'):
            try:
                return datetime.strptime(m.group(1).replace('  ', ' '), fmt).date()
            except Exception:
                pass
    m = re.search(r'([A-Za-z]{3,9}\s+\d{1,2},\s*\d{4})', text[:1500])
    if m:
        for fmt in ('%b %d, %Y', '%B %d, %Y'):
            try:
                return datetime.strptime(m.group(1), fmt).date()
            except Exception:
                pass
    return None


def extract_title(text, soup):
    lines = [ln.strip() for ln in text.split('\n') if ln.strip()]
    date_idx = None
    for i, ln in enumerate(lines):
        if re.search(r'^Date\s*:\s*[A-Za-z]{3,9}\s+\d{1,2},\s*\d{4}$', ln):
            date_idx = i
            break
    if date_idx is not None:
        for j in range(date_idx + 1, min(date_idx + 6, len(lines))):
            cand = lines[j]
            if len(cand) > 10 and not cand.startswith('Press Release:') and 'PDF' not in cand:
                return cand[:400]
    for sel in ['.tableheader', 'h1', 'h2', 'h3', 'strong']:
        el = soup.select_one(sel)
        if el:
            t = ' '.join(el.get_text(' ', strip=True).split())
            if 10 < len(t) < 400 and 'Press Releases' != t:
                return t
    return ''


def extract_body(text, soup):
    main = soup.find('td', {'class': 'td'}) or soup.find('div', {'id': 'printThis'})
    body = main.get_text('\n', strip=True) if main else text
    m = re.search(r'Date\s*:\s*[A-Za-z]{3,9}\s+\d{1,2},\s*\d{4}', body)
    if m:
        body = body[m.start():]
    for marker in ['Top\nBack to previous page', 'More Links', 'Follow RBI', '© Reserve Bank of India', 'Website last updated date']:
        idx = body.find(marker)
        if idx != -1 and idx > 200:
            body = body[:idx]
    lines = body.split('\n')
    cleaned = []
    run = 0
    for ln in lines:
        s = ln.strip()
        if re.fullmatch(r'20\d{2}|19\d{2}|Archives', s) or s in {'All Months','January','February','March','April','May','June','July','August','September','October','November','December'}:
            run += 1
            continue
        if run >= 3 and not s:
            run = 0
            continue
        run = 0
        cleaned.append(ln)
    while cleaned and re.fullmatch(r'20\d{2}|19\d{2}|Archives', cleaned[-1].strip()):
        cleaned.pop()
    return clean_text('\n'.join(cleaned))


def parse_page(html, prid):
    soup = BeautifulSoup(html, 'html.parser')
    text = soup.get_text('\n', strip=True)
    if not text or len(text) < 200:
        return None
    if 'The page you are looking for cannot be found' in text or 'Page Not Found' in text:
        return None
    d = parse_date(text, soup)
    if not d:
        return None
    title = extract_title(text, soup)
    body = extract_body(text, soup)
    if not title:
        for ln in body.split('\n'):
            ln = ln.strip()
            if ln and not ln.startswith('Date :') and not ln.startswith('Press Release:') and len(ln) > 10:
                title = ln[:400]
                break
    title = re.sub(r'\s+', ' ', title).strip()
    prno = None
    m = re.search(r'Press Release:\s*(\d{4}-\d{4}/\d+)', body)
    if m:
        prno = m.group(1)
    return {
        'prid': str(prid), 'url': BASE + str(prid), 'title': title,
        'date': d.isoformat(), 'press_release_no': prno, 'body': body,
    }


def fetch(session, prid):
    r = session.get(BASE + str(prid), headers=UA, timeout=30)
    if r.status_code != 200:
        return None, r.status_code
    if len(r.text) < 500:
        return None, 404
    return parse_page(r.text, prid), 200


def daily_path(out, d):
    dt = datetime.strptime(d, '%Y-%m-%d').date()
    p = out / f"{dt:%Y}" / f"{dt:%m}"
    p.mkdir(parents=True, exist_ok=True)
    return p / f"{dt.day:02d} {dt.strftime('%B %Y')} - RBI Press Releases.md"


def classify_topic(title, body=''):
    t = f"{title} {body[:500]}".lower()
    if re.search(r'variable rate repo|vrr|money market operations|liquidity adjustment|msf|standing deposit', t):
        return ('GS3', 'Indian Economy', 'Monetary Policy & Liquidity Management', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #MonetaryPolicy #Liquidity')
    if re.search(r'penalty|know your customer|kyc|ombudsman|supervision|non-compliance|nbfc', t):
        return ('GS3', 'Indian Economy', 'Banking Regulation & Supervision', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #BankingRegulation')
    if re.search(r'treasury bill', t):
        return ('GS3', 'Indian Economy', 'Government Borrowing & Money Market', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #GovernmentBorrowing #MoneyMarket')
    if re.search(r'conversion/switch|state government securities|sdl|sgs', t):
        return ('GS3', 'Indian Economy', 'Public Debt & State Finances', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #PublicDebt')
    if re.search(r'foreign exchange management|fema|export and import', t):
        return ('GS3', 'Indian Economy', 'External Sector & Trade Policy', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #FEMA #ExternalSector')
    if re.search(r'foreign exchange reserves|weekly statistical supplement|balance of payments|forex', t):
        return ('GS3', 'Indian Economy', 'External Sector & Banking Indicators', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #ForexReserves #Banking')
    if re.search(r'government stock|g-sec|underwriting auction|sovereign gold bond', t):
        return ('GS3', 'Indian Economy', 'Government Securities Market', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #GSec #PublicDebt')
    if re.search(r'monetary policy|mpc|repo rate|inflation|crr|slr', t):
        return ('GS3', 'Indian Economy', 'Monetary Policy', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #MonetaryPolicy')
    if re.search(r'payment|upi|neft|rtgs|digital|fintech', t):
        return ('GS3', 'Indian Economy', 'Banking, Payments & FinTech', '#UPSC #CurrentAffairs #GS3 #Economy #RBI #DigitalPayments')
    return ('GS3', 'Indian Economy', 'RBI/Monetary & Financial System', '#UPSC #CurrentAffairs #GS3 #Economy #RBI')


def render_item(n, it):
    title = it.get('title') or f"RBI Press Release {it['prid']}"
    body = (it.get('body') or '').strip()
    lines_body = [ln.strip() for ln in body.split('\n') if ln.strip()]
    filtered = []
    for ln in lines_body:
        if re.match(r'^Date\s*:', ln):
            continue
        if title[:40] and title[:40].lower() in ln.lower() and len(ln) < len(title) + 40:
            continue
        if re.fullmatch(r'20\d{2}|19\d{2}|Archives', ln):
            continue
        filtered.append(ln)
    while filtered and re.fullmatch(r'20\d{2}|19\d{2}|Archives', filtered[-1]):
        filtered.pop()
    facts = '\n'.join(f"  > {ln}" for ln in filtered[:160]) if filtered else '  > (text unavailable)'
    gs, subj, topic, tags = classify_topic(title, body)
    src = f"PRID [{it['prid']}]({it['url']})"
    if it.get('press_release_no'):
        src += f" | {it['press_release_no']}"
    out = []
    out.append(f"## {n}. {title}")
    out.append(f"- **Why in news:** {title}")
    out.append(f"- **Key facts (full text):**")
    out.append(facts)
    out.append(f"- **GS Paper:** {gs}")
    out.append(f"- **Subject:** {subj}")
    out.append(f"- **Topic:** {topic}")
    out.append(f"- **Tags:** {tags}")
    out.append(f"- **Source:** {src}")
    out.append("")
    out.append("---")
    out.append("")
    return '\n'.join(out)


def write_daily(out, d, items):
    path_out = daily_path(out, d)
    dt = datetime.strptime(d, '%Y-%m-%d').date()
    frontmatter = f"---\ntags: [upsc, current-affairs, gs3, economy, rbi]\ndate: {dt.isoformat()}\nsource: RBI Press Releases\n---\n\n"
    header = f"# {dt.day:02d} {dt.strftime('%B %Y')} - RBI Press Releases (Daily Digest)\n\n---\n\n"
    items = sorted(items, key=lambda x: int(x.get('prid', 0)), reverse=True)
    parts = [frontmatter, header]
    for i, it in enumerate(items, 1):
        parts.append(render_item(i, it))
    tmp = path_out.with_suffix('.tmp')
    tmp.write_text(''.join(parts), encoding='utf-8')
    tmp.replace(path_out)
    return path_out


def load_state(out):
    state_path = out / 'build_state.json'
    seen_path = out / 'seen_prids.txt'
    seen = set(x.strip() for x in seen_path.read_text().splitlines() if x.strip()) if seen_path.exists() else set()
    state = {}
    if state_path.exists():
        try:
            state = json.loads(state_path.read_text())
        except Exception:
            pass
    return state_path, seen_path, seen, state


def save_state(state_path, state):
    state_path.write_text(json.dumps(state, ensure_ascii=False))


def scan_prids(session, prids, out, seen, seen_path, since, until, day_items, sleep_s, all_english=True, upsc_only=False):
    saved = 0
    for prid in prids:
        sp = str(prid)
        if sp in seen:
            continue
        try:
            item, status = fetch(session, prid)
        except Exception as e:
            print(f"RBI {prid}: ERR {e}", flush=True)
            session = requests.Session()
            time.sleep(1)
            continue
        seen.add(sp)
        with seen_path.open('a', encoding='utf-8') as sf:
            sf.write(sp + '\n')
        if status == 200 and item and item.get('date'):
            try:
                d = datetime.strptime(item['date'], '%Y-%m-%d').date()
            except Exception:
                continue
            if not (since <= d <= until):
                continue
            text_blob = (item.get('title', '') + ' ' + (item.get('body') or '')[:600])
            if all_english and not is_english(text_blob):
                continue
            rel, score = upsc_relevant(item.get('title', ''), item.get('body', ''))
            item['upsc_relevant'] = rel
            item['upsc_score'] = score
            if upsc_only and not rel:
                continue
            day_items.setdefault(item['date'], []).append(item)
            saved += 1
            if saved % 25 == 0:
                print(f"RBI saved {saved} prid={prid} date={item['date']}", flush=True)
        time.sleep(sleep_s)
    return saved, session


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--out', default='/home/saksham/Desktop/upsc/09_Current_Affairs/RBI (2023-2027)')
    ap.add_argument('--since', default=None)
    ap.add_argument('--until', default=None)
    ap.add_argument('--days', type=int, default=7)
    ap.add_argument('--sleep', type=float, default=0.25)
    ap.add_argument('--forward-limit', type=int, default=3000)
    ap.add_argument('--all-english', action='store_true', default=True)
    ap.add_argument('--upsc-only', action='store_true', default=False)
    args = ap.parse_args()

    out = Path(args.out)
    out.mkdir(parents=True, exist_ok=True)
    until = datetime.strptime(args.until, '%Y-%m-%d').date() if args.until else date.today()
    since = datetime.strptime(args.since, '%Y-%m-%d').date() if args.since else (until - timedelta(days=args.days))

    state_path, seen_path, seen, state = load_state(out)
    max_prid = int(state.get('max_prid', 0) or 0)
    if not max_prid and seen:
        try:
            max_prid = max(int(x) for x in seen if x.isdigit())
        except Exception:
            max_prid = 0
    if not max_prid:
        max_prid = 64150

    session = requests.Session()
    day_items = {}
    forward_prids = list(range(max_prid + 1, max_prid + 1 + args.forward_limit))
    print(f"RBI forward scan {forward_prids[0]}..{forward_prids[-1]} window {since}..{until}", flush=True)
    saved, session = scan_prids(session, forward_prids, out, seen, seen_path, since, until, day_items, args.sleep, args.all_english, args.upsc_only)

    if seen:
        try:
            max_prid = max(max_prid, max(int(x) for x in seen if x.isdigit()))
        except Exception:
            pass

    for ds, items in day_items.items():
        try:
            p = write_daily(out, ds, items)
            print(f"RBI wrote {p} ({len(items)} items)", flush=True)
        except Exception as e:
            print(f"RBI write err {ds}: {e}", flush=True)

    state['max_prid'] = max_prid
    state['updated'] = datetime.now().isoformat()
    state['last_window'] = {'since': since.isoformat(), 'until': until.isoformat(), 'saved': saved}
    save_state(state_path, state)
    print(f"RBI done saved={saved} max_prid={max_prid}", flush=True)


if __name__ == '__main__':
    main()
