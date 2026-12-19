#!/usr/bin/env python3
"""
Fetch latest Land legal documents (Luật, Nghị định, Thông tư, Văn bản hợp nhất, Quyết định)
from Cục Quản lý đất đai - Bộ Nông nghiệp và Môi trường (qldd.mae.gov.vn)
and save to data/land_docs.json.
"""
import html as htmllib
import json
import os
import re
import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

BASE = "https://qldd.mae.gov.vn"
OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "land_docs.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LandTechBot/1.0; +https://github.com/thanhtungces/Landtech)",
    "Accept": "text/html,application/xhtml+xml",
}

DOC_TYPES = [
    ("luat", "Luật & Nghị quyết"),
    ("nghi-dinh", "Nghị định"),
    ("thong-tu", "Thông tư"),
    ("vbhn", "Văn bản hợp nhất"),
    ("khac", "Quyết định & Văn bản khác"),
]


def clean(s):
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    s = htmllib.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def normalize_type(type_raw, code):
    t = (type_raw + " " + code).lower()
    if "hợp nhất" in t or "vbhn" in t:
        return "vbhn"
    if "luật" in t or "nghị quyết" in t or "/qh" in t:
        return "luat"
    if "nghị định" in t or "nđ-cp" in t:
        return "nghi-dinh"
    if "thông tư" in t or "/tt-" in t:
        return "thong-tu"
    return "khac"


def fetch_doc(doc_id):
    url = f"{BASE}/van-ban-{doc_id}.htm"
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=15) as resp:
        raw = resp.read().decode("utf-8", errors="replace")

    def field(label):
        m = re.search(rf"{re.escape(label)}</td>\s*<td[^>]*>(.*?)</td>", raw, re.S | re.I)
        return clean(m.group(1)) if m else ""

    code = field("Số ký hiệu")
    type_raw = field("Loại văn bản")
    title = field("Trích yếu")
    if not code and not title:
        return None

    doc_field = field("Lĩnh vực")
    signer = field("Người ký")
    agency = field("Cơ quan ban hành")
    date_str = field("Ngày ban hành")

    ts = 0
    m_d = re.search(r"(\d{2})/(\d{2})/(\d{4})", date_str)
    if m_d:
        try:
            ts = int(datetime.strptime(m_d.group(0), "%d/%m/%Y").timestamp())
        except ValueError:
            pass

    files = []
    seen_f = set()
    m_att = re.search(r"File đính kèm</td>\s*<td[^>]*>(.*?)</td>", raw, re.S | re.I)
    if m_att:
        for fm in re.finditer(r'href="([^"]+)"[^>]*>([^<]+)<', m_att.group(1)):
            furl = fm.group(1).strip()
            fname = clean(fm.group(2))
            if not furl.startswith("http"):
                furl = BASE + ("" if furl.startswith("/") else "/") + furl
            furl_enc = urllib.request.quote(furl, safe=":/?&=%")
            if fname and furl_enc not in seen_f:
                seen_f.add(furl_enc)
                files.append({"name": fname, "url": furl_enc})

    return {
        "id": doc_id,
        "code": code,
        "type": normalize_type(type_raw, code),
        "typeRaw": type_raw or "Văn bản",
        "title": title or code,
        "field": doc_field or "Đất đai",
        "signer": signer,
        "agency": agency,
        "date": date_str,
        "ts": ts,
        "url": url,
        "files": files,
    }


def main():
    existing = {}
    max_existing = 257
    if os.path.exists(OUT_PATH):
        try:
            with open(OUT_PATH, "r", encoding="utf-8") as f:
                old = json.load(f)
                for it in old.get("items", []):
                    existing[int(it["id"])] = it
                    if int(it["id"]) > max_existing:
                        max_existing = int(it["id"])
        except Exception:
            pass

    # Scan from 160..max_existing+15 on first run, or max_existing-5..max_existing+20 on incremental runs
    start_id = 160 if len(existing) < 20 else max(160, max_existing - 5)
    end_id = max_existing + 20
    ids_to_fetch = [i for i in range(start_id, end_id + 1) if i not in existing or i >= max_existing - 2]
    print(f"Fetching legal docs IDs {start_id}..{end_id} ({len(ids_to_fetch)} requests)...")

    results = dict(existing)
    added = 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(fetch_doc, i): i for i in ids_to_fetch}
        for fut in as_completed(futs):
            i = futs[fut]
            try:
                doc = fut.result()
                if doc:
                    if i not in results:
                        added += 1
                    results[i] = doc
            except Exception as e:
                print(f"Doc {i} error: {e}", file=sys.stderr)

    items = sorted(results.values(), key=lambda x: (x.get("ts", 0), int(x["id"])), reverse=True)
    items = items[:150]

    vn_tz = timezone(timedelta(hours=7))
    payload = {
        "updatedAt": datetime.now(vn_tz).strftime("%Y-%m-%d %H:%M"),
        "source": "Cục Quản lý đất đai – Bộ Nông nghiệp và Môi trường (qldd.mae.gov.vn)",
        "sourceUrl": f"{BASE}/danh-sach-van-ban.htm",
        "types": [{"id": tid, "name": name} for tid, name in DOC_TYPES],
        "total": len(items),
        "maxId": max((int(x["id"]) for x in items), default=257),
        "items": items,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Saved {len(items)} legal docs ({added} new) to {OUT_PATH}")
    counts = {}
    for it in items:
        counts[it["type"]] = counts.get(it["type"], 0) + 1
    for tid, name in DOC_TYPES:
        print(f"  - {name}: {counts.get(tid, 0)}")


if __name__ == "__main__":
    main()
