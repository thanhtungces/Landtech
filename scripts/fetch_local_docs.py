#!/usr/bin/env python3
"""
Fetch provincial Land legal documents (Quyết định UBND, Nghị quyết HĐND, Văn bản hợp nhất)
for all 34 provinces & centrally-governed cities of Vietnam (2025-2026 administrative structure:
9 centrally-governed cities + 25 provinces; default: Thành phố Đồng Nai).

Sources:
  1. Công báo Thành phố Đồng Nai (congbao.dongnai.gov.vn) — fresh 2020-2026 Đồng Nai land docs
  2. Cổng TTĐT Chính phủ – Văn bản UBND/HĐND tỉnh, thành phố (vanban.chinhphu.vn, orggroupid=6)
     covering all 34 provinces/cities (including all 63 pre-merger provinces mapped to the 34).

Saves compact JSON to data/land_local_docs.json.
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

CP_BASE = "https://vanban.chinhphu.vn"
DN_BASE = "https://congbao.dongnai.gov.vn"
ROOT_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_PATH = os.path.join(ROOT_DIR, "data", "land_local_docs.json")

HEADERS = {
    "User-Agent": "Mozilla/5.0 (compatible; LandTechBot/2.0; +https://github.com/thanhtungces/Landtech)",
    "Accept": "text/html,application/xhtml+xml",
}

CYRILLIC_MAP = str.maketrans({
    "А": "A", "а": "a", "В": "B", "Е": "E", "е": "e", "К": "K", "к": "k",
    "М": "M", "Н": "H", "О": "O", "о": "o", "Р": "P", "р": "p",
    "С": "C", "с": "c", "Т": "T", "Х": "X", "х": "x", "І": "I", "і": "i",
})

# Official 34 provincial-level administrative units of Vietnam (as of Dec 2026):
# 09 centrally-governed cities + 25 provinces.
# Each entry: id, name, isCity, mergedFrom, note, portalUrl, cpOrgs [(orgId, agencyLabel), ...], matchTerms [...]
PROVINCES = [
    {
        "id": "dong-nai",
        "name": "Thành phố Đồng Nai",
        "isCity": True,
        "mergedFrom": ["Đồng Nai", "Bình Phước"],
        "note": "Hợp nhất Đồng Nai & Bình Phước · Thành phố trực thuộc TW từ 30/04/2026",
        "portalUrl": "https://congbao.dongnai.gov.vn/vi/vanban/vbqppl/",
        "cpOrgs": [("73", "UBND Đồng Nai"), ("609", "HĐND Đồng Nai"), ("54", "UBND Bình Phước (cũ)")],
        "matchTerms": ["đồng nai", "bình phước"],
    },
    {
        "id": "ha-noi",
        "name": "Thành phố Hà Nội",
        "isCity": True,
        "mergedFrom": ["Hà Nội"],
        "note": "Thủ đô · Giữ nguyên không sáp nhập",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("43", "UBND TP. Hà Nội"), ("65", "UBND tỉnh Hà Tây (cũ)")],
        "matchTerms": ["hà nội", "hà tây"],
    },
    {
        "id": "ho-chi-minh",
        "name": "Thành phố Hồ Chí Minh",
        "isCity": True,
        "mergedFrom": ["TP. Hồ Chí Minh", "Bà Rịa - Vũng Tàu", "Bình Dương"],
        "note": "Hợp nhất TP. Hồ Chí Minh, Bà Rịa - Vũng Tàu & Bình Dương",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("44", "UBND TP. Hồ Chí Minh"), ("138", "HĐND TP. Hồ Chí Minh"), ("52", "UBND Bình Dương (cũ)"), ("46", "UBND Bà Rịa - Vũng Tàu (cũ)")],
        "matchTerms": ["hồ chí minh", "tp.hcm", "bình dương", "bà rịa", "vũng tàu"],
    },
    {
        "id": "hai-phong",
        "name": "Thành phố Hải Phòng",
        "isCity": True,
        "mergedFrom": ["Hải Phòng", "Hải Dương"],
        "note": "Hợp nhất Hải Phòng & Hải Dương",
        "portalUrl": "https://congbao.haiphong.gov.vn/",
        "cpOrgs": [("59", "UBND TP. Hải Phòng"), ("68", "UBND Hải Dương (cũ)")],
        "matchTerms": ["hải phòng", "hải dương"],
    },
    {
        "id": "da-nang",
        "name": "Thành phố Đà Nẵng",
        "isCity": True,
        "mergedFrom": ["Đà Nẵng", "Quảng Nam"],
        "note": "Hợp nhất Đà Nẵng & Quảng Nam",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("60", "UBND TP. Đà Nẵng"), ("90", "UBND Quảng Nam (cũ)")],
        "matchTerms": ["đà nẵng", "quảng nam"],
    },
    {
        "id": "can-tho",
        "name": "Thành phố Cần Thơ",
        "isCity": True,
        "mergedFrom": ["Cần Thơ", "Sóc Trăng", "Hậu Giang"],
        "note": "Hợp nhất Cần Thơ, Sóc Trăng & Hậu Giang",
        "portalUrl": "https://congbao.cantho.gov.vn/",
        "cpOrgs": [("58", "UBND TP. Cần Thơ"), ("94", "UBND Sóc Trăng (cũ)"), ("69", "UBND Hậu Giang (cũ)")],
        "matchTerms": ["cần thơ", "sóc trăng", "hậu giang"],
    },
    {
        "id": "hue",
        "name": "Thành phố Huế",
        "isCity": True,
        "mergedFrom": ["Thừa Thiên Huế"],
        "note": "Giữ nguyên không sáp nhập · Thành phố trực thuộc TW từ 01/01/2025",
        "portalUrl": "https://congbao.hue.gov.vn/",
        "cpOrgs": [("99", "UBND TP. Huế / Thừa Thiên Huế"), ("16165", "HĐND TP. Huế")],
        "matchTerms": ["thừa thiên huế", "thừa thiên - huế", "thành phố huế"],
    },
    {
        "id": "bac-ninh",
        "name": "Thành phố Bắc Ninh",
        "isCity": True,
        "mergedFrom": ["Bắc Ninh", "Bắc Giang"],
        "note": "Hợp nhất Bắc Ninh & Bắc Giang · Thành phố trực thuộc TW từ 20/09/2026",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("50", "UBND Bắc Ninh"), ("48", "UBND Bắc Giang (cũ)")],
        "matchTerms": ["bắc ninh", "bắc giang"],
    },
    {
        "id": "quang-ninh",
        "name": "Thành phố Quảng Ninh",
        "isCity": True,
        "mergedFrom": ["Quảng Ninh"],
        "note": "Giữ nguyên không sáp nhập · Thành phố trực thuộc TW",
        "portalUrl": "https://congbao.quangninh.gov.vn/",
        "cpOrgs": [("92", "UBND Quảng Ninh")],
        "matchTerms": ["quảng ninh"],
    },
    {
        "id": "an-giang",
        "name": "Tỉnh An Giang",
        "isCity": False,
        "mergedFrom": ["An Giang", "Kiên Giang"],
        "note": "Hợp nhất An Giang & Kiên Giang",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("45", "UBND An Giang"), ("14118", "HĐND An Giang"), ("76", "UBND Kiên Giang (cũ)"), ("15940", "HĐND Kiên Giang (cũ)")],
        "matchTerms": ["an giang", "kiên giang"],
    },
    {
        "id": "ca-mau",
        "name": "Tỉnh Cà Mau",
        "isCity": False,
        "mergedFrom": ["Cà Mau", "Bạc Liêu"],
        "note": "Hợp nhất Cà Mau & Bạc Liêu",
        "portalUrl": "https://congbao.camau.gov.vn/",
        "cpOrgs": [("57", "UBND Cà Mau"), ("469", "HĐND Cà Mau"), ("47", "UBND Bạc Liêu (cũ)")],
        "matchTerms": ["cà mau", "bạc liêu"],
    },
    {
        "id": "cao-bang",
        "name": "Tỉnh Cao Bằng",
        "isCity": False,
        "mergedFrom": ["Cao Bằng"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.caobang.gov.vn/",
        "cpOrgs": [("56", "UBND Cao Bằng")],
        "matchTerms": ["cao bằng"],
    },
    {
        "id": "dak-lak",
        "name": "Tỉnh Đắk Lắk",
        "isCity": False,
        "mergedFrom": ["Đắk Lắk", "Phú Yên"],
        "note": "Hợp nhất Đắk Lắk & Phú Yên",
        "portalUrl": "https://congbao.daklak.gov.vn/",
        "cpOrgs": [("71", "UBND Đắk Lắk"), ("88", "UBND Phú Yên (cũ)")],
        "matchTerms": ["đắk lắk", "đăk lăk", "phú yên"],
    },
    {
        "id": "dien-bien",
        "name": "Tỉnh Điện Biên",
        "isCity": False,
        "mergedFrom": ["Điện Biên"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.dienbien.gov.vn/",
        "cpOrgs": [("70", "UBND Điện Biên")],
        "matchTerms": ["điện biên"],
    },
    {
        "id": "dong-thap",
        "name": "Tỉnh Đồng Tháp",
        "isCity": False,
        "mergedFrom": ["Đồng Tháp", "Tiền Giang"],
        "note": "Hợp nhất Đồng Tháp & Tiền Giang",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("74", "UBND Đồng Tháp"), ("100", "UBND Tiền Giang (cũ)")],
        "matchTerms": ["đồng tháp", "tiền giang"],
    },
    {
        "id": "gia-lai",
        "name": "Tỉnh Gia Lai",
        "isCity": False,
        "mergedFrom": ["Gia Lai", "Bình Định"],
        "note": "Hợp nhất Gia Lai & Bình Định",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("61", "UBND Gia Lai"), ("53", "UBND Bình Định (cũ)"), ("529", "HĐND Bình Định (cũ)")],
        "matchTerms": ["gia lai", "bình định"],
    },
    {
        "id": "ha-tinh",
        "name": "Tỉnh Hà Tĩnh",
        "isCity": False,
        "mergedFrom": ["Hà Tĩnh"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.hatinh.gov.vn/",
        "cpOrgs": [("66", "UBND Hà Tĩnh"), ("669", "HĐND Hà Tĩnh")],
        "matchTerms": ["hà tĩnh"],
    },
    {
        "id": "hung-yen",
        "name": "Tỉnh Hưng Yên",
        "isCity": False,
        "mergedFrom": ["Hưng Yên", "Thái Bình"],
        "note": "Hợp nhất Hưng Yên & Thái Bình",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("67", "UBND Hưng Yên"), ("97", "UBND Thái Bình (cũ)")],
        "matchTerms": ["hưng yên", "thái bình"],
    },
    {
        "id": "khanh-hoa",
        "name": "Tỉnh Khánh Hòa",
        "isCity": False,
        "mergedFrom": ["Khánh Hòa", "Ninh Thuận"],
        "note": "Hợp nhất Khánh Hòa & Ninh Thuận",
        "portalUrl": "https://congbao.khanhhoa.gov.vn/",
        "cpOrgs": [("75", "UBND Khánh Hòa"), ("86", "UBND Ninh Thuận (cũ)"), ("429", "HĐND Ninh Thuận (cũ)")],
        "matchTerms": ["khánh hòa", "ninh thuận"],
    },
    {
        "id": "lai-chau",
        "name": "Tỉnh Lai Châu",
        "isCity": False,
        "mergedFrom": ["Lai Châu"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("78", "UBND Lai Châu")],
        "matchTerms": ["lai châu"],
    },
    {
        "id": "lam-dong",
        "name": "Tỉnh Lâm Đồng",
        "isCity": False,
        "mergedFrom": ["Lâm Đồng", "Đắk Nông", "Bình Thuận"],
        "note": "Hợp nhất Lâm Đồng, Đắk Nông & Bình Thuận",
        "portalUrl": "https://congbao.lamdong.gov.vn/",
        "cpOrgs": [("81", "UBND Lâm Đồng"), ("14960", "HĐND Lâm Đồng"), ("72", "UBND Đắk Nông (cũ)"), ("55", "UBND Bình Thuận (cũ)"), ("15942", "HĐND Bình Thuận (cũ)")],
        "matchTerms": ["lâm đồng", "đắk nông", "đăk nông", "bình thuận"],
    },
    {
        "id": "lang-son",
        "name": "Tỉnh Lạng Sơn",
        "isCity": False,
        "mergedFrom": ["Lạng Sơn"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("82", "UBND Lạng Sơn"), ("137", "HĐND Lạng Sơn")],
        "matchTerms": ["lạng sơn"],
    },
    {
        "id": "lao-cai",
        "name": "Tỉnh Lào Cai",
        "isCity": False,
        "mergedFrom": ["Lào Cai", "Yên Bái"],
        "note": "Hợp nhất Lào Cai & Yên Bái",
        "portalUrl": "https://congbao.laocai.gov.vn/",
        "cpOrgs": [("80", "UBND Lào Cai"), ("106", "UBND Yên Bái (cũ)")],
        "matchTerms": ["lào cai", "yên bái"],
    },
    {
        "id": "nghe-an",
        "name": "Tỉnh Nghệ An",
        "isCity": False,
        "mergedFrom": ["Nghệ An"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.nghean.gov.vn/",
        "cpOrgs": [("84", "UBND Nghệ An"), ("349", "HĐND Nghệ An")],
        "matchTerms": ["nghệ an"],
    },
    {
        "id": "ninh-binh",
        "name": "Tỉnh Ninh Bình",
        "isCity": False,
        "mergedFrom": ["Ninh Bình", "Hà Nam", "Nam Định"],
        "note": "Hợp nhất Ninh Bình, Hà Nam & Nam Định",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("85", "UBND Ninh Bình"), ("15019", "HĐND Ninh Bình"), ("64", "UBND Hà Nam (cũ)"), ("15499", "HĐND Hà Nam (cũ)"), ("83", "UBND Nam Định (cũ)"), ("14198", "HĐND Nam Định (cũ)")],
        "matchTerms": ["ninh bình", "hà nam", "nam định"],
    },
    {
        "id": "phu-tho",
        "name": "Tỉnh Phú Thọ",
        "isCity": False,
        "mergedFrom": ["Phú Thọ", "Vĩnh Phúc", "Hòa Bình"],
        "note": "Hợp nhất Phú Thọ, Vĩnh Phúc & Hòa Bình",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("87", "UBND Phú Thọ"), ("409", "HĐND Phú Thọ"), ("105", "UBND Vĩnh Phúc (cũ)"), ("62", "UBND Hòa Bình (cũ)")],
        "matchTerms": ["phú thọ", "vĩnh phúc", "hòa bình"],
    },
    {
        "id": "quang-ngai",
        "name": "Tỉnh Quảng Ngãi",
        "isCity": False,
        "mergedFrom": ["Quảng Ngãi", "Kon Tum"],
        "note": "Hợp nhất Quảng Ngãi & Kon Tum",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("91", "UBND Quảng Ngãi"), ("77", "UBND Kon Tum (cũ)"), ("136", "HĐND Kon Tum (cũ)")],
        "matchTerms": ["quảng ngãi", "kon tum"],
    },
    {
        "id": "quang-tri",
        "name": "Tỉnh Quảng Trị",
        "isCity": False,
        "mergedFrom": ["Quảng Trị", "Quảng Bình"],
        "note": "Hợp nhất Quảng Trị & Quảng Bình",
        "portalUrl": "https://congbao.quangtri.gov.vn/",
        "cpOrgs": [("93", "UBND Quảng Trị"), ("16167", "HĐND Quảng Trị"), ("89", "UBND Quảng Bình (cũ)")],
        "matchTerms": ["quảng trị", "quảng bình"],
    },
    {
        "id": "son-la",
        "name": "Tỉnh Sơn La",
        "isCity": False,
        "mergedFrom": ["Sơn La"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.sonla.gov.vn/",
        "cpOrgs": [("95", "UBND Sơn La")],
        "matchTerms": ["sơn la"],
    },
    {
        "id": "tay-ninh",
        "name": "Tỉnh Tây Ninh",
        "isCity": False,
        "mergedFrom": ["Tây Ninh", "Long An"],
        "note": "Hợp nhất Tây Ninh & Long An",
        "portalUrl": "https://congbao.tayninh.gov.vn/",
        "cpOrgs": [("103", "UBND Tây Ninh"), ("79", "UBND Long An (cũ)")],
        "matchTerms": ["tây ninh", "long an"],
    },
    {
        "id": "thai-nguyen",
        "name": "Tỉnh Thái Nguyên",
        "isCity": False,
        "mergedFrom": ["Thái Nguyên", "Bắc Kạn"],
        "note": "Hợp nhất Thái Nguyên & Bắc Kạn",
        "portalUrl": "https://congbao.thainguyen.gov.vn/",
        "cpOrgs": [("98", "UBND Thái Nguyên"), ("49", "UBND Bắc Kạn (cũ)")],
        "matchTerms": ["thái nguyên", "bắc kạn", "bắc cạn"],
    },
    {
        "id": "thanh-hoa",
        "name": "Tỉnh Thanh Hóa",
        "isCity": False,
        "mergedFrom": ["Thanh Hóa"],
        "note": "Giữ nguyên không sáp nhập",
        "portalUrl": "https://congbao.thanhhoa.gov.vn/",
        "cpOrgs": [("96", "UBND Thanh Hóa")],
        "matchTerms": ["thanh hóa"],
    },
    {
        "id": "tuyen-quang",
        "name": "Tỉnh Tuyên Quang",
        "isCity": False,
        "mergedFrom": ["Tuyên Quang", "Hà Giang"],
        "note": "Hợp nhất Tuyên Quang & Hà Giang",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("102", "UBND Tuyên Quang"), ("16166", "HĐND Tuyên Quang"), ("63", "UBND Hà Giang (cũ)")],
        "matchTerms": ["tuyên quang", "hà giang"],
    },
    {
        "id": "vinh-long",
        "name": "Tỉnh Vĩnh Long",
        "isCity": False,
        "mergedFrom": ["Vĩnh Long", "Bến Tre", "Trà Vinh"],
        "note": "Hợp nhất Vĩnh Long, Bến Tre & Trà Vinh",
        "portalUrl": "https://vanban.chinhphu.vn/he-thong-van-ban?classid=1&mode=1&orggroupid=6",
        "cpOrgs": [("104", "UBND Vĩnh Long"), ("51", "UBND Bến Tre (cũ)"), ("101", "UBND Trà Vinh (cũ)"), ("14199", "HĐND Trà Vinh (cũ)")],
        "matchTerms": ["vĩnh long", "bến tre", "trà vinh"],
    },
]

LAND_RE = re.compile(
    r"đất đai|sử dụng đất|giá đất|bảng giá đất|hệ số điều chỉnh giá|thu hồi đất|giao đất|cho thuê đất|"
    r"tách thửa|hợp thửa|hạn mức|bồi thường|tái định cư|giấy chứng nhận|địa chính|đo đạc|bản đồ|"
    r"tiền sử dụng đất|tiền thuê đất|quỹ đất|đất trồng lúa|đất rừng|chuyển mục đích|đất ở|đất nông nghiệp|"
    r"đất phi nông nghiệp|lấn biển|nhà ở|bất động sản|quy hoạch|đấu giá quyền sử dụng|khu đô thị|tài nguyên|"
    r"cơ sở dữ liệu đất|kiểm kê đất|thống kê đất|công trình xây dựng|mặt nước|tranh chấp đất|hành lang bảo vệ",
    re.I,
)


def norm_homoglyphs(s):
    return (s or "").translate(CYRILLIC_MAP)


def clean(s):
    if not s:
        return ""
    s = re.sub(r"<[^>]+>", " ", s)
    s = htmllib.unescape(s)
    s = norm_homoglyphs(s)
    return re.sub(r"\s+", " ", s).strip()


def code_key(code):
    c = norm_homoglyphs(code or "").strip().upper()
    c = re.sub(r"^SỐ\s+", "", c)
    c = re.sub(r"\s+", "", c)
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


def classify_local_type(code, title):
    c = norm_homoglyphs(code or "").lower()
    t = norm_homoglyphs(title or "").lower()
    if "vbhn" in c or "hợp nhất" in t:
        return "vbhn", "Văn bản hợp nhất"
    if "nq-hđnd" in c or "nq-hdnd" in c or t.startswith("nghị quyết"):
        return "nq-hdnd", "Nghị quyết HĐND"
    if "qđ-ubnd" in c or "qd-ubnd" in c or t.startswith("quyết định"):
        return "qd-ubnd", "Quyết định UBND"
    if "ct-ubnd" in c or t.startswith("chỉ thị"):
        return "khac", "Chỉ thị UBND"
    return "khac", "Văn bản địa phương"


def detect_province_from_text(text):
    low = norm_homoglyphs(text or "").lower()
    for p in PROVINCES:
        for term in p["matchTerms"]:
            if term in low:
                return p["id"]
    return None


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


# ---------------------------------------------------------------------------
# Source 1: Công báo Thành phố Đồng Nai (congbao.dongnai.gov.vn)
# ---------------------------------------------------------------------------

def fetch_dongnai_congbao():
    """Fetch fresh 2020-2026 Đồng Nai land & housing documents from congbao.dongnai.gov.vn."""
    queries = [
        # All Đất đai (area=15) 2024-2026
        ("area=15 2026", "is_advance=1&q=&sfrom=01/01/2026&sto=31/12/2026&area=15&cat=0&subject=0&status=0&signer=0", False),
        ("area=15 2025", "is_advance=1&q=&sfrom=01/01/2025&sto=31/12/2025&area=15&cat=0&subject=0&status=0&signer=0", False),
        ("area=15 2024", "is_advance=1&q=&sfrom=01/01/2024&sto=31/12/2024&area=15&cat=0&subject=0&status=0&signer=0", False),
        # Still-in-force VBQPPL for Đất đai 2018-2023
        ("area=15 vbqppl 2018-2023", "is_advance=1&q=&sfrom=01/01/2018&sto=31/12/2023&area=15&cat=0&subject=0&status=1&signer=0&vbqppl=1", False),
        # Keyword VBQPPL across ALL areas (catches land docs filed under Tài chính / Xây dựng / Nhà ở)
        ("vbqppl q=đất 2025-2026", "is_advance=1&q=%C4%91%E1%BA%A5t&sfrom=01/01/2025&sto=31/12/2026&area=0&cat=0&subject=0&status=0&signer=0&vbqppl=1", True),
        ("vbqppl q=đất 2024", "is_advance=1&q=%C4%91%E1%BA%A5t&sfrom=01/01/2024&sto=31/12/2024&area=0&cat=0&subject=0&status=0&signer=0&vbqppl=1", True),
        ("vbqppl q=nhà ở 2024-2026", "is_advance=1&q=nh%C3%A0+%E1%BB%9F&sfrom=01/01/2024&sto=31/12/2026&area=0&cat=0&subject=0&status=0&signer=0&vbqppl=1", True),
    ]

    docs = []
    seen_urls = set()
    print("[ĐN Công báo] Fetching Đồng Nai land documents...")

    def run_query(label, qs, require_land_match):
        q_docs = []
        q_seen = set()
        for page in range(1, 7):
            url = f"{DN_BASE}/vi/vanban/search/?{qs}&page={page}"
            try:
                req = urllib.request.Request(url, headers=HEADERS)
                raw = urllib.request.urlopen(req, timeout=20).read().decode("utf-8", errors="replace")
            except Exception as e:
                print(f"  [ĐN] {label} p{page} error: {e}", file=sys.stderr)
                break
            rows = raw.split('<div class="table-rows">')[1:]
            if not rows:
                break
            new_on_page = 0
            for row in rows:
                mc = re.search(r'class="c-code".*?<a[^>]*href="([^"]+)"[^>]*>(.*?)</a>', row, re.S)
                if not mc:
                    continue
                href = htmllib.unescape(mc.group(1)).strip()
                detail_url = href if href.startswith("http") else (DN_BASE + href)
                if detail_url in q_seen:
                    continue
                q_seen.add(detail_url)
                new_on_page += 1

                code = clean(mc.group(2))
                mt = re.search(r'class="c-time".*?</span>(.*?)</div>', row, re.S)
                date_str, ts = parse_date_ts(clean(mt.group(1)) if mt else "")
                mi = re.search(r'class="c-intro".*?<a[^>]*>(.*?)</a>', row, re.S)
                title = clean(mi.group(1)) if mi else code

                if require_land_match and not LAND_RE.search(title):
                    continue

                files = []
                for fm in re.finditer(r'<a[^>]*href="([^"]*\?download=1[^"]*)"[^>]*title="([^"]*)"', row, re.S):
                    fhref = htmllib.unescape(fm.group(1)).strip()
                    ftitle = clean(fm.group(2))
                    furl = fhref if fhref.startswith("http") else (DN_BASE + fhref)
                    ext = "Word" if ftitle.lower().endswith((".doc", ".docx")) else ("PDF" if ftitle.lower().endswith(".pdf") else "Tệp")
                    files.append({"name": f"Tải {ext}", "url": furl})
                if not files:
                    for fm in re.finditer(r'<a[^>]*href="([^"]*\?download=1[^"]*)"', row, re.S):
                        fhref = htmllib.unescape(fm.group(1)).strip()
                        furl = fhref if fhref.startswith("http") else (DN_BASE + fhref)
                        files.append({"name": "Tải tệp", "url": furl})
                        break

                ltype, ltype_raw = classify_local_type(code, title)
                # From 30/04/2026 Đồng Nai became Thành phố Đồng Nai
                is_city_era = ts >= int(datetime(2026, 4, 30, tzinfo=timezone(timedelta(hours=7))).timestamp()) or "thành phố đồng nai" in title.lower()
                if ltype == "nq-hdnd":
                    agency = "HĐND Thành phố Đồng Nai" if is_city_era else "HĐND tỉnh Đồng Nai"
                else:
                    agency = "UBND Thành phố Đồng Nai" if is_city_era else "UBND tỉnh Đồng Nai"

                m_id = re.search(r"-(\d+)/?$", detail_url)
                doc_id = f"dn-{m_id.group(1)}" if m_id else f"dn-{abs(hash(detail_url)) % 10**9}"

                q_docs.append({
                    "id": doc_id,
                    "province": "dong-nai",
                    "code": code,
                    "type": ltype,
                    "typeRaw": ltype_raw,
                    "title": title,
                    "agency": agency,
                    "date": date_str,
                    "ts": ts,
                    "url": detail_url,
                    "source": "congbao-dn",
                    "files": files[:3],
                })
            # NukeViet wraps page > max_page back to page 1 -> stop when no new URLs
            if new_on_page == 0 or len(rows) < 40:
                break
        return label, q_docs

    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = [ex.submit(run_query, lbl, qs, req_l) for lbl, qs, req_l in queries]
        for fut in as_completed(futs):
            lbl, q_docs = fut.result()
            added = 0
            for d in q_docs:
                if d["url"] not in seen_urls:
                    seen_urls.add(d["url"])
                    docs.append(d)
                    added += 1
            print(f"  [ĐN] {lbl:26s} -> {len(q_docs):3d} docs ({added} unique)")

    print(f"[ĐN Công báo] Total unique Đồng Nai docs: {len(docs)}")
    return docs


# ---------------------------------------------------------------------------
# Source 2: vanban.chinhphu.vn (orggroupid=6 — all 34 provinces/cities)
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


def _parse_cp_local_table(raw_html, prov_id, agency_label, require_land_match=False):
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
        mt = re.search(r"\|\s*([\d.,]+)", clean(mi.group(1)))
        if mt:
            total = int(mt.group(1).replace(".", "").replace(",", ""))

    docs = []
    for tr in re.findall(r"<tr[^>]*>(.*?)</tr>", m_tbl.group(1), re.S | re.I):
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

        if require_land_match and not LAND_RE.search(title):
            continue

        pid = prov_id or detect_province_from_text(title)
        if not pid:
            continue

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
            for idx, u in enumerate(uniq_atts[:3])
        ]

        ltype, ltype_raw = classify_local_type(code, title)
        ag = agency_label
        if not ag:
            pinfo = next((x for x in PROVINCES if x["id"] == pid), None)
            ag = ("HĐND " if ltype == "nq-hdnd" else "UBND ") + (pinfo["name"] if pinfo else "")

        docs.append({
            "id": f"cpl-{docid}",
            "province": pid,
            "code": code,
            "type": ltype,
            "typeRaw": ltype_raw,
            "title": title,
            "agency": ag,
            "date": date_str,
            "ts": ts,
            "url": full_url,
            "source": "chinhphu",
            "files": files,
        })
    return docs, total


def fetch_cp_province(prov):
    cj = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", HEADERS["User-Agent"]), ("Accept", HEADERS["Accept"])]

    qs = "classid=1&mode=1&orggroupid=6"
    url = f"{CP_BASE}/he-thong-van-ban?{qs}"
    post_url = f"{CP_BASE}/default.aspx?catname=he-thong-van-ban&{qs}"

    raw1 = opener.open(url, timeout=20).read().decode("utf-8", errors="replace")
    docs = []

    for org_id, ag_label in prov["cpOrgs"]:
        # Query 1: Đất đai - Nhà ở (cat=21)
        # Query 2: Keyword "đất" across all categories (filtered by LAND_RE)
        for cat, kw, req_land in [("21", "", False), ("0", "đất", True)]:
            form = _extract_asp_form(raw1)
            form["ctrl_191017_163$drdDocCategory"] = cat
            form["ctrl_191017_163$drdDocOrg"] = org_id
            form["ctrl_191017_163$drdDocYear"] = "0"
            form["ctrl_191017_163$txtSearchKeyword"] = kw
            form["ctrl_191017_163$drdRecordPerPage"] = "100"
            form["ctrl_191017_163$btnSearch"] = "Tìm kiếm"
            try:
                req = urllib.request.Request(
                    post_url,
                    data=urllib.parse.urlencode(form).encode("utf-8"),
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": url},
                )
                page_html = opener.open(req, timeout=25).read().decode("utf-8", errors="replace")
                p_docs, total = _parse_cp_local_table(page_html, prov["id"], ag_label, require_land_match=req_land)
                docs.extend(p_docs)
                # Fetch page 2 if needed (up to 100 docs per org/query)
                if total > 50 and p_docs:
                    f2 = _extract_asp_form(page_html)
                    f2["__EVENTTARGET"] = "ctrl_191017_163$grvDocument"
                    f2["__EVENTARGUMENT"] = "Page$2"
                    f2["ctrl_191017_163$drdDocCategory"] = cat
                    f2["ctrl_191017_163$drdDocOrg"] = org_id
                    f2["ctrl_191017_163$drdDocYear"] = "0"
                    f2["ctrl_191017_163$txtSearchKeyword"] = kw
                    f2["ctrl_191017_163$drdRecordPerPage"] = "100"
                    req2 = urllib.request.Request(
                        post_url,
                        data=urllib.parse.urlencode(f2).encode("utf-8"),
                        headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": post_url},
                    )
                    html2 = opener.open(req2, timeout=25).read().decode("utf-8", errors="replace")
                    p2_docs, _ = _parse_cp_local_table(html2, prov["id"], ag_label, require_land_match=req_land)
                    docs.extend(p2_docs)
            except Exception as e:
                print(f"  [CP-Local] {prov['id']} org={org_id} cat={cat} err: {e}", file=sys.stderr)

    return prov["id"], docs


def fetch_cp_recent_global():
    """Sweep recent 2024-2026 provincial land docs across ALL orgs on vanban.chinhphu.vn."""
    cj = CookieJar()
    opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(cj))
    opener.addheaders = [("User-Agent", HEADERS["User-Agent"]), ("Accept", HEADERS["Accept"])]

    qs = "classid=1&mode=1&orggroupid=6"
    url = f"{CP_BASE}/he-thong-van-ban?{qs}"
    post_url = f"{CP_BASE}/default.aspx?catname=he-thong-van-ban&{qs}"
    raw1 = opener.open(url, timeout=20).read().decode("utf-8", errors="replace")

    docs = []
    for year in ["2026", "2025", "2024"]:
        for cat, kw, req_land in [("21", "", False), ("0", "đất đai", True), ("0", "giá đất", True), ("0", "tách thửa", True)]:
            form = _extract_asp_form(raw1)
            form["ctrl_191017_163$drdDocCategory"] = cat
            form["ctrl_191017_163$drdDocOrg"] = "0"
            form["ctrl_191017_163$drdDocYear"] = year
            form["ctrl_191017_163$txtSearchKeyword"] = kw
            form["ctrl_191017_163$drdRecordPerPage"] = "200"
            form["ctrl_191017_163$btnSearch"] = "Tìm kiếm"
            try:
                req = urllib.request.Request(
                    post_url,
                    data=urllib.parse.urlencode(form).encode("utf-8"),
                    headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": url},
                )
                page_html = opener.open(req, timeout=25).read().decode("utf-8", errors="replace")
                p_docs, total = _parse_cp_local_table(page_html, None, "", require_land_match=req_land)
                docs.extend(p_docs)
                pages = min(4, max(1, math.ceil(total / 50))) if total else 1
                for p in range(2, pages + 1):
                    fp = _extract_asp_form(page_html)
                    fp["__EVENTTARGET"] = "ctrl_191017_163$grvDocument"
                    fp["__EVENTARGUMENT"] = f"Page${p}"
                    fp["ctrl_191017_163$drdDocCategory"] = cat
                    fp["ctrl_191017_163$drdDocOrg"] = "0"
                    fp["ctrl_191017_163$drdDocYear"] = year
                    fp["ctrl_191017_163$txtSearchKeyword"] = kw
                    fp["ctrl_191017_163$drdRecordPerPage"] = "200"
                    reqp = urllib.request.Request(
                        post_url,
                        data=urllib.parse.urlencode(fp).encode("utf-8"),
                        headers={"Content-Type": "application/x-www-form-urlencoded", "Referer": post_url},
                    )
                    page_html = opener.open(reqp, timeout=25).read().decode("utf-8", errors="replace")
                    pp_docs, _ = _parse_cp_local_table(page_html, None, "", require_land_match=req_land)
                    docs.extend(pp_docs)
            except Exception as e:
                print(f"  [CP-Global] {year} cat={cat} kw={kw} err: {e}", file=sys.stderr)
    print(f"[CP-Global 2024-2026] Matched {len(docs)} provincial land docs")
    return docs


# ---------------------------------------------------------------------------
# Source 1B: Cổng TTĐT Thành phố Đồng Nai (dongnai.gov.vn) — SIGNED PDFs up to Dec 2026
# ---------------------------------------------------------------------------

DN_PORTAL = "https://dongnai.gov.vn"


def fetch_dongnai_portal_pdfs():
    """Fetch brand-new 2025-2026 signed PDFs for Thành phố Đồng Nai from dongnai.gov.vn."""
    sections = [
        ("van-ban-quy-pham-phap-luat", 4, "UBND Thành phố Đồng Nai"),
        ("van-ban-hoi-dong-nhan-dan", 2, "HĐND Thành phố Đồng Nai"),
    ]
    candidates = []
    seen_href = set()

    for sec, max_pages, default_ag in sections:
        for p in range(1, max_pages + 1):
            u = f"{DN_PORTAL}/vi/news/{sec}/" if p == 1 else f"{DN_PORTAL}/vi/news/{sec}/page-{p}/"
            try:
                raw = urllib.request.urlopen(urllib.request.Request(u, headers=HEADERS), timeout=15).read().decode("utf-8", errors="replace")
            except Exception as e:
                print(f"  [ĐN Portal] {sec} p{p} err: {e}", file=sys.stderr)
                break
            found_p = 0
            for m in re.finditer(rf'<a[^>]*href=["\'](/vi/news/{sec}/[^"\']+\.html)["\'][^>]*>(.*?)</a>', raw, re.S):
                href = m.group(1).strip()
                txt = clean(m.group(2))
                if not txt or len(txt) < 18 or href in seen_href:
                    continue
                seen_href.add(href)
                found_p += 1
                if LAND_RE.search(txt):
                    candidates.append((href, txt, default_ag))
            if found_p == 0:
                break

    print(f"[ĐN Portal PDF] Inspecting {len(candidates)} land-related articles on dongnai.gov.vn...")

    def fetch_article(item):
        href, list_title, default_ag = item
        url = DN_PORTAL + href
        try:
            raw = urllib.request.urlopen(urllib.request.Request(url, headers=HEADERS), timeout=15).read().decode("utf-8", errors="replace")
        except Exception:
            return None

        # Extract H1 title
        mh1 = re.search(r"<h1[^>]*>(.*?)</h1>", raw, re.S | re.I)
        title = clean(mh1.group(1)) if mh1 else list_title
        title = re.sub(r"\s*\(\d{2}/\d{2}/\d{4}\)\s*$", "", title).strip()

        # Extract exact date: prefer (DD/MM/YYYY) in list_title, else article:published_time / datePublished
        date_str, ts = "", 0
        md_t = re.search(r"\((\d{2}/\d{2}/\d{4})\)", list_title)
        if md_t:
            date_str, ts = parse_date_ts(md_t.group(1))
        if not ts:
            md_meta = re.search(r'(?:article:published_time"[^>]*content="|datePublished"\s*:\s*")(\d{4})-(\d{2})-(\d{2})', raw)
            if md_meta:
                date_str, ts = parse_date_ts(f"{md_meta.group(3)}/{md_meta.group(2)}/{md_meta.group(1)}")

        # Extract PDF and Word attachments from article
        raw_files = list(dict.fromkeys(re.findall(r'href=["\']([^"\']*(?:\.pdf|\.docx?)[^"\']*)["\']', raw, re.I)))
        files = []
        pdf_n = word_n = 0
        for fhref in raw_files:
            furl = htmllib.unescape(fhref).strip()
            if not furl.startswith("http"):
                furl = DN_PORTAL + ("" if furl.startswith("/") else "/") + furl
            furl = urllib.request.quote(furl, safe=":/?&=%")
            low = furl.lower()
            if low.endswith(".pdf"):
                pdf_n += 1
                files.append({"name": "Tải PDF" if pdf_n == 1 else f"Tải PDF ({pdf_n})", "url": furl})
            elif low.endswith((".docx", ".doc")):
                word_n += 1
                files.append({"name": "Tải Word" if word_n == 1 else f"Tải Word ({word_n})", "url": furl})
        if not files:
            return None

        # Extract document code from title, body, or PDF filename
        body_m = re.search(r'id="news-bodyhtml"[^>]*>(.*?)</div>\s*</div>', raw, re.S | re.I)
        body_txt = clean(body_m.group(1)) if body_m else clean(raw[:12000])
        code = ""
        for pat in (
            r"\b(\d+(?:\.\d+)?/202\d/(?:QĐ-UBND|NQ-HĐND|VBHN-[A-ZĐ-]+))\b",
            r"(?<!/)\b(\d{1,4}/(?:QĐ-UBND|NQ-HĐND))\b",
        ):
            mc = re.search(pat, title + " " + body_txt[:1500], re.I)
            if mc:
                code = mc.group(1).upper()
                break
        if not code:
            # Try inferring from PDF filename e.g. 136_qdqppl_qppl_2026.pdf -> 136/2026/QĐ-UBND
            fn = os.path.basename(files[0]["url"]).lower()
            mf = re.search(r"(\d+)[_-](?:202\d)[_-](qd|nq)", fn) or re.search(r"(\d+)[_-](qd|nq)", fn)
            yr = date_str[-4:] if date_str else "2026"
            if mf:
                num, kind = mf.group(1), mf.group(2)
                code = f"{num}/{yr}/{'NQ-HĐND' if kind == 'nq' else 'QĐ-UBND'}"
            else:
                code = "QĐ-UBND" if "quyết định" in title.lower() else "NQ-HĐND"

        ltype, ltype_raw = classify_local_type(code, title)
        is_city = ts >= int(datetime(2026, 4, 30, tzinfo=timezone(timedelta(hours=7))).timestamp()) or "thành phố đồng nai" in title.lower()
        if ltype == "nq-hdnd":
            agency = "HĐND Thành phố Đồng Nai" if is_city else "HĐND tỉnh Đồng Nai"
        else:
            agency = "UBND Thành phố Đồng Nai" if is_city else "UBND tỉnh Đồng Nai"

        m_id = re.search(r"-(\d+)\.html$", url)
        doc_id = f"dnp-{m_id.group(1)}" if m_id else f"dnp-{abs(hash(url)) % 10**9}"

        return {
            "id": doc_id,
            "province": "dong-nai",
            "code": code,
            "type": ltype,
            "typeRaw": ltype_raw,
            "title": title,
            "agency": agency,
            "date": date_str,
            "ts": ts,
            "url": url,
            "source": "dongnai-portal",
            "files": files[:3],
        }

    docs = []
    with ThreadPoolExecutor(max_workers=8) as ex:
        for res in ex.map(fetch_article, candidates):
            if res:
                docs.append(res)
    print(f"[ĐN Portal PDF] Collected {len(docs)} Đồng Nai docs with direct PDFs")
    return docs


def _file_kind(f):
    u = (f.get("url") or "").lower()
    n = (f.get("name") or "").lower()
    if ".docx" in u or ".doc" in u or "word" in n:
        return "word"
    if ".pdf" in u or "pdf" in n:
        return "pdf"
    return "other"


def _organize_local_files(files):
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


def main():
    all_raw = []

    # 1. Fetch fresh Đồng Nai docs from BOTH Công báo TP. Đồng Nai (Word) & dongnai.gov.vn (signed PDFs up to Dec 2026)
    all_raw.extend(fetch_dongnai_congbao())
    all_raw.extend(fetch_dongnai_portal_pdfs())

    # 2. Fetch all 34 provinces from vanban.chinhphu.vn + 2024-2026 global sweep in parallel
    print(f"[CP-Local] Fetching all {len(PROVINCES)} provinces/cities from vanban.chinhphu.vn...")
    with ThreadPoolExecutor(max_workers=8) as ex:
        futs = {ex.submit(fetch_cp_province, p): p["id"] for p in PROVINCES}
        fut_global = ex.submit(fetch_cp_recent_global)
        for fut in as_completed(futs):
            pid = futs[fut]
            try:
                _, pdocs = fut.result()
                all_raw.extend(pdocs)
            except Exception as e:
                print(f"  [CP-Local] {pid} failed: {e}", file=sys.stderr)
        try:
            all_raw.extend(fut_global.result())
        except Exception as e:
            print(f"  [CP-Global] failed: {e}", file=sys.stderr)

    # Deduplicate per province by (province, code_key, year) & merge PDF + Word files
    dedup = {}
    src_rank = {"dongnai-portal": 3, "congbao-dn": 2, "chinhphu": 1}
    for d in all_raw:
        pid = d.get("province")
        if not pid:
            continue
        ck = code_key(d.get("code"))
        yr = (d.get("date") or "")[-4:]
        # Avoid collapsing generic fallback codes without numbers
        has_num = bool(re.search(r"\d", ck))
        key = (pid, ck, yr) if (ck and has_num) else (pid, "url:" + d["url"], "")
        if key not in dedup:
            d = dict(d)
            d["files"] = _organize_local_files(d.get("files") or [])
            dedup[key] = d
        else:
            prev = dedup[key]
            prefer_new = (
                src_rank.get(d.get("source"), 0) > src_rank.get(prev.get("source"), 0)
                or (len(d.get("title") or "") > len(prev.get("title") or "") + 15)
            )
            base, other = (dict(d), prev) if prefer_new else (dict(prev), d)
            if (not base.get("ts") or other.get("ts", 0) > base.get("ts", 0)) and other.get("ts"):
                # Keep more accurate date if base lacked one
                if not base.get("ts"):
                    base["ts"] = other["ts"]
                    base["date"] = other["date"]
            base["files"] = _organize_local_files(list(base.get("files") or []) + list(other.get("files") or []))
            if other.get("url") and other["url"] != base.get("url") and not base.get("altUrl"):
                base["altUrl"] = other["url"]
            dedup[key] = base

    # Group per province, sort newest-first, apply clean per-province cap so file stays nimble offline
    by_prov = {p["id"]: [] for p in PROVINCES}
    for d in dedup.values():
        if d["province"] in by_prov:
            by_prov[d["province"]].append(d)

    final_items = []
    prov_meta = []
    for p in PROVINCES:
        pid = p["id"]
        arr = sorted(by_prov[pid], key=lambda x: (x.get("ts", 0), x.get("code", "")), reverse=True)
        cap = 260 if pid == "dong-nai" else 70
        arr = arr[:cap]
        final_items.extend(arr)
        prov_meta.append({
            "id": pid,
            "name": p["name"],
            "isCity": p["isCity"],
            "mergedFrom": p["mergedFrom"],
            "note": p["note"],
            "portalUrl": p["portalUrl"],
            "count": len(arr),
        })

    final_items.sort(key=lambda x: (x.get("ts", 0), x.get("province", "")), reverse=True)

    vn_tz = timezone(timedelta(hours=7))
    payload = {
        "updatedAt": datetime.now(vn_tz).strftime("%Y-%m-%d %H:%M"),
        "source": "Cổng TTĐT & Công báo TP. Đồng Nai, Cổng TTĐT Chính phủ (34 tỉnh/TP)",
        "defaultProvince": "dong-nai",
        "total": len(final_items),
        "provinces": prov_meta,
        "items": final_items,
    }

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, separators=(",", ":"))

    size_kb = os.path.getsize(OUT_PATH) / 1024
    pdf_c = sum(1 for it in final_items if any(_file_kind(f) == "pdf" for f in it.get("files", [])))
    word_c = sum(1 for it in final_items if any(_file_kind(f) == "word" for f in it.get("files", [])))
    both_c = sum(1 for it in final_items if any(_file_kind(f) == "pdf" for f in it.get("files", [])) and any(_file_kind(f) == "word" for f in it.get("files", [])))
    print(f"\nSaved {len(final_items)} provincial land docs across 34 provinces ({size_kb:.1f} KB) to {OUT_PATH}")
    print(f"  Formats: PDF={pdf_c} | Word={word_c} | Both PDF+Word={both_c}")
    for pm in prov_meta[:10]:
        tag = "TP" if pm["isCity"] else "Tỉnh"
        print(f"  [{tag:4s}] {pm['name']:24s}: {pm['count']:3d} docs")


if __name__ == "__main__":
    main()
