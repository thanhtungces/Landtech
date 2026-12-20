#!/usr/bin/env python3
"""
Fetch Land & related legal documents (Luật, Nghị định, Thông tư, Văn bản hợp nhất, Quyết định)
from two official Vietnamese government sources:
  1. Cục Quản lý đất đai – Bộ Nông nghiệp và Môi trường (qldd.mae.gov.vn)
  2. Cổng Thông tin điện tử Chính phủ – Hệ thống văn bản (vanban.chinhphu.vn)
Merge, deduplicate by document code, and save to data/land_docs.json.
"""
import html as htmllib
import json
import math
import os
import re
import sys
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone, timedelta
from http.cookiejar import CookieJar

QLDD_BASE = "https://qldd.mae.gov.vn"
CP_BASE = "https://vanban.chinhphu.vn"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(ROOT_DIR, "data", "land_docs.json")
QA_PATH = os.path.join(ROOT_DIR, "data", "land_qa.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LandTechBot/2.0; +https://github.com/thanhtungces/Landtech)",
    "Accept": "text/html,application/xhtml+xml",
}

DOC_TYPES = [
    ("luat", "Luật & Nghị quyết"),
    ("nghi-dinh", "Nghị định"),
    ("thong-tu", "Thông tư"),
    ("vbhn", "Văn bản hợp nhất"),
    ("khac", "Quyết định & Văn bản khác"),
]

# Normalize Cyrillic lookalike characters that occasionally appear in gov portals (e.g. NĐ-CР)
CYRILLIC_MAP = str.maketrans({
    "А": "A", "а": "a", "В": "B", "Е": "E", "е": "e", "К": "K", "к": "k",
    "М": "M", "Н": "H", "О": "O", "о": "o", "Р": "P", "р": "p",
    "С": "C", "с": "c", "Т": "T", "Х": "X", "х": "x", "І": "I", "і": "i",
})


def norm_homoglyphs(s):
    return (s or "").translate(CYRILLIC_MAP)


def clean(s):
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    s = htmllib.unescape(s)
    s = norm_homoglyphs(s)
    return re.sub(r"\s+", " ", s).strip()


def normalize_type(type_raw, code):
    c = norm_homoglyphs(code or "").lower()
    t = norm_homoglyphs(type_raw or "").lower()

    # Check document code first (most reliable; portals occasionally mislabel type_raw)
    if "vbhn" in c or "hợp nhất" in t:
        return "vbhn"
    if "nđ-cp" in c or "nd-cp" in c or "/nđ-" in c:
        return "nghi-dinh"
    if "/tt-" in c or "/ttlt-" in c or "tt-b" in c:
        return "thong-tu"
    if "/qh" in c or "/nq-cp" in c or "/nq-ubtvqh" in c or "-nq/tw" in c or "/ubtvqh" in c:
        return "luat"
    if "/qđ-" in c or "/qd-" in c:
        return "khac"

    # Fallback to type_raw
    if "nghị định" in t:
        return "nghi-dinh"
    if "thông tư" in t:
        return "thong-tu"
    if "luật" in t or "nghị quyết" in t or "pháp lệnh" in t:
        return "luat"
    if "hợp nhất" in t:
        return "vbhn"
    return "khac"


def normalize_type_raw(doc_type, type_raw):
    tr = clean(type_raw)
    mapping = {
        "nghi-dinh": "Nghị định",
        "thong-tu": "Thông tư",
        "vbhn": "Văn bản hợp nhất",
    }
    if doc_type in mapping:
        # Fix portal mislabeling like "LUẬT" on 71/2024/NĐ-CP or "Nghị định" on VBHN
        if not tr or (doc_type == "nghi-dinh" and "nghị định" not in tr.lower()) or \
           (doc_type == "thong-tu" and "thông tư" not in tr.lower()) or \
           (doc_type == "vbhn" and "hợp nhất" not in tr.lower()):
            return mapping[doc_type]
    if tr.isupper() and len(tr) <= 20:
        return tr.capitalize()
    return tr or mapping.get(doc_type, "Văn bản")


def code_key(code):
    """Canonical key for deduplicating documents across portals."""
    c = norm_homoglyphs(code or "").strip().upper()
    c = re.sub(r"^SỐ\s+", "", c)
    c = re.sub(r"\s+", "", c)
    # Strip leading zeros on document number: 03/2025/NĐ-CP == 3/2025/NĐ-CP
    c = re.sub(r"^0+(\d)", r"\1", c)
    return c


def parse_date_ts(date_str):
    m = re.search(r"(\d{1,2})[/-](\d{1,2})[/-](\d{4})", date_str or "")
    if not m:
        return "", 0
    d, mo, y = int(m.group(1)), int(m.group(2)), int(m.group(3))
    norm = f"{d:02d}/{mo:02d}/{y:04d}"
    try:
        ts = int(datetime(y, mo, d, tzinfo=timezone(timedelta(hours=7))).timestamp())
    except ValueError:
        ts = 0
    return norm, ts


# ---------------------------------------------------------------------------
# Source 1: Cục Quản lý đất đai – Bộ NN&MT (qldd.mae.gov.vn)
# ---------------------------------------------------------------------------

def fetch_qldd_doc(doc_id):
    url = f"{QLDD_BASE}/van-ban-{doc_id}.htm"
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

    doc_type = normalize_type(type_raw, code)
    doc_field = field("Lĩnh vực")
    signer = field("Người ký")
    agency = field("Cơ quan ban hành")
    date_raw = field("Ngày ban hành")
    date_str, ts = parse_date_ts(date_raw)

    files = []
    seen_f = set()
    m_att = re.search(r"File đính kèm</td>\s*<td[^>]*>(.*?)</td>", raw, re.S | re.I)
    if m_att:
        for fm in re.finditer(r'href="([^"]+)"[^>]*>([^<]+)<', m_att.group(1)):
            furl = fm.group(1).strip()
            fname = clean(fm.group(2))
            if not furl.startswith("http"):
                furl = QLDD_BASE + ("" if furl.startswith("/") else "/") + furl
            furl_enc = urllib.request.quote(furl, safe=":/?&=%")
            if fname and furl_enc not in seen_f:
                seen_f.add(furl_enc)
                files.append({"name": fname, "url": furl_enc})

    return {
        "id": str(doc_id),
        "qlddId": doc_id,
        "code": code,
        "type": doc_type,
        "typeRaw": normalize_type_raw(doc_type, type_raw),
        "title": title or code,
        "field": doc_field or "Đất đai",
        "signer": signer,
        "agency": agency or ("Chính phủ" if doc_type == "nghi-dinh" else ""),
        "date": date_str or date_raw,
        "ts": ts,
        "url": url,
        "source": "qldd",
        "files": files,
    }


def fetch_all_qldd(existing_by_qldd, full_scan=False):
    max_existing = max(existing_by_qldd.keys(), default=257)
    min_existing = min(existing_by_qldd.keys(), default=999)

    # Always backfill 110..max_existing if older IDs (<160) are missing, or on --full
    if full_scan or min_existing > 120 or len(existing_by_qldd) < 120:
        start_id = 110
    else:
        start_id = max(110, max_existing - 5)
    end_id = max(max_existing, 257) + 25

    ids_to_fetch = [
        i for i in range(start_id, end_id + 1)
        if full_scan or i not in existing_by_qldd or i >= max_existing - 2
    ]
    print(f"[QLDD] Fetching IDs {start_id}..{end_id} ({len(ids_to_fetch)} requests)...")

    out = dict(existing_by_qldd)
    added = 0
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch_qldd_doc, i): i for i in ids_to_fetch}
        for fut in as_completed(futs):
            i = futs[fut]
            try:
                doc = fut.result()
                if doc:
                    if i not in out:
                        added += 1
                    out[i] = doc
            except Exception as e:
                print(f"[QLDD] Doc {i} error: {e}", file=sys.stderr)
    print(f"[QLDD] Total: {len(out)} docs ({added} new)")
    return out


# ---------------------------------------------------------------------------
# Source 2: Cổng Thông tin điện tử Chính phủ (vanban.chinhphu.vn)
# ---------------------------------------------------------------------------

def _extract_asp_form(raw_html):
    d = {}
    for m in re.finditer(r"<input\b([^>]*)>", raw_html, re.I):
        attrs = m.group(1)
        tp = re.search(r'type=["\']([^"\']*)["\']', attrs, re.I)
        nm = re.search(r'name=["\']([^"\']*)["\']', attrs, re.I)
        vm = re.search(r'value=["\']([^"\']*)["\']', attrs, re.I)
        if not nm:
            continue
        t = tp.group(1).lower() if tp else "text"
        if t in ("submit", "button", "image", "checkbox", "radio"):
            continue
        d[nm.group(1)] = htmllib.unescape(vm.group(1)) if vm else ""
    return d


def _friendly_file_label(furl, idx, total):
    low = furl.lower().split("?")[0]
    if low.endswith(".pdf"):
        ext = "PDF"
    elif low.endswith(".docx") or low.endswith(".doc"):
        ext = "Word"
    elif low.endswith(".zip") or low.endswith(".rar"):
        ext = "Tệp nén"
    else:
        ext = "Tài liệu"
    return f"Tải {ext}" if total == 1 else f"Tải {ext} ({idx})"


def _infer_agency_and_type(doc_type, code, default_agency):
    c = (code or "").upper()
    if doc_type == "nghi-dinh" or "NĐ-CP" in c or "NQ-CP" in c:
        return "Chính phủ"
    if "/QH" in c:
        return "Quốc hội"
    if "UBTVQH" in c:
        return "Ủy ban Thường vụ Quốc hội"
    if "BNNMT" in c:
        return "Bộ Nông nghiệp và Môi trường"
    if "BTNMT" in c:
        return "Bộ Tài nguyên và Môi trường"
    if "BTC" in c:
        return "Bộ Tài chính"
    if "BXD" in c:
        return "Bộ Xây dựng"
    if "BTP" in c:
        return "Bộ Tư pháp"
    if "TT-TTCP" in c:
        return "Thanh tra Chính phủ"
    if "QĐ-TTG" in c:
        return "Thủ tướng Chính phủ"
    return default_agency


def _parse_cp_table(raw_html, default_type_raw, default_agency, field_label):
    m_tbl = re.search(
        r'<table[^>]*id=["\']ctrl_191017_163_grvDocument["\'][^>]*>(.*?)</table>',
        raw_html,
        re.S | re.I,
    )
    if not m_tbl:
        return [], 0

    total = 0
    mi = re.search(r'id=["\']document_page_info["\'][^>]*>(.*?)</div>', raw_html, re.S | re.I)
    if mi:
        info_txt = clean(mi.group(1))
        mt = re.search(r"\|\s*([\d.,]+)", info_txt)
        if mt:
            total = int(mt.group(1).replace(".", "").replace(",", ""))

    docs = []
    trs = re.findall(r"<tr[^>]*>(.*?)</tr>", m_tbl.group(1), re.S | re.I)
    for tr in trs:
        m_code = re.search(r'class=["\']code["\'][^>]*>(.*?)</span>', tr, re.S | re.I)
        if not m_code:
            continue
        code = clean(m_code.group(1))
        m_href = re.search(r'href=["\']([^"\']*docid=(\d+)[^"\']*)["\']', tr, re.I)
        if not m_href:
            continue
        href = htmllib.unescape(m_href.group(1))
        docid = m_href.group(2)
        full_url = href if href.startswith("http") else (CP_BASE + ("" if href.startswith("/") else "/") + href)

        m_dt = re.search(r'class=["\']issued-date["\'][^>]*>(.*?)</span>', tr, re.S | re.I)
        date_str, ts = parse_date_ts(clean(m_dt.group(1)) if m_dt else "")

        m_sub = re.search(r'class=["\']substract["\'][^>]*>(.*?)</span>', tr, re.S | re.I)
        title = clean(m_sub.group(1)) if m_sub else code

        raw_atts = re.findall(
            r'class=["\']bl-doc-file["\'][^>]*>\s*<a[^>]*href=["\']([^"\']+)["\']',
            tr,
            re.S | re.I,
        )
        uniq_atts = []
        seen_a = set()
        for a in raw_atts:
            a_url = htmllib.unescape(a).strip()
            if not a_url.startswith("http"):
                a_url = CP_BASE + ("" if a_url.startswith("/") else "/") + a_url
            a_enc = urllib.request.quote(a_url, safe=":/?&=%")
            if a_enc not in seen_a:
                seen_a.add(a_enc)
                uniq_atts.append(a_enc)

        files = [
            {"name": _friendly_file_label(u, idx + 1, len(uniq_atts)), "url": u}
            for idx, u in enumerate(uniq_atts)
        ]

        doc_type = normalize_type(default_type_raw, code)
        agency = _infer_agency_and_type(doc_type, code, default_agency)

        docs.append({
            "id": f"cp-{docid}",
            "cpId": int(docid),
            "code": code,
            "type": doc_type,
            "typeRaw": normalize_type_raw(doc_type, default_type_raw),
            "title": title or code,
            "field": field_label,
            "signer": "",
            "agency": agency,
            "date": date_str,
            "ts": ts,
            "url": full_url,
            "source": "chinhphu",
            "files": files,
        })
    return docs, total


def fetch_chinhphu_query(
    label,
    classid=1,
    typegroupid=4,
    cat="0",
    kw="",
    year="0",
    max_pages=6,
    min_year=0,
    field_label="Đất đai - Nhà ở",
    default_type_raw="Nghị định",
    default_agency="Chính phủ",
):
    cj = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [
        ("User-Agent", HEADERS["User-Agent"]),
        ("Accept", HEADERS["Accept"]),
    ]

    qs = f"classid={classid}&mode=1" + (f"&typegroupid={typegroupid}" if typegroupid else "")
    url = f"{CP_BASE}/he-thong-van-ban?{qs}"
    post_url = f"{CP_BASE}/default.aspx?catname=he-thong-van-ban&{qs}"

    raw1 = opener.open(url, timeout=20).read().decode("utf-8", errors="replace")
    form = _extract_asp_form(raw1)
    form["ctrl_191017_163$drdDocCategory"] = str(cat)
    form["ctrl_191017_163$drdDocOrg"] = "0"
    form["ctrl_191017_163$drdDocYear"] = str(year)
    form["ctrl_191017_163$txtSearchKeyword"] = kw
    form["ctrl_191017_163$drdRecordPerPage"] = "500"
    form["ctrl_191017_163$btnSearch"] = "Tìm kiếm"

    req = urllib.request.Request(
        post_url,
        data=urllib.parse.urlencode(form).encode("utf-8"),
        headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": url},
    )
    page_html = opener.open(req, timeout=25).read().decode("utf-8", errors="replace")
    all_docs, total = _parse_cp_table(page_html, default_type_raw, default_agency, field_label)

    pages_total = min(max_pages, max(1, math.ceil(total / 50))) if total else 1
    for p in range(2, pages_total + 1):
        # Stop early if min_year cutoff reached (results are newest-first)
        if min_year and all_docs:
            last_date = all_docs[-1].get("date", "")
            my = re.search(r"(\d{4})$", last_date)
            if my and int(my.group(1)) < min_year:
                break
        fnext = _extract_asp_form(page_html)
        fnext["__EVENTTARGET"] = "ctrl_191017_163$grvDocument"
        fnext["__EVENTARGUMENT"] = f"Page${p}"
        fnext["ctrl_191017_163$drdDocCategory"] = str(cat)
        fnext["ctrl_191017_163$drdDocOrg"] = "0"
        fnext["ctrl_191017_163$drdDocYear"] = str(year)
        fnext["ctrl_191017_163$txtSearchKeyword"] = kw
        fnext["ctrl_191017_163$drdRecordPerPage"] = "500"
        req_p = urllib.request.Request(
            post_url,
            data=urllib.parse.urlencode(fnext).encode("utf-8"),
            headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": post_url},
        )
        page_html = opener.open(req_p, timeout=25).read().decode("utf-8", errors="replace")
        p_docs, _ = _parse_cp_table(page_html, default_type_raw, default_agency, field_label)
        if not p_docs:
            break
        all_docs.extend(p_docs)

    if min_year:
        filtered = []
        for d in all_docs:
            my = re.search(r"(\d{4})$", d.get("date", ""))
            if not my or int(my.group(1)) >= min_year:
                filtered.append(d)
        all_docs = filtered

    return label, all_docs, total


def extract_qa_cited_codes():
    """Find legal document codes cited in data/land_qa.json so none are missing."""
    if not os.path.exists(QA_PATH):
        return []
    try:
        with open(QA_PATH, "r", encoding="utf-8") as f:
            qa = json.load(f)
    except Exception:
        return []
    found = set()
    for it in qa.get("items", []):
        txt = f"{it.get('title', '')} {it.get('question', '')} {it.get('answer', '')}"
        for pat in (
            r"\b\d+/\d{4}/NĐ-CP\b",
            r"\b\d+/\d{4}/QH\d+\b",
            r"\b\d+/\d{4}/TT-[A-ZĐ]+\b",
        ):
            for m in re.findall(pat, txt):
                found.add(m)
    return sorted(found)


def fetch_all_chinhphu(already_have_keys):
    # Broad, high-value queries for Land, Housing, Real Estate, Construction,
    # Geodesy/Mapping, Environment, Agriculture/Forestry, Tax/Public Assets, Auctions, Notary.
    queries = [
        # --- NGHỊ ĐỊNH (Core Land & Housing: ALL years) ---
        ("ND: Đất đai - Nhà ở", dict(classid=1, typegroupid=4, cat="21", max_pages=10, field_label="Đất đai - Nhà ở")),
        ("ND: Quy hoạch (cat)", dict(classid=1, typegroupid=4, cat="1347", max_pages=4, field_label="Quy hoạch")),
        ("ND: Xây dựng (2014+)", dict(classid=1, typegroupid=4, cat="32", max_pages=6, min_year=2014, field_label="Xây dựng")),
        ("ND: Môi trường (2014+)", dict(classid=1, typegroupid=4, cat="18", max_pages=6, min_year=2014, field_label="Môi trường")),
        ("ND: Nông nghiệp (2014+)", dict(classid=1, typegroupid=4, cat="19", max_pages=5, min_year=2014, field_label="Nông nghiệp")),

        # --- NGHỊ ĐỊNH (Targeted keywords across ALL categories, ALL years) ---
        ("ND kw: đất đai", dict(classid=1, typegroupid=4, kw="đất đai", max_pages=4, field_label="Đất đai")),
        ("ND kw: sử dụng đất", dict(classid=1, typegroupid=4, kw="sử dụng đất", max_pages=4, field_label="Đất đai")),
        ("ND kw: giá đất", dict(classid=1, typegroupid=4, kw="giá đất", max_pages=2, field_label="Giá đất")),
        ("ND kw: thu hồi đất", dict(classid=1, typegroupid=4, kw="thu hồi đất", max_pages=2, field_label="Thu hồi đất")),
        ("ND kw: tiền thuê đất", dict(classid=1, typegroupid=4, kw="tiền thuê đất", max_pages=2, field_label="Tài chính đất đai")),
        ("ND kw: đất trồng lúa", dict(classid=1, typegroupid=4, kw="đất trồng lúa", max_pages=2, field_label="Đất trồng lúa")),
        ("ND kw: bồi thường", dict(classid=1, typegroupid=4, kw="bồi thường", max_pages=2, field_label="Bồi thường - TĐC")),
        ("ND kw: tái định cư", dict(classid=1, typegroupid=4, kw="tái định cư", max_pages=2, field_label="Bồi thường - TĐC")),
        ("ND kw: giấy chứng nhận", dict(classid=1, typegroupid=4, kw="giấy chứng nhận", max_pages=2, field_label="Đăng ký - Cấp GCN")),
        ("ND kw: đo đạc", dict(classid=1, typegroupid=4, kw="đo đạc", max_pages=2, field_label="Đo đạc & Bản đồ")),
        ("ND kw: bản đồ", dict(classid=1, typegroupid=4, kw="bản đồ", max_pages=2, field_label="Đo đạc & Bản đồ")),
        ("ND kw: lấn biển", dict(classid=1, typegroupid=4, kw="lấn biển", max_pages=1, field_label="Đất đai")),
        ("ND kw: nhà ở", dict(classid=1, typegroupid=4, kw="nhà ở", max_pages=3, field_label="Nhà ở")),
        ("ND kw: bất động sản", dict(classid=1, typegroupid=4, kw="bất động sản", max_pages=2, field_label="Bất động sản")),
        ("ND kw: quy hoạch", dict(classid=1, typegroupid=4, kw="quy hoạch", max_pages=3, min_year=2014, field_label="Quy hoạch")),
        ("ND kw: tài sản công", dict(classid=1, typegroupid=4, kw="tài sản công", max_pages=2, field_label="Tài sản công")),
        ("ND kw: đấu giá", dict(classid=1, typegroupid=4, kw="đấu giá", max_pages=2, field_label="Đấu giá")),
        ("ND kw: lệ phí trước bạ", dict(classid=1, typegroupid=4, kw="lệ phí trước bạ", max_pages=2, field_label="Thuế - Lệ phí")),
        ("ND kw: công chứng", dict(classid=1, typegroupid=4, kw="công chứng", max_pages=2, field_label="Công chứng")),
        ("ND kw: tài nguyên", dict(classid=1, typegroupid=4, kw="tài nguyên", max_pages=3, min_year=2014, field_label="Tài nguyên")),
        ("ND kw: lâm nghiệp", dict(classid=1, typegroupid=4, kw="lâm nghiệp", max_pages=2, min_year=2014, field_label="Lâm nghiệp")),
        ("ND kw: phân định thẩm quyền", dict(classid=1, typegroupid=4, kw="phân định thẩm quyền", max_pages=2, field_label="Chính quyền địa phương")),
        ("ND kw: phân quyền", dict(classid=1, typegroupid=4, kw="phân quyền", max_pages=2, field_label="Phân quyền - Phân cấp")),
        ("ND kw: địa chính", dict(classid=1, typegroupid=4, kw="địa chính", max_pages=2, field_label="Địa chính")),
        ("ND kw: xây dựng (2018+)", dict(classid=1, typegroupid=4, kw="xây dựng", max_pages=4, min_year=2018, field_label="Xây dựng")),
        ("ND kw: đầu tư (2020+)", dict(classid=1, typegroupid=4, kw="đầu tư", max_pages=3, min_year=2020, field_label="Đầu tư")),
        ("ND kw: vi phạm hành chính (2019+)", dict(classid=1, typegroupid=4, kw="vi phạm hành chính", max_pages=4, min_year=2019, field_label="Xử phạt VPHC")),

        # --- LUẬT & NGHỊ QUYẾT ---
        ("Luật: Đất đai - Nhà ở", dict(classid=1, typegroupid=3, cat="21", max_pages=3, field_label="Đất đai - Nhà ở", default_type_raw="Luật", default_agency="Quốc hội")),
        ("VBQPPL: Đất đai - Nhà ở (2024+)", dict(classid=1, typegroupid=None, cat="21", max_pages=3, min_year=2024, field_label="Đất đai - Nhà ở", default_type_raw="Văn bản", default_agency="")),
        ("Luật kw: đất đai", dict(classid=1, typegroupid=3, kw="đất đai", max_pages=2, field_label="Đất đai", default_type_raw="Luật", default_agency="Quốc hội")),
        ("Luật kw: quy hoạch", dict(classid=1, typegroupid=3, kw="quy hoạch", max_pages=2, field_label="Quy hoạch", default_type_raw="Luật", default_agency="Quốc hội")),
        ("Luật kw: đo đạc", dict(classid=1, typegroupid=3, kw="đo đạc", max_pages=1, field_label="Đo đạc & Bản đồ", default_type_raw="Luật", default_agency="Quốc hội")),
        ("NQ CP: Đất đai - Nhà ở", dict(classid=509, typegroupid=None, cat="21", max_pages=2, field_label="Đất đai - Nhà ở", default_type_raw="Nghị quyết", default_agency="Chính phủ")),

        # --- THÔNG TƯ ---
        ("Thông tư: Đất đai - Nhà ở", dict(classid=1, typegroupid=6, cat="21", max_pages=4, min_year=2014, field_label="Đất đai - Nhà ở", default_type_raw="Thông tư", default_agency="Bộ / Cơ quan ngang bộ")),
        ("Thông tư kw: đất đai", dict(classid=1, typegroupid=6, kw="đất đai", max_pages=3, min_year=2014, field_label="Đất đai", default_type_raw="Thông tư", default_agency="Bộ / Cơ quan ngang bộ")),
        ("Thông tư kw: địa chính", dict(classid=1, typegroupid=6, kw="địa chính", max_pages=2, min_year=2014, field_label="Địa chính", default_type_raw="Thông tư", default_agency="Bộ / Cơ quan ngang bộ")),
        ("Thông tư kw: đo đạc", dict(classid=1, typegroupid=6, kw="đo đạc", max_pages=2, min_year=2014, field_label="Đo đạc & Bản đồ", default_type_raw="Thông tư", default_agency="Bộ / Cơ quan ngang bộ")),

        # --- VĂN BẢN HỢP NHẤT ---
        ("VBHN: Đất đai - Nhà ở", dict(classid=2629, typegroupid=None, cat="21", max_pages=3, field_label="Đất đai - Nhà ở", default_type_raw="Văn bản hợp nhất", default_agency="Bộ / Cơ quan ngang bộ")),
        ("VBHN kw: đất đai", dict(classid=2629, typegroupid=None, kw="đất đai", max_pages=2, field_label="Đất đai", default_type_raw="Văn bản hợp nhất", default_agency="Bộ / Cơ quan ngang bộ")),
    ]

    all_docs = []
    print(f"[CP] Running {len(queries)} queries on vanban.chinhphu.vn...")
    with ThreadPoolExecutor(max_workers=6) as ex:
        futs = {ex.submit(fetch_chinhphu_query, label, **kw): label for label, kw in queries}
        for fut in as_completed(futs):
            label = futs[fut]
            try:
                _, docs, total = fut.result()
                all_docs.extend(docs)
                print(f"  [CP] {label:32s} -> {len(docs):3d} docs (portal total={total})")
            except Exception as e:
                print(f"  [CP] {label} error: {e}", file=sys.stderr)

    # Check if any Q&A-cited decrees/laws/circulars are still missing, and look them up directly
    seen_keys = set(already_have_keys)
    for d in all_docs:
        ck = code_key(d.get("code"))
        if ck:
            seen_keys.add(ck)

    qa_codes = extract_qa_cited_codes()
    missing_qa = [c for c in qa_codes if code_key(c) not in seen_keys]
    if missing_qa:
        print(f"[CP] Looking up {len(missing_qa)} missing Q&A-cited docs: {missing_qa}")

        def lookup_code(code_str):
            if "NĐ-CP" in code_str:
                tg, tr, ag = 4, "Nghị định", "Chính phủ"
            elif "/QH" in code_str:
                tg, tr, ag = None, "Nghị quyết", "Quốc hội"
            else:
                tg, tr, ag = 6, "Thông tư", "Bộ / Cơ quan ngang bộ"
            _, docs, _ = fetch_chinhphu_query(
                f"QA:{code_str}",
                classid=1,
                typegroupid=tg,
                kw=code_str,
                max_pages=1,
                field_label="Đất đai",
                default_type_raw=tr,
                default_agency=ag,
            )
            target_k = code_key(code_str)
            return [d for d in docs if code_key(d.get("code")) == target_k]

        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = [ex.submit(lookup_code, c) for c in missing_qa]
            for fut in as_completed(futs):
                try:
                    matched = fut.result()
                    if matched:
                        all_docs.extend(matched)
                        print(f"  [CP] Recovered Q&A doc: {matched[0]['code']}")
                except Exception as e:
                    print(f"  [CP] QA lookup error: {e}", file=sys.stderr)

    return all_docs


# ---------------------------------------------------------------------------
# Source 3: Công báo điện tử Chính phủ (congbao.chinhphu.vn) — BOTH PDF & Word (.docx)
# ---------------------------------------------------------------------------

CB_BASE = "https://congbao.chinhphu.vn"
CB_LAND_RE = re.compile(
    r"đất đai|sử dụng đất|giá đất|thu hồi đất|giao đất|cho thuê đất|tiền sử dụng đất|tiền thuê đất|"
    r"bồi thường|tái định cư|giấy chứng nhận|địa chính|đo đạc|bản đồ|đất trồng lúa|lấn biển|"
    r"nhà ở|bất động sản|quy hoạch|xây dựng|tài sản công|đấu giá|lệ phí trước bạ|công chứng|"
    r"tài nguyên|môi trường|lâm nghiệp|nông nghiệp|phân định thẩm quyền|phân quyền|vi phạm hành chính",
    re.I,
)


def _fetch_cb_page(loai_id, page, size=100):
    url = f"{CB_BASE}/api-searchvanban/c0/l{loai_id}/d0/h0/0-0/s{size}/trang-{page}.htm"
    req = urllib.request.Request(url, headers=HEADERS)
    raw = urllib.request.urlopen(req, timeout=25).read().decode("utf-8", errors="replace")
    blocks = raw.split('<div class="item-newspaper"')[1:]
    docs = []
    for blk in blocks:
        mc = re.search(r'class="txt-l"[^>]*>(.*?)</span>', blk, re.S)
        if not mc:
            continue
        code = clean(mc.group(1))
        code = re.sub(r"^Ký hiệu\s*:\s*", "", code, flags=re.I).strip()
        if not code:
            continue

        ms = re.search(r'<a[^>]*href="(/van-ban/[^"]+\.htm)"[^>]*class="sapo"[^>]*>(.*?)</a>', blk, re.S)
        if not ms:
            ms = re.search(r'<a[^>]*href="(/van-ban/[^"]+\.htm)"[^>]*title="([^"]+)"', blk, re.S)
        if not ms:
            continue
        detail_url = CB_BASE + htmllib.unescape(ms.group(1)).strip()
        title = clean(ms.group(2))

        md = re.search(r"Ban hành\s*:\s*(\d{1,2}/\d{1,2}/\d{4})", blk, re.I)
        date_str, ts = parse_date_ts(md.group(1) if md else "")

        mt = re.search(r'<p\s+class="tt"[^>]*>(.*?)</p>', blk, re.S)
        type_raw = clean(mt.group(1)) if mt else ""

        # Extract BOTH PDF and Word (.docx/.doc) download links from lstdowload
        files = []
        seen_ext = {"pdf": 0, "word": 0}
        m_dl = re.search(r'<div\s+class="lstdowload"[^>]*>(.*?)</div>', blk, re.S)
        if m_dl:
            for fm in re.finditer(r'href="([^"]+)"[^>]*data-file="([^"]*)"', m_dl.group(1), re.S):
                furl = htmllib.unescape(fm.group(1)).strip()
                fname = clean(fm.group(2)).lower()
                if fname.endswith(".pdf") or ".pdf" in furl.lower():
                    seen_ext["pdf"] += 1
                    lbl = "Tải PDF" if seen_ext["pdf"] == 1 else f"Tải PDF ({seen_ext['pdf']})"
                    files.append({"name": lbl, "url": furl})
                elif fname.endswith((".docx", ".doc")) or ".doc" in furl.lower():
                    seen_ext["word"] += 1
                    lbl = "Tải Word" if seen_ext["word"] == 1 else f"Tải Word ({seen_ext['word']})"
                    files.append({"name": lbl, "url": furl})

        doc_type = normalize_type(type_raw, code)
        agency = _infer_agency_and_type(doc_type, code, "Chính phủ" if doc_type == "nghi-dinh" else "")
        m_id = re.search(r"-(\d+)\.htm$", detail_url)
        cid = f"cb-{m_id.group(1)}" if m_id else f"cb-{code_key(code)}"

        docs.append({
            "id": cid,
            "code": code,
            "type": doc_type,
            "typeRaw": normalize_type_raw(doc_type, type_raw),
            "title": title or code,
            "field": "Đất đai",
            "signer": "",
            "agency": agency,
            "date": date_str,
            "ts": ts,
            "url": detail_url,
            "source": "congbao",
            "files": files,
        })
    return docs


def fetch_congbao_chinhphu(existing_keys):
    """Fetch newest 2020-2026 central docs (PDF + Word) from congbao.chinhphu.vn."""
    tasks = []
    # l1=Nghị định (1400 newest), l13=Luật (300), l6=Nghị quyết (300), l3=Thông tư (600), l7=VBHN (400)
    plan = [(1, 14), (13, 3), (6, 3), (3, 6), (7, 4)]
    for lid, pages in plan:
        for p in range(1, pages + 1):
            tasks.append((lid, p))

    print(f"[Công báo CP] Fetching {len(tasks)} pages (PDF + Word) from congbao.chinhphu.vn...")
    raw_docs = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(_fetch_cb_page, lid, p, 100): (lid, p) for lid, p in tasks}
        for fut in as_completed(futs):
            lid, p = futs[fut]
            try:
                raw_docs.extend(fut.result())
            except Exception as e:
                print(f"  [Công báo CP] l{lid} p{p} err: {e}", file=sys.stderr)

    # Keep all docs matching existing keys (to attach Word+PDF) OR brand-new land/related docs
    selected = []
    matched_existing = 0
    new_land = 0
    for d in raw_docs:
        ck = code_key(d.get("code"))
        if ck in existing_keys:
            selected.append(d)
            matched_existing += 1
        elif CB_LAND_RE.search(d.get("title", "")):
            selected.append(d)
            new_land += 1

    print(f"[Công báo CP] Scanned {len(raw_docs)} docs -> {matched_existing} enriched with Word+PDF, {new_land} new land-related")
    return selected


# ---------------------------------------------------------------------------
# Merge & Deduplicate
# ---------------------------------------------------------------------------

def _file_kind(f):
    u = (f.get("url") or "").lower()
    n = (f.get("name") or "").lower()
    if ".docx" in u or ".doc" in u or "word" in n or n.endswith((".doc", ".docx")):
        return "word"
    if ".pdf" in u or "pdf" in n:
        return "pdf"
    return "other"


def _organize_files(files):
    """Deduplicate and order files cleanly: PDF(s) + Word(s) + other attachments."""
    pdfs, words, others = [], [], []
    seen_u = set()
    for f in files:
        u = f.get("url") or ""
        if not u or u in seen_u:
            continue
        seen_u.add(u)
        k = _file_kind(f)
        if k == "pdf":
            if len(pdfs) < 2:
                pdfs.append(f)
        elif k == "word":
            if len(words) < 2:
                words.append(f)
        else:
            if len(others) < 2:
                others.append(f)
    return pdfs + words + others


def merge_doc(existing, incoming):
    """Merge two records representing the same legal document."""
    # Prefer QLDD metadata (has signer & full agency), else vanban.chinhphu.vn, else congbao
    rank = {"qldd": 3, "chinhphu": 2, "congbao": 1}
    if rank.get(incoming.get("source"), 0) > rank.get(existing.get("source"), 0):
        base, other = dict(incoming), existing
    else:
        base, other = dict(existing), incoming

    if not base.get("signer") and other.get("signer"):
        base["signer"] = other["signer"]
    if not base.get("agency") and other.get("agency"):
        base["agency"] = other["agency"]
    if (not base.get("ts") or base.get("ts") == 0) and other.get("ts"):
        base["ts"] = other["ts"]
        base["date"] = other["date"]
    if len(other.get("title", "")) > len(base.get("title", "")) + 15:
        base["title"] = other["title"]
    if not base.get("qlddId") and other.get("qlddId"):
        base["qlddId"] = other["qlddId"]
    if not base.get("cpId") and other.get("cpId"):
        base["cpId"] = other["cpId"]

    # Combine files from all sources so BOTH PDF and Word (.docx) are present
    base["files"] = _organize_files(list(base.get("files") or []) + list(other.get("files") or []))

    # Keep alternate portal link if from different portals
    if other.get("url") and other["url"] != base.get("url") and not base.get("altUrl"):
        base["altUrl"] = other["url"]

    return base


def main():
    full_scan = "--full" in sys.argv
    existing_qldd = {}
    existing_other = []

    if os.path.exists(OUT_PATH):
        try:
            with open(OUT_PATH, "r", encoding="utf-8") as f:
                old = json.load(f)
                for it in old.get("items", []):
                    it["code"] = clean(it.get("code", ""))
                    it["title"] = clean(it.get("title", ""))
                    it["type"] = normalize_type(it.get("typeRaw", ""), it["code"])
                    it["typeRaw"] = normalize_type_raw(it["type"], it.get("typeRaw", ""))
                    if "qlddId" in it:
                        qid = int(it["qlddId"])
                        it["source"] = it.get("source", "qldd")
                        existing_qldd[qid] = it
                    elif str(it.get("id", "")).isdigit():
                        qid = int(it["id"])
                        it["id"] = str(qid)
                        it["qlddId"] = qid
                        it["source"] = "qldd"
                        existing_qldd[qid] = it
                    else:
                        existing_other.append(it)
        except Exception as e:
            print(f"Warning reading existing {OUT_PATH}: {e}", file=sys.stderr)

    # 1. Fetch from Cục Quản lý đất đai (qldd.mae.gov.vn)
    qldd_docs = fetch_all_qldd(existing_qldd, full_scan=full_scan)

    # 2. Fetch from Cổng TTĐT Chính phủ (vanban.chinhphu.vn)
    qldd_keys = {code_key(d.get("code")) for d in qldd_docs.values() if d.get("code")}
    cp_docs = fetch_all_chinhphu(qldd_keys)

    # 3. Merge QLDD + existing + CP first, then enrich with Công báo Chính phủ (PDF + Word)
    merged = {}

    def ingest(doc):
        ck = code_key(doc.get("code"))
        key = ck if ck else f"id:{doc['id']}"
        if key in merged:
            merged[key] = merge_doc(merged[key], doc)
        else:
            doc = dict(doc)
            doc["files"] = _organize_files(doc.get("files") or [])
            merged[key] = doc

    for doc in qldd_docs.values():
        ingest(doc)
    for doc in existing_other:
        ingest(doc)
    for doc in cp_docs:
        ingest(doc)

    # 4. Enrich with Công báo Chính phủ (adds Word .docx + signed PDF & newest Dec 2026 docs)
    cb_docs = fetch_congbao_chinhphu(set(merged.keys()))
    for doc in cb_docs:
        ingest(doc)

    # Sort newest first by issue timestamp, then code
    items = sorted(
        merged.values(),
        key=lambda x: (x.get("ts", 0), int(x.get("qlddId") or 0), int(x.get("cpId") or 0)),
        reverse=True,
    )

    max_qldd_id = max((int(d["qlddId"]) for d in qldd_docs.values() if d.get("qlddId")), default=257)
    vn_tz = timezone(timedelta(hours=7))
    payload = {
        "updatedAt": datetime.now(vn_tz).strftime("%Y-%m-%d %H:%M"),
        "source": "Cục Quản lý đất đai (Bộ NN&MT), Cổng TTĐT & Công báo Chính phủ",
        "sourceUrl": f"{CP_BASE}/he-thong-van-ban?classid=1&mode=1&typegroupid=4",
        "types": [{"id": tid, "name": name} for tid, name in DOC_TYPES],
        "total": len(items),
        "maxId": max_qldd_id,
        "items": items,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(OUT_PATH) / 1024
    pdf_c = sum(1 for it in items if any(_file_kind(f) == "pdf" for f in it.get("files", [])))
    word_c = sum(1 for it in items if any(_file_kind(f) == "word" for f in it.get("files", [])))
    both_c = sum(1 for it in items if any(_file_kind(f) == "pdf" for f in it.get("files", [])) and any(_file_kind(f) == "word" for f in it.get("files", [])))
    print(f"\nSaved {len(items)} legal docs ({size_kb:.1f} KB) to {OUT_PATH}")
    print(f"  Formats: PDF={pdf_c} | Word={word_c} | Both PDF+Word={both_c}")
    counts = {}
    for it in items:
        counts[it["type"]] = counts.get(it["type"], 0) + 1
    for tid, name in DOC_TYPES:
        print(f"  - {name}: {counts.get(tid, 0)}")


if __name__ == "__main__":
    main()
