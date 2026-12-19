#!/usr/bin/env python3
"""
Fetch latest Land Q&A (Hỏi đáp về quyền sử dụng đất) answered by
Bộ Nông nghiệp và Môi trường from chinhsachonline.chinhphu.vn,
categorize into structured types, and save to data/land_qa.json.
"""
import html as htmllib
import json
import os
import re
import sys
import time
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta

BASE = "https://chinhsachonline.chinhphu.vn"
LIST_URL = BASE + "/hoi-dap-ve-quyen-su-dung-dat/t3/12.htm"
PAGE_URL = BASE + "/hoi-dap-ve-quyen-su-dung-dat/t3/12/trang-{page}.htm"
OUT_PATH = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "land_qa.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LandTechBot/1.0; +https://github.com/thanhtungces/Landtech)",
    "Accept": "text/html,application/xhtml+xml",
}

CATEGORIES = [
    ("boi-thuong", "Thu hồi, Bồi thường & Tái định cư", [
        "thu hồi", "bồi thường", "tái định cư", "hỗ trợ chuyển đổi nghề",
        "ổn định đời sống", "hành lang bảo vệ", "giải phóng mặt bằng", "gpmb",
        "cưỡng chế", "kiểm đếm", "phương án bồi thường", "suất tái định cư"
    ]),
    ("tach-hop", "Tách thửa, Hợp thửa & Biến động", [
        "tách thửa", "hợp thửa", "chuyển nhượng", "sang tên", "tặng cho",
        "thừa kế", "biến động", "lối đi", "góp vốn", "thế chấp", "chỉnh lý"
    ]),
    ("chuyen-muc-dich", "Chuyển mục đích & Phân loại đất", [
        "chuyển mục đích", "đất trồng lúa", "tầng đất mặt", "đất vườn",
        "đất ao", "loại đất", "phân loại đất", "thời hạn sử dụng đất",
        "gia hạn sử dụng đất", "đất nông nghiệp", "đất rừng", "đất phi nông nghiệp"
    ]),
    ("tai-chinh", "Giá đất & Nghĩa vụ tài chính", [
        "tiền sử dụng đất", "tiền thuê đất", "giá đất", "bảng giá đất",
        "nghĩa vụ tài chính", "miễn tiền", "giảm tiền", "thuế sử dụng đất",
        "lệ phí trước bạ", "đơn giá thuê", "định giá đất"
    ]),
    ("quy-hoach", "Quy hoạch, Đo đạc & Thủ tục khác", [
        "quy hoạch", "kế hoạch sử dụng đất", "đo đạc", "bản đồ địa chính",
        "liền kề", "ranh giới", "mốc giới", "tranh chấp", "xử phạt",
        "vi phạm hành chính", "thẩm quyền", "cơ sở dữ liệu", "đấu giá", "giao đất", "cho thuê đất"
    ]),
    ("cap-gcn", "Cấp Giấy chứng nhận (Sổ đỏ)", [
        "giấy chứng nhận", "sổ đỏ", "sổ hồng", "cấp gcn", "cấp đổi",
        "cấp lại", "đính chính", "căn cước", "nguồn gốc đất",
        "thời điểm sử dụng đất", "hạn mức đất ở", "công nhận quyền",
        "đăng ký đất đai", "lần đầu", "sai sót", "khai hoang", "lấn, chiếm", "lấn chiếm"
    ]),
]


def fetch_text(url, timeout=20):
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8", errors="replace")


def clean_text(raw_html):
    if not raw_html:
        return ""
    s = re.sub(r"<br\s*/?>", "\n", raw_html, flags=re.I)
    s = re.sub(r"</p\s*>", "\n\n", s, flags=re.I)
    s = re.sub(r"</div\s*>", "\n", s, flags=re.I)
    s = re.sub(r"<li[^>]*>", "\n• ", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    s = htmllib.unescape(s)
    s = re.sub(r"[ \t\r]+", " ", s)
    s = re.sub(r" *\n *", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def categorize(title, question, answer):
    text = (title + " " + title + " " + question + " " + answer[:400]).lower()
    scores = {}
    for cid, _, kws in CATEGORIES:
        score = 0
        for kw in kws:
            if kw in title.lower():
                score += 4
            elif kw in text:
                score += 1
        scores[cid] = score
    best = max(scores.items(), key=lambda x: x[1])
    if best[1] > 0:
        return best[0]
    return "cap-gcn"


def extract_laws(text):
    patterns = [
        r"Luật Đất đai(?:\s+năm)?\s+\d{4}",
        r"Luật Đất đai(?:\s+số)?\s+\d+/\d{4}/QH\d+",
        r"Nghị quyết(?:\s+số)?\s+\d+/\d{4}/QH\d+",
        r"Nghị định(?:\s+số)?\s+\d+/\d{4}/NĐ-CP",
        r"Thông tư(?:\s+số)?\s+\d+/\d{4}/TT-[A-ZĐ]+",
        r"Quyết định(?:\s+số)?\s+\d+/QĐ-[A-ZĐ]+",
    ]
    found = []
    seen = set()
    for pat in patterns:
        for m in re.findall(pat, text):
            norm = re.sub(r"\s+", " ", m).strip()
            norm = re.sub(r"\s+số\s+", " ", norm)
            if norm not in seen:
                seen.add(norm)
                found.append(norm)
            if len(found) >= 5:
                return found
    return found


def parse_detail(url_path):
    url = BASE + url_path if url_path.startswith("/") else url_path
    raw = fetch_text(url)

    m_id = re.search(r"-(\d+)\.htm$", url)
    qid = m_id.group(1) if m_id else url

    m_title = re.search(r'<h1[^>]*class="detail__title"[^>]*>(.*?)</h1>', raw, re.S)
    title = clean_text(m_title.group(1)) if m_title else ""
    title = re.sub(r"^Hỏi:\s*", "", title, flags=re.I).strip()

    m_user = re.search(r'<span[^>]*class="user"[^>]*>(.*?)</span>', raw, re.S)
    author = clean_text(m_user.group(1)) if m_user else ""

    m_time = re.search(r'<span[^>]*class="time"[^>]*>(.*?)</span>', raw, re.S)
    time_str = clean_text(m_time.group(1)) if m_time else ""
    date_str = ""
    ts = 0
    m_dt = re.search(r"(\d{2}:\d{2})\s+(\d{2}/\d{2}/\d{4})", time_str)
    if m_dt:
        date_str = m_dt.group(2)
        try:
            dt = datetime.strptime(m_dt.group(1) + " " + m_dt.group(2), "%H:%M %d/%m/%Y")
            ts = int(dt.timestamp())
        except ValueError:
            pass
    else:
        m_d = re.search(r"(\d{2}/\d{2}/\d{4})", time_str)
        if m_d:
            date_str = m_d.group(1)
            try:
                ts = int(datetime.strptime(date_str, "%d/%m/%Y").timestamp())
            except ValueError:
                pass

    m_q = re.search(r'<div[^>]*class="detail__cquestion"[^>]*>(.*?)</div>', raw, re.S)
    question = clean_text(m_q.group(1)) if m_q else ""

    m_a = re.search(r'<div[^>]*class="detail__rcontent"[^>]*>(.*?)<div[^>]*style="clear:both"', raw, re.S)
    if not m_a:
        m_a = re.search(r'<div[^>]*class="detail__rcontent"[^>]*>(.*?)</div>\s*</div>', raw, re.S)
    answer = clean_text(m_a.group(1)) if m_a else ""

    if not title or not answer:
        return None

    # Check answering agency
    first_lines = answer[:350]
    is_mae = any(k in first_lines for k in [
        "Bộ Nông nghiệp và Môi trường",
        "Cục Quản lý đất đai",
        "Cục Đo đạc",
        "Cục Quy hoạch",
        "Bộ Tài nguyên và Môi trường",
    ])
    # Also check full answer if not in first lines
    if not is_mae:
        is_mae = "Bộ Nông nghiệp và Môi trường" in answer

    if not is_mae:
        return None

    agency = "Bộ Nông nghiệp và Môi trường"
    m_ag = re.search(r"^([^\n:]{5,120}?)\s+trả lời(?:\s+vấn đề này)?(?:\s+như sau)?:", answer)
    if m_ag:
        agency = m_ag.group(1).strip()

    cat = categorize(title, question, answer)
    laws = extract_laws(question + " " + answer)

    return {
        "id": qid,
        "title": title,
        "author": author,
        "date": date_str,
        "time": time_str,
        "ts": ts,
        "url": url,
        "agency": agency,
        "cat": cat,
        "laws": laws,
        "question": question,
        "answer": answer,
    }


def collect_links(max_pages=8):
    seen = set()
    ordered = []
    for p in range(1, max_pages + 1):
        url = LIST_URL if p == 1 else PAGE_URL.format(page=p)
        try:
            raw = fetch_text(url)
        except Exception as e:
            print(f"Page {p} error: {e}", file=sys.stderr)
            break
        links = re.findall(r'href="(/[^"#?]+-\d+\.htm)"[^>]*class="question-title"', raw)
        if not links:
            break
        new_count = 0
        for u in links:
            if u not in seen:
                seen.add(u)
                ordered.append(u)
                new_count += 1
        if new_count == 0:
            break
    return ordered


def main():
    max_pages = int(sys.argv[1]) if len(sys.argv) > 1 else 8
    print(f"Collecting links from up to {max_pages} pages...")
    links = collect_links(max_pages=max_pages)
    print(f"Found {len(links)} candidate Q&A links. Fetching details...")

    # Load existing items if present so we can keep older items too
    existing = {}
    if os.path.exists(OUT_PATH):
        try:
            with open(OUT_PATH, "r", encoding="utf-8") as f:
                old = json.load(f)
                for item in old.get("items", []):
                    existing[item["id"]] = item
        except Exception:
            pass

    results = dict(existing)
    fetched_new = 0
    with ThreadPoolExecutor(max_workers=3) as ex:
        futs = {ex.submit(parse_detail, u): u for u in links}
        for fut in as_completed(futs):
            u = futs[fut]
            try:
                item = fut.result()
                if item:
                    if item["id"] not in results:
                        fetched_new += 1
                    results[item["id"]] = item
            except Exception as e:
                print(f"Error {u}: {e}", file=sys.stderr)

    items = sorted(results.values(), key=lambda x: (x.get("ts", 0), int(x["id"]) if x["id"].isdigit() else 0), reverse=True)
    # Keep up to 200 most recent items to keep PWA JSON lightweight
    items = items[:200]

    vn_tz = timezone(timedelta(hours=7))
    payload = {
        "updatedAt": datetime.now(vn_tz).strftime("%Y-%m-%d %H:%M"),
        "source": "Cổng TTĐT Chính phủ (chinhsachonline.chinhphu.vn) – Bộ Nông nghiệp và Môi trường",
        "sourceUrl": LIST_URL,
        "categories": [{"id": cid, "name": name} for cid, name, _ in CATEGORIES],
        "total": len(items),
        "items": items,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)

    print(f"Saved {len(items)} items ({fetched_new} new) to {OUT_PATH}")
    # Print category breakdown
    counts = {}
    for it in items:
        counts[it["cat"]] = counts.get(it["cat"], 0) + 1
    for cid, name, _ in CATEGORIES:
        print(f"  - {name}: {counts.get(cid, 0)}")


if __name__ == "__main__":
    main()
