/*
 * Tung_LandTech – Hỏi đáp & Văn bản Pháp luật Đất đai (Bộ Nông nghiệp và Môi trường)
 * Nguồn Hỏi đáp: Cổng TTĐT Chính phủ (chinhsachonline.chinhphu.vn)
 * Nguồn Văn bản: Cục Quản lý đất đai – Bộ NN&MT (qldd.mae.gov.vn) & Cổng TTĐT Chính phủ (vanban.chinhphu.vn)
 */
(function () {
  'use strict';

  const CACHE_KEY = 'landqa_cache_v1';
  const DOCS_CACHE_KEY = 'landdocs_cache_v3';
  const LOCAL_CACHE_KEY = 'landlocal_cache_v2';
  const DEFAULT_PROVINCE = 'dong-nai';
  const SOURCE_URL = 'https://chinhsachonline.chinhphu.vn/hoi-dap-ve-quyen-su-dung-dat/t3/12.htm';
  const BASE_URL = 'https://chinhsachonline.chinhphu.vn';
  const DOCS_BASE_URL = 'https://qldd.mae.gov.vn';

  const CATS = [
    { id: 'all', name: 'Tất cả', icon: '📚' },
    { id: 'cap-gcn', name: 'Cấp Sổ đỏ', icon: '📜' },
    { id: 'tach-hop', name: 'Tách/Hợp thửa & Biến động', icon: '✂️' },
    { id: 'boi-thuong', name: 'Thu hồi & Bồi thường', icon: '🏗️' },
    { id: 'chuyen-muc-dich', name: 'Chuyển mục đích & Loại đất', icon: '🌾' },
    { id: 'tai-chinh', name: 'Giá đất & Tài chính', icon: '💰' },
    { id: 'quy-hoach', name: 'Quy hoạch, Đo đạc & Khác', icon: '📐' }
  ];

  const DOC_TYPES = [
    { id: 'all', name: 'Tất cả văn bản', icon: '📚' },
    { id: 'luat', name: 'Luật & Nghị quyết', icon: '⚖️' },
    { id: 'nghi-dinh', name: 'Nghị định', icon: '📜' },
    { id: 'thong-tu', name: 'Thông tư', icon: '📋' },
    { id: 'vbhn', name: 'Văn bản hợp nhất', icon: '📑' },
    { id: 'khac', name: 'Quyết định & Khác', icon: '📌' }
  ];

  const LOCAL_TYPES = {
    'qd-ubnd': { name: 'Quyết định UBND', icon: '📜' },
    'nq-hdnd': { name: 'Nghị quyết HĐND', icon: '⚖️' },
    'vbhn': { name: 'Văn bản hợp nhất', icon: '📑' },
    'khac': { name: 'Văn bản địa phương', icon: '📌' }
  };

  const CAT_RULES = [
    ['boi-thuong', ['thu hồi', 'bồi thường', 'tái định cư', 'hỗ trợ chuyển đổi nghề', 'ổn định đời sống', 'hành lang bảo vệ', 'giải phóng mặt bằng', 'gpmb', 'cưỡng chế', 'kiểm đếm', 'phương án bồi thường', 'suất tái định cư']],
    ['tach-hop', ['tách thửa', 'hợp thửa', 'chuyển nhượng', 'sang tên', 'tặng cho', 'thừa kế', 'biến động', 'lối đi', 'góp vốn', 'thế chấp', 'chỉnh lý']],
    ['chuyen-muc-dich', ['chuyển mục đích', 'đất trồng lúa', 'tầng đất mặt', 'đất vườn', 'đất ao', 'loại đất', 'phân loại đất', 'thời hạn sử dụng đất', 'gia hạn sử dụng đất', 'đất nông nghiệp', 'đất rừng', 'đất phi nông nghiệp']],
    ['tai-chinh', ['tiền sử dụng đất', 'tiền thuê đất', 'giá đất', 'bảng giá đất', 'nghĩa vụ tài chính', 'miễn tiền', 'giảm tiền', 'thuế sử dụng đất', 'lệ phí trước bạ', 'đơn giá thuê', 'định giá đất']],
    ['quy-hoach', ['quy hoạch', 'kế hoạch sử dụng đất', 'đo đạc', 'bản đồ địa chính', 'liền kề', 'ranh giới', 'mốc giới', 'tranh chấp', 'xử phạt', 'vi phạm hành chính', 'thẩm quyền', 'cơ sở dữ liệu', 'đấu giá', 'giao đất', 'cho thuê đất']],
    ['cap-gcn', ['giấy chứng nhận', 'sổ đỏ', 'sổ hồng', 'cấp gcn', 'cấp đổi', 'cấp lại', 'đính chính', 'căn cước', 'nguồn gốc đất', 'thời điểm sử dụng đất', 'hạn mức đất ở', 'công nhận quyền', 'đăng ký đất đai', 'lần đầu', 'sai sót', 'khai hoang', 'lấn, chiếm', 'lấn chiếm']]
  ];

  const PROXIES = [
    (u) => 'https://api.allorigins.win/raw?url=' + encodeURIComponent(u),
    (u) => 'https://corsproxy.io/?url=' + encodeURIComponent(u),
    (u) => 'https://api.codetabs.com/v1/proxy?quest=' + encodeURIComponent(u)
  ];

  const CYR_MAP = { 'А': 'A', 'а': 'a', 'В': 'B', 'Е': 'E', 'е': 'e', 'К': 'K', 'к': 'k', 'М': 'M', 'Н': 'H', 'О': 'O', 'о': 'o', 'Р': 'P', 'р': 'p', 'С': 'C', 'с': 'c', 'Т': 'T', 'Х': 'X', 'х': 'x', 'І': 'I', 'і': 'i' };

  function normHomoglyphs(s) {
    return (s || '').replace(/[АаВЕеКкМНОоРрСсТХхІі]/g, ch => CYR_MAP[ch] || ch);
  }

  function stripAccents(s) {
    return normHomoglyphs(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase();
  }

  function codeKey(code) {
    return normHomoglyphs(code || '')
      .trim()
      .toUpperCase()
      .replace(/^SỐ\s+/, '')
      .replace(/\s+/g, '')
      .replace(/^0+(\d)/, '$1');
  }

  function docYearOf(it) {
    if (it._year !== undefined) return it._year;
    let m = (it.date || '').match(/(\d{4})\s*$/);
    if (!m) m = (it.code || '').match(/\/(\d{4})\//);
    it._year = m ? m[1] : '';
    return it._year;
  }

  function ensureDocSearch(it) {
    if (it._search !== undefined) return it._search;
    const aliases = it.type === 'nghi-dinh' ? ' nd nghi dinh nd-cp'
      : it.type === 'thong-tu' ? ' tt thong tu'
      : it.type === 'vbhn' ? ' vbhn hop nhat'
      : it.type === 'luat' ? ' luat nq nghi quyet'
      : it.type === 'qd-ubnd' ? ' qd quyet dinh ubnd'
      : it.type === 'nq-hdnd' ? ' nq nghi quyet hdnd' : '';
    it._search = stripAccents(
      (it.code || '') + ' ' + (it.title || '') + ' ' + (it.typeRaw || '') + ' ' +
      (it.field || '') + ' ' + (it.agency || '') + ' ' + (it.signer || '') + ' ' + (it.date || '')
    ) + aliases;
    return it._search;
  }

  let ctx = {};
  let data = { updatedAt: '', items: [] };
  let docsData = { updatedAt: '', maxId: 257, items: [] };
  let localData = { updatedAt: '', defaultProvince: DEFAULT_PROVINCE, provinces: [], items: [] };
  let state = {
    tab: 'qa',
    cat: 'all',
    docType: 'all',
    docYear: 'all',
    docLimit: 60,
    localProv: DEFAULT_PROVINCE,
    localYear: 'all',
    localQ: '',
    localLimit: 60,
    q: '',
    docQ: '',
    selectedId: null,
    loading: false,
    syncing: false
  };

  const catInfo = (id) => CATS.find(c => c.id === id) || CATS[0];
  const docTypeInfo = (id) => DOC_TYPES.find(c => c.id === id) || DOC_TYPES[0];
  const localTypeInfo = (id) => LOCAL_TYPES[id] || LOCAL_TYPES.khac;
  const provInfo = (id) => localData.provinces.find(p => p.id === id) || null;

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) data = parsed;
      }
    } catch (e) { }
    try {
      localStorage.removeItem('landdocs_cache_v1');
      localStorage.removeItem('landdocs_cache_v2');
      const rawD = localStorage.getItem(DOCS_CACHE_KEY);
      if (rawD) {
        const parsedD = JSON.parse(rawD);
        if (parsedD && Array.isArray(parsedD.items)) docsData = parsedD;
      }
    } catch (e) { }
    try {
      localStorage.removeItem('landlocal_cache_v1');
      const rawL = localStorage.getItem(LOCAL_CACHE_KEY);
      if (rawL) {
        const parsedL = JSON.parse(rawL);
        if (parsedL && Array.isArray(parsedL.items)) localData = parsedL;
      }
    } catch (e) { }
  }

  function saveCache() {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(data)); } catch (e) { }
  }
  function saveDocsCache() {
    try {
      const cleanItems = docsData.items.map(it => {
        const cp = Object.assign({}, it);
        delete cp._search;
        delete cp._year;
        return cp;
      });
      localStorage.setItem(DOCS_CACHE_KEY, JSON.stringify({
        updatedAt: docsData.updatedAt,
        maxId: docsData.maxId,
        items: cleanItems
      }));
    } catch (e) { }
  }
  function saveLocalCache() {
    try {
      const cleanItems = localData.items.map(it => {
        const cp = Object.assign({}, it);
        delete cp._search;
        delete cp._year;
        return cp;
      });
      localStorage.setItem(LOCAL_CACHE_KEY, JSON.stringify({
        updatedAt: localData.updatedAt,
        defaultProvince: localData.defaultProvince || DEFAULT_PROVINCE,
        provinces: localData.provinces || [],
        items: cleanItems
      }));
    } catch (e) { }
  }

  function mergeItems(newItems, updatedAt) {
    const map = new Map();
    for (const it of data.items) map.set(String(it.id), it);
    let added = 0;
    for (const it of newItems) {
      const id = String(it.id);
      if (!map.has(id)) added++;
      map.set(id, it);
    }
    data.items = Array.from(map.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0) || (Number(b.id) || 0) - (Number(a.id) || 0));
    if (data.items.length > 250) data.items.length = 250;
    if (updatedAt) data.updatedAt = updatedAt;
    saveCache();
    return added;
  }

  function mergeDocs(newItems, updatedAt, maxId) {
    const map = new Map();
    const keyOf = (it) => codeKey(it.code) || ('id:' + String(it.id));
    for (const it of docsData.items) map.set(keyOf(it), it);
    let added = 0;
    for (const rawIt of newItems) {
      const it = Object.assign({}, rawIt);
      it.type = normalizeDocType(it.typeRaw || '', it.code || '');
      const k = keyOf(it);
      if (!map.has(k)) {
        added++;
        map.set(k, it);
      } else {
        const prev = map.get(k);
        // Merge files & richer metadata when updating an existing doc
        const files = (it.files && it.files.length) ? it.files.slice() : (prev.files || []).slice();
        const seen = new Set(files.map(f => f.url));
        for (const f of (prev.files || [])) {
          if (!seen.has(f.url)) { seen.add(f.url); files.push(f); }
        }
        map.set(k, Object.assign({}, prev, it, {
          signer: it.signer || prev.signer || '',
          agency: it.agency || prev.agency || '',
          altUrl: it.altUrl || prev.altUrl || '',
          files
        }));
      }
      const qid = Number(it.qlddId || (/^\d+$/.test(String(it.id)) ? it.id : 0));
      if (qid > (docsData.maxId || 0)) docsData.maxId = qid;
    }
    docsData.items = Array.from(map.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0) || (Number(b.qlddId || b.cpId || 0) - Number(a.qlddId || a.cpId || 0)));
    if (docsData.items.length > 3000) docsData.items.length = 3000;
    if (updatedAt) docsData.updatedAt = updatedAt;
    if (maxId && maxId > (docsData.maxId || 0)) docsData.maxId = maxId;
    saveDocsCache();
    return added;
  }

  function mergeLocalDocs(payload) {
    if (!payload || !Array.isArray(payload.items)) return 0;
    const prevCount = localData.items.length;
    const map = new Map();
    const keyOf = (it) => (it.province || '') + '|' + (codeKey(it.code) || ('id:' + String(it.id))) + '|' + docYearOf(it);
    for (const it of localData.items) map.set(keyOf(it), it);
    let added = 0;
    for (const it of payload.items) {
      const k = keyOf(it);
      if (!map.has(k)) added++;
      map.set(k, Object.assign({}, it));
    }
    localData.items = Array.from(map.values()).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    if (Array.isArray(payload.provinces) && payload.provinces.length) {
      const counts = {};
      for (const it of localData.items) counts[it.province] = (counts[it.province] || 0) + 1;
      localData.provinces = payload.provinces.map(p => Object.assign({}, p, { count: counts[p.id] || 0 }));
    }
    if (payload.updatedAt) localData.updatedAt = payload.updatedAt;
    if (payload.defaultProvince) localData.defaultProvince = payload.defaultProvince;
    saveLocalCache();
    return prevCount === 0 ? localData.items.length : added;
  }

  const REMOTE_DATA_BASE = 'https://thanhtungces.github.io/Landtech/data/';

  async function fetchJsonSafe(url, bust) {
    const res = await fetch(url + (bust ? ('?t=' + Date.now()) : ''), bust ? { cache: 'no-cache' } : undefined);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return res.json();
  }

  async function loadBundledJson(bust) {
    let added = 0, total = 0;
    try {
      const json = await fetchJsonSafe('data/land_qa.json', bust);
      if (json && Array.isArray(json.items)) {
        added += mergeItems(json.items, json.updatedAt);
        total = json.items.length;
      }
    } catch (e) { }
    if (bust && (window.AndroidBridge || location.hostname === 'appassets.androidplatform.net')) {
      try {
        const rjson = await fetchJsonSafe(REMOTE_DATA_BASE + 'land_qa.json', true);
        if (rjson && Array.isArray(rjson.items)) {
          added += mergeItems(rjson.items, rjson.updatedAt);
          total = Math.max(total, rjson.items.length);
        }
      } catch (e) { }
    }
    return { added, total };
  }

  async function loadBundledDocsJson(bust) {
    let added = 0, total = 0;
    try {
      const json = await fetchJsonSafe('data/land_docs.json', bust);
      if (json && Array.isArray(json.items)) {
        added += mergeDocs(json.items, json.updatedAt, json.maxId);
        total = json.items.length;
      }
    } catch (e) { }
    if (bust && (window.AndroidBridge || location.hostname === 'appassets.androidplatform.net')) {
      try {
        const rjson = await fetchJsonSafe(REMOTE_DATA_BASE + 'land_docs.json', true);
        if (rjson && Array.isArray(rjson.items)) {
          added += mergeDocs(rjson.items, rjson.updatedAt, rjson.maxId);
          total = Math.max(total, rjson.items.length);
        }
      } catch (e) { }
    }
    return { added, total };
  }

  async function loadBundledLocalJson(bust) {
    let added = 0, total = 0;
    try {
      const json = await fetchJsonSafe('data/land_local_docs.json', bust);
      if (json && Array.isArray(json.items)) {
        added += mergeLocalDocs(json);
        total = json.items.length;
      }
    } catch (e) { }
    if (bust && (window.AndroidBridge || location.hostname === 'appassets.androidplatform.net')) {
      try {
        const rjson = await fetchJsonSafe(REMOTE_DATA_BASE + 'land_local_docs.json', true);
        if (rjson && Array.isArray(rjson.items)) {
          added += mergeLocalDocs(rjson);
          total = Math.max(total, rjson.items.length);
        }
      } catch (e) { }
    }
    return { added, total };
  }

  async function fetchViaProxy(url) {
    let lastErr = null;
    for (const mk of PROXIES) {
      try {
        const ac = new AbortController();
        const tm = setTimeout(() => ac.abort(), 12000);
        const r = await fetch(mk(url), { signal: ac.signal });
        clearTimeout(tm);
        if (r.ok) {
          const txt = await r.text();
          if (txt && txt.length > 200) return txt;
        }
      } catch (e) { lastErr = e; }
    }
    throw lastErr || new Error('Không kết nối được máy chủ');
  }

  function cleanText(htmlStr) {
    if (!htmlStr) return '';
    const d = document.createElement('div');
    d.innerHTML = htmlStr
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n\n')
      .replace(/<\/div>/gi, '\n')
      .replace(/<li[^>]*>/gi, '\n• ');
    return (d.textContent || d.innerText || '')
      .replace(/[ \t\r]+/g, ' ')
      .replace(/ *\n */g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  function categorize(title, question, answer) {
    const tLow = title.toLowerCase();
    const full = (tLow + ' ' + question + ' ' + answer.slice(0, 400)).toLowerCase();
    let bestId = 'cap-gcn';
    let bestScore = 0;
    for (const [cid, kws] of CAT_RULES) {
      let sc = 0;
      for (const kw of kws) {
        if (tLow.includes(kw)) sc += 4;
        else if (full.includes(kw)) sc += 1;
      }
      if (sc > bestScore) { bestScore = sc; bestId = cid; }
    }
    return bestId;
  }

  function extractLaws(text) {
    const pats = [
      /Luật Đất đai(?:\s+năm)?\s+\d{4}/g,
      /Luật Đất đai(?:\s+số)?\s+\d+\/\d{4}\/QH\d+/g,
      /Nghị quyết(?:\s+số)?\s+\d+\/\d{4}\/QH\d+/g,
      /Nghị định(?:\s+số)?\s+\d+\/\d{4}\/NĐ-CP/g,
      /Thông tư(?:\s+số)?\s+\d+\/\d{4}\/TT-[A-ZĐ]+/g
    ];
    const out = [], seen = new Set();
    for (const p of pats) {
      const ms = text.match(p) || [];
      for (const m of ms) {
        const norm = m.replace(/\s+/g, ' ').replace(/\s+số\s+/, ' ').trim();
        if (!seen.has(norm)) { seen.add(norm); out.push(norm); }
        if (out.length >= 5) return out;
      }
    }
    return out;
  }

  function parseDateTs(timeStr) {
    const m = timeStr.match(/(\d{2}):(\d{2})\s+(\d{2})\/(\d{2})\/(\d{4})/);
    if (m) {
      const dt = new Date(Number(m[5]), Number(m[4]) - 1, Number(m[3]), Number(m[1]), Number(m[2]));
      return { date: m[3] + '/' + m[4] + '/' + m[5], ts: Math.floor(dt.getTime() / 1000) };
    }
    const m2 = timeStr.match(/(\d{2})\/(\d{2})\/(\d{4})/);
    if (m2) {
      const dt = new Date(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1]));
      return { date: m2[0], ts: Math.floor(dt.getTime() / 1000) };
    }
    return { date: '', ts: 0 };
  }

  function parseDetailHtml(raw, url) {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    const titleEl = doc.querySelector('.detail__title');
    if (!titleEl) return null;
    const title = titleEl.textContent.replace(/^Hỏi:\s*/i, '').trim();
    const author = (doc.querySelector('.detail__info .user')?.textContent || '').trim();
    const timeStr = (doc.querySelector('.detail__info .time')?.textContent || '').trim();
    const { date, ts } = parseDateTs(timeStr);
    const qEl = doc.querySelector('.detail__cquestion');
    const aEl = doc.querySelector('.detail__rcontent');
    const question = cleanText(qEl ? qEl.innerHTML : '');
    const answer = cleanText(aEl ? aEl.innerHTML : '');
    if (!title || !answer) return null;

    const head = answer.slice(0, 350);
    const isMae = head.includes('Bộ Nông nghiệp và Môi trường') ||
      head.includes('Cục Quản lý đất đai') ||
      head.includes('Cục Đo đạc') ||
      head.includes('Cục Quy hoạch') ||
      answer.includes('Bộ Nông nghiệp và Môi trường');
    if (!isMae) return null;

    let agency = 'Bộ Nông nghiệp và Môi trường';
    const mag = answer.match(/^([^\n:]{5,120}?)\s+trả lời(?:\s+vấn đề này)?(?:\s+như sau)?:/);
    if (mag) agency = mag[1].trim();

    const mid = url.match(/-(\d+)\.htm$/);
    return {
      id: mid ? mid[1] : url,
      title,
      author,
      date,
      time: timeStr,
      ts,
      url,
      agency,
      cat: categorize(title, question, answer),
      laws: extractLaws(question + ' ' + answer),
      question,
      answer
    };
  }

  function normalizeDocType(typeRaw, code) {
    const c = normHomoglyphs(code || '').toLowerCase();
    const t = normHomoglyphs(typeRaw || '').toLowerCase();
    if (c.includes('vbhn') || t.includes('hợp nhất')) return 'vbhn';
    if (c.includes('nđ-cp') || c.includes('nd-cp') || c.includes('/nđ-')) return 'nghi-dinh';
    if (c.includes('/tt-') || c.includes('/ttlt-') || c.includes('tt-b')) return 'thong-tu';
    if (c.includes('/qh') || c.includes('/nq-cp') || c.includes('/nq-ubtvqh') || c.includes('-nq/tw') || c.includes('/ubtvqh')) return 'luat';
    if (c.includes('/qđ-') || c.includes('/qd-')) return 'khac';
    if (t.includes('nghị định')) return 'nghi-dinh';
    if (t.includes('thông tư')) return 'thong-tu';
    if (t.includes('luật') || t.includes('nghị quyết') || t.includes('pháp lệnh')) return 'luat';
    return 'khac';
  }

  function parseDocHtml(raw, docId, url) {
    const doc = new DOMParser().parseFromString(raw, 'text/html');
    const tbl = doc.querySelector('.contentvbdh');
    if (!tbl) return null;
    const tds = Array.from(tbl.querySelectorAll('td'));
    const getVal = (label) => {
      for (let i = 0; i < tds.length - 1; i++) {
        if (tds[i].textContent.trim().toLowerCase() === label.toLowerCase()) {
          return tds[i + 1];
        }
      }
      return null;
    };
    const code = normHomoglyphs((getVal('Số ký hiệu')?.textContent || '').trim());
    const typeRaw = normHomoglyphs((getVal('Loại văn bản')?.textContent || '').trim());
    const title = normHomoglyphs((getVal('Trích yếu')?.textContent || '').trim());
    if (!code && !title) return null;

    const field = (getVal('Lĩnh vực')?.textContent || '').trim() || 'Đất đai';
    const signer = (getVal('Người ký')?.textContent || '').trim();
    const agency = (getVal('Cơ quan ban hành')?.textContent || '').trim();
    const dateStr = (getVal('Ngày ban hành')?.textContent || '').trim();
    const { ts } = parseDateTs(dateStr);

    const files = [];
    const attTd = getVal('File đính kèm');
    if (attTd) {
      const seen = new Set();
      attTd.querySelectorAll('a[href]').forEach(a => {
        let href = a.getAttribute('href') || '';
        const name = a.textContent.trim();
        if (!href) return;
        if (!href.startsWith('http')) href = DOCS_BASE_URL + (href.startsWith('/') ? '' : '/') + href;
        if (name && !seen.has(href)) {
          seen.add(href);
          files.push({ name, url: href });
        }
      });
    }

    const docType = normalizeDocType(typeRaw, code);
    return {
      id: String(docId),
      qlddId: docId,
      code,
      type: docType,
      typeRaw: (docType === 'nghi-dinh' && !typeRaw.toLowerCase().includes('nghị định')) ? 'Nghị định' : (typeRaw || 'Văn bản'),
      title: title || code,
      field,
      signer,
      agency: agency || (docType === 'nghi-dinh' ? 'Chính phủ' : ''),
      date: dateStr,
      ts,
      url,
      source: 'qldd',
      files
    };
  }

  function nowStamp() {
    const now = new Date();
    return now.getFullYear() + '-' +
      String(now.getMonth() + 1).padStart(2, '0') + '-' +
      String(now.getDate()).padStart(2, '0') + ' ' +
      String(now.getHours()).padStart(2, '0') + ':' +
      String(now.getMinutes()).padStart(2, '0');
  }

  async function syncDocsUpdates(opts) {
    const silent = !!(opts && opts.silent);
    if (state.syncing) return;
    state.syncing = true;
    updateSyncBar();
    let totalAdded = 0;

    try {
      const bRes = await loadBundledDocsJson(true);
      totalAdded += bRes.added;
    } catch (e) { }

    try {
      const startId = (docsData.maxId || 257) + 1;
      const fetched = [];
      let maxFound = docsData.maxId || 257;
      for (let id = startId; id < startId + 8; id++) {
        const u = DOCS_BASE_URL + '/van-ban-' + id + '.htm';
        try {
          const raw = await fetchViaProxy(u);
          const doc = parseDocHtml(raw, id, u);
          if (doc) {
            fetched.push(doc);
            if (id > maxFound) maxFound = id;
          } else {
            break;
          }
        } catch (e) { break; }
      }

      const stamp = nowStamp();
      if (fetched.length) {
        totalAdded += mergeDocs(fetched, stamp, maxFound);
      } else {
        docsData.updatedAt = stamp;
        saveDocsCache();
      }
      if (totalAdded > 0) {
        ctx.toast('Đã cập nhật thêm ' + totalAdded + ' văn bản pháp luật mới!');
      } else if (!silent) {
        ctx.toast('Văn bản đã mới nhất (' + docsData.items.length + ' văn bản).');
      }
    } catch (e) {
      if (totalAdded > 0) ctx.toast('Đã cập nhật ' + totalAdded + ' văn bản mới.');
      else if (!silent) ctx.toast('Không tải được cập nhật trực tuyến. Đang dùng dữ liệu đã lưu.', true);
    } finally {
      state.syncing = false;
      if (totalAdded > 0 && state.tab === 'docs') {
        updateDocTypeCounts();
        renderDocsListOnly();
      }
      updateSyncBar();
    }
  }

  async function syncLocalUpdates(opts) {
    const silent = !!(opts && opts.silent);
    if (state.syncing) return;
    state.syncing = true;
    updateSyncBar();
    let totalAdded = 0;
    try {
      const bRes = await loadBundledLocalJson(true);
      totalAdded += bRes.added;
      if (totalAdded > 0) {
        ctx.toast('Đã cập nhật thêm ' + totalAdded + ' văn bản địa phương mới!');
      } else if (!silent) {
        ctx.toast('Văn bản 34 tỉnh/TP đã mới nhất (' + localData.items.length + ' văn bản).');
      }
    } catch (e) {
      if (!silent) ctx.toast('Không tải được cập nhật trực tuyến. Đang dùng dữ liệu đã lưu.', true);
    } finally {
      state.syncing = false;
      if (state.tab === 'local') {
        if (totalAdded > 0) render();
        else updateSyncBar();
      } else {
        updateSyncBar();
      }
    }
  }

  async function syncUpdates(opts) {
    if (state.tab === 'docs') return syncDocsUpdates(opts);
    if (state.tab === 'local') return syncLocalUpdates(opts);
    const silent = !!(opts && opts.silent);
    if (state.syncing) return;
    state.syncing = true;
    updateSyncBar();
    let totalAdded = 0;

    try {
      const bRes = await loadBundledJson(true);
      totalAdded += bRes.added;
    } catch (e) { }

    try {
      const html = await fetchViaProxy(SOURCE_URL);
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const links = Array.from(doc.querySelectorAll('a.question-title'))
        .map(a => a.getAttribute('href'))
        .filter(h => h && /-\d+\.htm$/.test(h));

      const existingIds = new Set(data.items.map(x => String(x.id)));
      const newLinks = [];
      for (const href of links) {
        const m = href.match(/-(\d+)\.htm$/);
        if (m && !existingIds.has(m[1])) {
          newLinks.push(href.startsWith('http') ? href : BASE_URL + href);
        }
      }

      const toFetch = newLinks.slice(0, 15);
      const fetched = [];
      for (let i = 0; i < toFetch.length; i += 3) {
        const batch = toFetch.slice(i, i + 3);
        const res = await Promise.all(batch.map(async (u) => {
          try {
            const detailRaw = await fetchViaProxy(u);
            return parseDetailHtml(detailRaw, u);
          } catch (e) { return null; }
        }));
        for (const it of res) if (it) fetched.push(it);
      }

      const stamp = nowStamp();
      if (fetched.length) {
        totalAdded += mergeItems(fetched, stamp);
      } else {
        data.updatedAt = stamp;
        saveCache();
      }
      if (totalAdded > 0) {
        ctx.toast('Đã cập nhật thêm ' + totalAdded + ' câu hỏi mới!');
      } else if (!silent) {
        ctx.toast('Dữ liệu đã mới nhất (' + data.items.length + ' câu).');
      }
    } catch (e) {
      if (totalAdded > 0) {
        ctx.toast('Đã cập nhật ' + totalAdded + ' câu mới.');
      } else if (!silent) {
        ctx.toast('Không tải được cập nhật trực tuyến. Đang dùng dữ liệu đã lưu.', true);
      }
    } finally {
      state.syncing = false;
      if (totalAdded > 0 && state.tab === 'qa' && !state.selectedId) {
        updateCatCounts();
        renderListOnly();
      }
      updateSyncBar();
    }
  }

  function docsStatusHtml(matchedCount) {
    const total = docsData.items.length;
    const isFiltered = state.docType !== 'all' || state.docYear !== 'all' || state.docQ.trim().length > 0;
    const countPart = (isFiltered && typeof matchedCount === 'number')
      ? ('Tìm thấy <b>' + matchedCount + '</b> / ' + total + ' văn bản')
      : ('<b>' + total + '</b> văn bản');
    return 'Nguồn: Cục QLĐĐ (Bộ NN&MT) & Cổng Chính phủ · ' + countPart +
      (state.syncing ? ' · <span class="qa-syncing">Đang kiểm tra văn bản mới…</span>' :
        (docsData.updatedAt ? (' · Cập nhật: ' + ctx.esc(docsData.updatedAt)) : ''));
  }

  function localStatusHtml(matchedCount) {
    const prov = provInfo(state.localProv);
    const scopeTotal = state.localProv === 'all'
      ? localData.items.length
      : localData.items.filter(x => x.province === state.localProv).length;
    const isFiltered = state.localYear !== 'all' || state.localQ.trim().length > 0;
    const countPart = (isFiltered && typeof matchedCount === 'number')
      ? ('Tìm thấy <b>' + matchedCount + '</b> / ' + scopeTotal + ' văn bản')
      : ('<b>' + scopeTotal + '</b> văn bản' + (prov ? (' · ' + ctx.esc(prov.name)) : ' (34 tỉnh/TP)'));
    return 'Nguồn: Công báo địa phương & Cổng Chính phủ · ' + countPart +
      (state.syncing ? ' · <span class="qa-syncing">Đang cập nhật…</span>' :
        (localData.updatedAt ? (' · Cập nhật: ' + ctx.esc(localData.updatedAt)) : ''));
  }

  function updateSyncBar(matchedCount) {
    const btn = document.getElementById('qaSync');
    if (btn) {
      btn.disabled = state.syncing;
      btn.textContent = state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật';
    }
    const st = document.querySelector('#qaPage .qa-status');
    if (!st) return;
    if (state.tab === 'docs') {
      st.innerHTML = docsStatusHtml(matchedCount);
    } else if (state.tab === 'local') {
      st.innerHTML = localStatusHtml(matchedCount);
    } else {
      st.innerHTML = 'Nguồn: Bộ Nông nghiệp & Môi trường · <b>' + data.items.length + '</b> câu' +
        (state.syncing ? ' · <span class="qa-syncing">Đang kiểm tra câu hỏi mới trực tuyến…</span>' :
          (data.updatedAt ? (' · Cập nhật: ' + ctx.esc(data.updatedAt)) : ''));
    }
  }

  function updateCatCounts() {
    const sel = document.getElementById('qaCat');
    if (!sel) return;
    const counts = { all: data.items.length };
    for (const it of data.items) counts[it.cat] = (counts[it.cat] || 0) + 1;
    Array.from(sel.options).forEach(opt => {
      const c = catInfo(opt.value);
      opt.textContent = c.icon + ' ' + c.name + ' (' + (counts[c.id] || 0) + ')';
    });
  }

  function updateDocTypeCounts() {
    const sel = document.getElementById('docType');
    if (!sel) return;
    const counts = { all: docsData.items.length };
    for (const it of docsData.items) counts[it.type] = (counts[it.type] || 0) + 1;
    Array.from(sel.options).forEach(opt => {
      const c = docTypeInfo(opt.value);
      opt.textContent = c.icon + ' ' + c.name + ' (' + (counts[c.id] || 0) + ')';
    });
  }

  function buildYearOptions(items) {
    const counts = {};
    let older = 0;
    for (const it of items) {
      const y = Number(docYearOf(it));
      if (!y) continue;
      if (y >= 2014) counts[y] = (counts[y] || 0) + 1;
      else older++;
    }
    const yrs = Object.keys(counts).map(Number).sort((a, b) => b - a);
    const out = [{ id: 'all', name: '📅 Tất cả năm (' + items.length + ')' }];
    for (const y of yrs) out.push({ id: String(y), name: 'Năm ' + y + ' (' + counts[y] + ')' });
    if (older > 0) out.push({ id: 'older', name: 'Trước 2014 (' + older + ')' });
    return out;
  }

  function getDocYearOptions() {
    return buildYearOptions(docsData.items);
  }

  function getLocalYearOptions() {
    const scoped = state.localProv === 'all'
      ? localData.items
      : localData.items.filter(x => x.province === state.localProv);
    return buildYearOptions(scoped);
  }

  function formatAnswerHtml(text) {
    const esc = ctx.esc;
    return text.split(/\n{2,}/).map(p => {
      let s = esc(p.trim());
      s = s.replace(/(Luật Đất đai(?:\s+năm)?\s+\d{4}|Luật Đất đai(?:\s+số)?\s+\d+\/\d{4}\/QH\d+|Nghị quyết(?:\s+số)?\s+\d+\/\d{4}\/QH\d+|Nghị định(?:\s+số)?\s+\d+\/\d{4}\/NĐ-CP|Thông tư(?:\s+số)?\s+\d+\/\d{4}\/TT-[A-ZĐ]+|Điều\s+\d+(?:\s+khoản\s+\d+)?)/g,
        '<span class="qa-law-hl">$1</span>');
      return '<p>' + s.replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function isRecent(ts, days) {
    if (!ts) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return (nowSec - ts) <= (days || 7) * 86400;
  }

  function filteredItems() {
    const qNorm = stripAccents(state.q.trim());
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];
    return data.items.filter(it => {
      if (state.cat !== 'all' && it.cat !== state.cat) return false;
      if (!tokens.length) return true;
      if (it._search === undefined) {
        it._search = stripAccents(it.title + ' ' + it.question + ' ' + it.answer + ' ' + (it.laws || []).join(' '));
      }
      for (const tk of tokens) {
        if (!it._search.includes(tk)) return false;
      }
      return true;
    });
  }

  function filteredDocs() {
    const qNorm = stripAccents(state.docQ.trim());
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];
    return docsData.items.filter(it => {
      if (state.docType !== 'all' && it.type !== state.docType) return false;
      if (state.docYear !== 'all') {
        const y = Number(docYearOf(it));
        if (state.docYear === 'older') {
          if (!y || y >= 2014) return false;
        } else if (String(y) !== state.docYear) {
          return false;
        }
      }
      if (!tokens.length) return true;
      const hay = ensureDocSearch(it);
      for (const tk of tokens) {
        if (!hay.includes(tk)) return false;
      }
      return true;
    });
  }

  function filteredLocalDocs() {
    const qNorm = stripAccents(state.localQ.trim());
    const tokens = qNorm ? qNorm.split(/\s+/).filter(Boolean) : [];
    return localData.items.filter(it => {
      if (state.localProv !== 'all' && it.province !== state.localProv) return false;
      if (state.localYear !== 'all') {
        const y = Number(docYearOf(it));
        if (state.localYear === 'older') {
          if (!y || y >= 2014) return false;
        } else if (String(y) !== state.localYear) {
          return false;
        }
      }
      if (!tokens.length) return true;
      const hay = ensureDocSearch(it);
      for (const tk of tokens) {
        if (!hay.includes(tk)) return false;
      }
      return true;
    });
  }

  function openDocSearch(lawLabel) {
    const m = lawLabel.match(/\d+(?:\.\d+)?\/\d{4}\/[A-ZĐ0-9-]+/i);
    let q = m ? m[0] : lawLabel;
    if (/Luật Đất đai(?:\s+năm)?\s+2024/i.test(lawLabel)) q = '31/2024/QH15';
    state.tab = 'docs';
    state.selectedId = null;
    state.docType = 'all';
    state.docYear = 'all';
    state.docLimit = 60;
    state.docQ = q;
    render();
  }

  function getPage() { return document.getElementById('qaPage'); }
  function closePage() {
    const p = getPage();
    if (p) p.classList.add('hidden');
  }

  function renderTabsHtml() {
    return '<div class="qap-tabs">' +
      '<button type="button" class="qap-tab' + (state.tab === 'qa' ? ' on' : '') + '" data-tab="qa">💬 Hỏi đáp (' + data.items.length + ')</button>' +
      '<button type="button" class="qap-tab' + (state.tab === 'docs' ? ' on' : '') + '" data-tab="docs">📚 Văn bản TW (' + docsData.items.length + ')</button>' +
      '<button type="button" class="qap-tab' + (state.tab === 'local' ? ' on' : '') + '" data-tab="local">🏛️ 34 Tỉnh/TP (' + localData.items.length + ')</button>' +
    '</div>';
  }

  function bindTabs(page) {
    page.querySelectorAll('.qap-tab').forEach(btn => {
      btn.onclick = () => {
        const t = btn.dataset.tab;
        if (t === state.tab) return;
        state.tab = t;
        state.selectedId = null;
        render();
        if (navigator.onLine !== false) syncUpdates({ silent: true });
      };
    });
  }

  function render() {
    const page = getPage();
    if (!page || page.classList.contains('hidden')) return;
    const esc = ctx.esc;

    if (state.tab === 'qa' && state.selectedId) {
      const it = data.items.find(x => String(x.id) === String(state.selectedId));
      if (!it) { state.selectedId = null; render(); return; }
      const c = catInfo(it.cat);
      page.innerHTML =
        '<header class="qap-head">' +
          '<button type="button" id="qaBack" class="qap-btn">← Danh sách</button>' +
          '<div class="qap-title">Chi tiết Hỏi đáp</div>' +
          '<button type="button" id="qaClose" class="qap-btn">✕ Đóng</button>' +
        '</header>' +
        '<div class="qap-scroll" id="qaScroll">' +
          '<div class="qap-inner qa-detail">' +
            '<div class="qa-dhead">' +
              '<span class="qa-cat-badge">' + c.icon + ' ' + esc(c.name) + '</span>' +
              (isRecent(it.ts, 7) ? '<span class="qa-new">MỚI</span>' : '') +
            '</div>' +
            '<h1 class="qa-dtitle">' + esc(it.title) + '</h1>' +
            '<div class="qa-dmeta">' +
              (it.author ? '<span>👤 ' + esc(it.author) + '</span>' : '') +
              (it.date ? '<span>📅 ' + esc(it.date) + '</span>' : '') +
              '<span>🏛️ ' + esc(it.agency || 'Bộ Nông nghiệp và Môi trường') + '</span>' +
            '</div>' +
            (it.laws && it.laws.length ? '<div class="qa-laws">' + it.laws.map(l => '<button type="button" class="qa-law qa-law-btn" data-law="' + esc(l) + '" title="Tra văn bản này">🔎 ' + esc(l) + '</button>').join('') + '</div>' : '') +
            '<div class="qa-box qa-qbox"><div class="qa-blab">❓ Chi tiết câu hỏi</div><div class="qa-btxt">' + esc(it.question).replace(/\n/g, '<br>') + '</div></div>' +
            '<div class="qa-box qa-abox"><div class="qa-blab">⚖️ Trả lời chính thức</div><div class="qa-btxt">' + formatAnswerHtml(it.answer) + '</div></div>' +
            '<div class="btnrow">' +
              '<button type="button" id="qaCopy" class="qap-btn">📋 Sao chép nội dung</button>' +
              '<a class="qa-ext" href="' + esc(it.url) + '" target="_blank" rel="noopener">🔗 Xem trang gốc</a>' +
            '</div>' +
          '</div>' +
        '</div>';

      document.getElementById('qaBack').onclick = () => { state.selectedId = null; render(); };
      document.getElementById('qaClose').onclick = closePage;
      page.querySelectorAll('.qa-law-btn').forEach(btn => {
        btn.onclick = () => openDocSearch(btn.dataset.law || '');
      });
      document.getElementById('qaCopy').onclick = async () => {
        const txt = it.title + '\n(' + it.date + ' - ' + it.agency + ')\n\nHỎI:\n' + it.question + '\n\nTRẢ LỜI:\n' + it.answer + '\n\nNguồn: ' + it.url;
        try {
          await navigator.clipboard.writeText(txt);
          ctx.toast('Đã sao chép nội dung hỏi đáp.');
        } catch (e) {
          ctx.toast('Không sao chép được tự động.', true);
        }
      };
      return;
    }

    if (state.tab === 'docs') {
      const counts = { all: docsData.items.length };
      for (const it of docsData.items) counts[it.type] = (counts[it.type] || 0) + 1;
      const yearOpts = getDocYearOptions();

      page.innerHTML =
        '<header class="qap-head">' +
          '<button type="button" id="qaClose" class="qap-btn">← Bản đồ</button>' +
          '<div class="qap-title">⚖ Pháp luật & Hỏi đáp Đất đai</div>' +
          '<button type="button" id="qaSync" class="qap-btn primary"' + (state.syncing ? ' disabled' : '') + '>' + (state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật') + '</button>' +
        '</header>' +
        '<div class="qap-subbar">' +
          '<div class="qap-inner">' +
            renderTabsHtml() +
            '<div class="qa-filters doc-filters">' +
              '<input type="text" id="docSearch" placeholder="Tìm số hiệu, nội dung không dấu (vd: 101/2024, 226/2025, boi thuong, gia dat)..." value="' + esc(state.docQ) + '">' +
              '<select id="docType" aria-label="Lọc theo loại văn bản">' +
                DOC_TYPES.map(t =>
                  '<option value="' + t.id + '"' + (state.docType === t.id ? ' selected' : '') + '>' +
                    t.icon + ' ' + esc(t.name) + ' (' + (counts[t.id] || 0) + ')' +
                  '</option>'
                ).join('') +
              '</select>' +
              '<select id="docYear" aria-label="Lọc theo năm ban hành">' +
                yearOpts.map(y =>
                  '<option value="' + y.id + '"' + (state.docYear === y.id ? ' selected' : '') + '>' +
                    esc(y.name) +
                  '</option>'
                ).join('') +
              '</select>' +
            '</div>' +
            '<div class="qa-status">' + docsStatusHtml() + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="qap-scroll" id="qaScroll">' +
          '<div class="qap-inner qa-list" id="docList"></div>' +
        '</div>';

      renderDocsListOnly();
      document.getElementById('qaClose').onclick = closePage;
      bindTabs(page);
      const inp = document.getElementById('docSearch');
      inp.oninput = () => { state.docQ = inp.value; state.docLimit = 60; renderDocsListOnly(); };
      document.getElementById('qaSync').onclick = () => syncUpdates({ silent: false });
      document.getElementById('docType').onchange = (e) => { state.docType = e.target.value; state.docLimit = 60; renderDocsListOnly(); };
      document.getElementById('docYear').onchange = (e) => { state.docYear = e.target.value; state.docLimit = 60; renderDocsListOnly(); };
      return;
    }

    if (state.tab === 'local') {
      const cities = localData.provinces.filter(p => p.isCity);
      const provs = localData.provinces.filter(p => !p.isCity);
      const curProv = provInfo(state.localProv);
      const yearOpts = getLocalYearOptions();

      const provSelectHtml =
        '<select id="localProv" aria-label="Chọn tỉnh, thành phố">' +
          '<optgroup label="🏙️ 09 Thành phố trực thuộc Trung ương">' +
            cities.map(p =>
              '<option value="' + esc(p.id) + '"' + (state.localProv === p.id ? ' selected' : '') + '>' +
                '🏙️ ' + esc(p.name) + ' (' + (p.count || 0) + ')' +
              '</option>'
            ).join('') +
          '</optgroup>' +
          '<optgroup label="🗺️ 25 Tỉnh">' +
            provs.map(p =>
              '<option value="' + esc(p.id) + '"' + (state.localProv === p.id ? ' selected' : '') + '>' +
                esc(p.name) + ' (' + (p.count || 0) + ')' +
              '</option>'
            ).join('') +
          '</optgroup>' +
          '<option value="all"' + (state.localProv === 'all' ? ' selected' : '') + '>🇻🇳 Tất cả 34 tỉnh/TP (' + localData.items.length + ')</option>' +
        '</select>';

      const provBannerHtml = curProv
        ? '<div class="local-prov-bar">' +
            '<span><b>' + (curProv.isCity ? '🏙️ ' : '🗺️ ') + esc(curProv.name) + '</b> · ' + esc(curProv.note || '') + '</span>' +
            (curProv.portalUrl ? '<a href="' + esc(curProv.portalUrl) + '" target="_blank" rel="noopener">🌐 Cổng VBQPPL ↗</a>' : '') +
          '</div>'
        : '';

      page.innerHTML =
        '<header class="qap-head">' +
          '<button type="button" id="qaClose" class="qap-btn">← Bản đồ</button>' +
          '<div class="qap-title">⚖ Pháp luật & Hỏi đáp Đất đai</div>' +
          '<button type="button" id="qaSync" class="qap-btn primary"' + (state.syncing ? ' disabled' : '') + '>' + (state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật') + '</button>' +
        '</header>' +
        '<div class="qap-subbar">' +
          '<div class="qap-inner">' +
            renderTabsHtml() +
            '<div class="qa-filters doc-filters">' +
              '<input type="text" id="localSearch" placeholder="Tìm QĐ-UBND, bảng giá đất, tách thửa, hạn mức, bồi thường..." value="' + esc(state.localQ) + '">' +
              provSelectHtml +
              '<select id="localYear" aria-label="Lọc theo năm ban hành">' +
                yearOpts.map(y =>
                  '<option value="' + y.id + '"' + (state.localYear === y.id ? ' selected' : '') + '>' +
                    esc(y.name) +
                  '</option>'
                ).join('') +
              '</select>' +
            '</div>' +
            provBannerHtml +
            '<div class="qa-status">' + localStatusHtml() + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="qap-scroll" id="qaScroll">' +
          '<div class="qap-inner qa-list" id="localList"></div>' +
        '</div>';

      renderLocalListOnly();
      document.getElementById('qaClose').onclick = closePage;
      bindTabs(page);
      const inp = document.getElementById('localSearch');
      inp.oninput = () => { state.localQ = inp.value; state.localLimit = 60; renderLocalListOnly(); };
      document.getElementById('qaSync').onclick = () => syncUpdates({ silent: false });
      document.getElementById('localProv').onchange = (e) => {
        state.localProv = e.target.value;
        state.localYear = 'all';
        state.localLimit = 60;
        render();
      };
      document.getElementById('localYear').onchange = (e) => { state.localYear = e.target.value; state.localLimit = 60; renderLocalListOnly(); };
      return;
    }

    // Tab: qa
    const counts = { all: data.items.length };
    for (const it of data.items) counts[it.cat] = (counts[it.cat] || 0) + 1;

    page.innerHTML =
      '<header class="qap-head">' +
        '<button type="button" id="qaClose" class="qap-btn">← Bản đồ</button>' +
        '<div class="qap-title">⚖ Pháp luật & Hỏi đáp Đất đai</div>' +
        '<button type="button" id="qaSync" class="qap-btn primary"' + (state.syncing ? ' disabled' : '') + '>' + (state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật') + '</button>' +
      '</header>' +
      '<div class="qap-subbar">' +
        '<div class="qap-inner">' +
          renderTabsHtml() +
          '<div class="qa-filters">' +
            '<input type="text" id="qaSearch" placeholder="Tìm từ khóa, điều luật (vd: tách thửa, 151/2025)..." value="' + esc(state.q) + '">' +
            '<select id="qaCat" aria-label="Lọc theo dạng câu hỏi">' +
              CATS.map(c =>
                '<option value="' + c.id + '"' + (state.cat === c.id ? ' selected' : '') + '>' +
                  c.icon + ' ' + esc(c.name) + ' (' + (counts[c.id] || 0) + ')' +
                '</option>'
              ).join('') +
            '</select>' +
          '</div>' +
          '<div class="qa-status">Nguồn: Bộ Nông nghiệp & Môi trường · <b>' + data.items.length + '</b> câu' +
            (state.syncing ? ' · <span class="qa-syncing">Đang kiểm tra câu hỏi mới trực tuyến…</span>' :
              (data.updatedAt ? (' · Cập nhật: ' + esc(data.updatedAt)) : '')) +
          '</div>' +
        '</div>' +
      '</div>' +
      '<div class="qap-scroll" id="qaScroll">' +
        '<div class="qap-inner qa-list" id="qaList"></div>' +
      '</div>';

    renderListOnly();
    document.getElementById('qaClose').onclick = closePage;
    bindTabs(page);
    const inp = document.getElementById('qaSearch');
    inp.oninput = () => { state.q = inp.value; renderListOnly(); };
    document.getElementById('qaSync').onclick = () => syncUpdates({ silent: false });
    document.getElementById('qaCat').onchange = (e) => { state.cat = e.target.value; renderListOnly(); };
  }

  function renderListOnly() {
    const listEl = document.getElementById('qaList');
    if (!listEl) return;
    const esc = ctx.esc;
    const list = filteredItems();
    listEl.innerHTML = '';
    if (state.loading && !data.items.length) {
      listEl.innerHTML = '<div class="qa-empty">Đang tải danh sách hỏi đáp…</div>';
      return;
    }
    if (!list.length) {
      listEl.innerHTML = '<div class="qa-empty">Không có câu hỏi nào phù hợp bộ lọc.</div>';
      return;
    }
    const frag = document.createDocumentFragment();
    for (const it of list) {
      const c = catInfo(it.cat);
      const card = document.createElement('div');
      card.className = 'qa-card';
      card.innerHTML =
        '<div class="qa-chead">' +
          '<span class="qa-cat-badge">' + c.icon + ' ' + esc(c.name) + '</span>' +
          (isRecent(it.ts, 7) ? '<span class="qa-new">MỚI</span>' : '') +
          '<span class="qa-date">' + esc(it.date || '') + '</span>' +
        '</div>' +
        '<div class="qa-ctitle">' + esc(it.title) + '</div>' +
        '<div class="qa-csapo">' + esc(it.question.slice(0, 170)) + (it.question.length > 170 ? '…' : '') + '</div>' +
        '<div class="qa-cfoot">' +
          '<span class="qa-agency">🏛️ ' + esc(it.agency || 'Bộ NN&MT') + '</span>' +
          (it.laws && it.laws.length ? '<span class="qa-law">' + esc(it.laws[0]) + '</span>' : '') +
        '</div>';
      card.onclick = () => { state.selectedId = it.id; render(); };
      frag.appendChild(card);
    }
    listEl.appendChild(frag);
  }

  function sourceLabel(url) {
    if (!url) return 'Trang gốc';
    if (url.includes('congbao.dongnai.gov.vn')) return 'Công báo Đồng Nai';
    if (url.includes('dongnai.gov.vn')) return 'Cổng TTĐT Đồng Nai';
    if (url.includes('congbao.chinhphu.vn')) return 'Công báo Chính phủ';
    if (url.includes('chinhphu.vn')) return 'Cổng Chính phủ';
    if (url.includes('qldd.mae.gov.vn')) return 'Cục QLĐĐ';
    return 'Trang gốc';
  }

  function renderFileBtn(f) {
    const esc = ctx.esc;
    const u = (f.url || '').toLowerCase();
    const n = (f.name || '').toLowerCase();
    const isWord = u.includes('.docx') || u.includes('.doc') || n.includes('word');
    const isPdf = !isWord && (u.includes('.pdf') || n.includes('pdf'));
    const cls = isPdf ? 'doc-file-btn doc-file-pdf' : (isWord ? 'doc-file-btn doc-file-word' : 'doc-file-btn');
    const icon = isPdf ? '📕 ' : (isWord ? '📘 ' : '📄 ');
    return '<a class="' + cls + '" href="' + esc(f.url) + '" target="_blank" rel="noopener">' + icon + esc(f.name) + '</a>';
  }

  function renderFilesHtml(files) {
    if (!files || !files.length) return '';
    const seenLabel = new Set();
    const out = [];
    for (const f of files) {
      const lbl = (f.name || '').trim();
      if ((lbl === 'Tải PDF' || lbl === 'Tải Word') && seenLabel.has(lbl)) continue;
      seenLabel.add(lbl);
      out.push(renderFileBtn(f));
    }
    return out.join('');
  }

  function buildExtSearchBar(q, provName) {
    const esc = ctx.esc;
    const bar = document.createElement('div');
    bar.className = 'doc-ext-bar';
    const fullQ = provName ? (q + ' ' + provName + ' đất đai') : q;
    const cpUrl = 'https://www.google.com/search?q=' + encodeURIComponent('site:vanban.chinhphu.vn ' + fullQ);
    const plUrl = 'https://www.google.com/search?q=' + encodeURIComponent('site:phapluat.gov.vn ' + fullQ);
    const tvplUrl = 'https://thuvienphapluat.vn/page/tim-van-ban.aspx?keyword=' + encodeURIComponent(provName ? (q + ' ' + provName) : q);
    bar.innerHTML =
      '<span>🔎 Tra thêm trực tuyến cho <b>"' + esc(q) + '"' + (provName ? (' (' + esc(provName) + ')') : '') + '</b>:</span>' +
      '<a class="doc-file-btn" href="' + esc(cpUrl) + '" target="_blank" rel="noopener">🏛️ Cổng Chính phủ</a>' +
      (provName ? '<a class="doc-file-btn" href="' + esc(plUrl) + '" target="_blank" rel="noopener">⚖️ Cổng Pháp luật QG</a>' : '') +
      '<a class="doc-file-btn" href="' + esc(tvplUrl) + '" target="_blank" rel="noopener">📚 Thư viện Pháp luật</a>';
    return bar;
  }

  function renderDocsListOnly() {
    const listEl = document.getElementById('docList');
    if (!listEl) return;
    const esc = ctx.esc;
    const list = filteredDocs();
    updateSyncBar(list.length);
    listEl.innerHTML = '';
    if (state.loading && !docsData.items.length) {
      listEl.innerHTML = '<div class="qa-empty">Đang tải danh sách văn bản pháp luật…</div>';
      return;
    }
    const qTrim = state.docQ.trim();
    if (!list.length) {
      listEl.innerHTML = '<div class="qa-empty">Không có văn bản nào trong danh mục phù hợp bộ lọc.</div>';
      if (qTrim) listEl.appendChild(buildExtSearchBar(qTrim));
      return;
    }
    const frag = document.createDocumentFragment();
    const visible = list.slice(0, state.docLimit);
    for (const it of visible) {
      const t = docTypeInfo(it.type);
      const card = document.createElement('div');
      card.className = 'qa-card';
      const metaParts = [];
      if (it.agency) metaParts.push('🏛️ ' + esc(it.agency));
      if (it.signer) metaParts.push('✍️ ' + esc(it.signer));
      if (it.field && it.field !== 'Đất đai' && (!it.agency || !it.agency.includes(it.field))) {
        metaParts.push('🏷️ ' + esc(it.field));
      }
      card.innerHTML =
        '<div class="qa-chead">' +
          '<span class="doc-code">' + esc(it.code || it.typeRaw) + '</span>' +
          '<span class="qa-cat-badge doc-type-' + esc(it.type) + '">' + t.icon + ' ' + esc(it.typeRaw || t.name) + '</span>' +
          (isRecent(it.ts, 30) ? '<span class="qa-new">MỚI</span>' : '') +
          '<span class="qa-date">' + esc(it.date || '') + '</span>' +
        '</div>' +
        '<div class="qa-ctitle">' + esc(it.title) + '</div>' +
        (metaParts.length ? '<div class="qa-cfoot"><span>' + metaParts.join(' · ') + '</span></div>' : '') +
        '<div class="doc-files">' +
          renderFilesHtml(it.files) +
          '<a class="doc-file-btn" href="' + esc(it.url) + '" target="_blank" rel="noopener">🔗 ' + esc(sourceLabel(it.url)) + '</a>' +
          (it.altUrl ? '<a class="doc-file-btn" href="' + esc(it.altUrl) + '" target="_blank" rel="noopener">🔗 ' + esc(sourceLabel(it.altUrl)) + '</a>' : '') +
        '</div>';
      frag.appendChild(card);
    }
    if (list.length > state.docLimit) {
      const rem = list.length - state.docLimit;
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'doc-more-btn';
      moreBtn.textContent = '⬇ Xem thêm (' + rem + ' văn bản còn lại)';
      moreBtn.onclick = () => {
        state.docLimit += 60;
        renderDocsListOnly();
      };
      frag.appendChild(moreBtn);
    }
    if (qTrim) {
      frag.appendChild(buildExtSearchBar(qTrim));
    }
    listEl.appendChild(frag);
  }

  function renderLocalListOnly() {
    const listEl = document.getElementById('localList');
    if (!listEl) return;
    const esc = ctx.esc;
    const list = filteredLocalDocs();
    updateSyncBar(list.length);
    listEl.innerHTML = '';
    if (state.loading && !localData.items.length) {
      listEl.innerHTML = '<div class="qa-empty">Đang tải văn bản đất đai 34 tỉnh, thành phố…</div>';
      return;
    }
    const curProv = provInfo(state.localProv);
    const qTrim = state.localQ.trim();
    if (!list.length) {
      listEl.innerHTML = '<div class="qa-empty">Không có văn bản nào phù hợp bộ lọc.</div>';
      listEl.appendChild(buildExtSearchBar(qTrim || 'quy định đất đai', curProv ? curProv.name : ''));
      return;
    }
    const frag = document.createDocumentFragment();
    const visible = list.slice(0, state.localLimit);
    for (const it of visible) {
      const t = localTypeInfo(it.type);
      const p = provInfo(it.province);
      const card = document.createElement('div');
      card.className = 'qa-card';
      card.innerHTML =
        '<div class="qa-chead">' +
          '<span class="doc-code">' + esc(it.code || it.typeRaw) + '</span>' +
          '<span class="qa-cat-badge doc-type-' + esc(it.type) + '">' + t.icon + ' ' + esc(it.typeRaw || t.name) + '</span>' +
          (state.localProv === 'all' && p ? '<span class="local-prov-badge">' + esc(p.name) + '</span>' : '') +
          (isRecent(it.ts, 60) ? '<span class="qa-new">MỚI</span>' : '') +
          '<span class="qa-date">' + esc(it.date || '') + '</span>' +
        '</div>' +
        '<div class="qa-ctitle">' + esc(it.title) + '</div>' +
        (it.agency ? '<div class="qa-cfoot"><span>🏛️ ' + esc(it.agency) + '</span></div>' : '') +
        '<div class="doc-files">' +
          renderFilesHtml(it.files) +
          '<a class="doc-file-btn" href="' + esc(it.url) + '" target="_blank" rel="noopener">🔗 ' + esc(sourceLabel(it.url)) + '</a>' +
          (it.altUrl ? '<a class="doc-file-btn" href="' + esc(it.altUrl) + '" target="_blank" rel="noopener">🔗 ' + esc(sourceLabel(it.altUrl)) + '</a>' : '') +
        '</div>';
      frag.appendChild(card);
    }
    if (list.length > state.localLimit) {
      const rem = list.length - state.localLimit;
      const moreBtn = document.createElement('button');
      moreBtn.type = 'button';
      moreBtn.className = 'doc-more-btn';
      moreBtn.textContent = '⬇ Xem thêm (' + rem + ' văn bản còn lại)';
      moreBtn.onclick = () => {
        state.localLimit += 60;
        renderLocalListOnly();
      };
      frag.appendChild(moreBtn);
    }
    if (qTrim) {
      frag.appendChild(buildExtSearchBar(qTrim, curProv ? curProv.name : ''));
    }
    listEl.appendChild(frag);
  }

  async function show() {
    state.selectedId = null;
    loadCache();
    if (ctx.closeSheet) ctx.closeSheet();
    const page = getPage();
    if (!page) return;
    page.classList.remove('hidden');
    if (!data.items.length || !docsData.items.length || !localData.items.length) {
      state.loading = true;
    }
    render();
    try {
      await Promise.all([
        loadBundledJson(true).catch(() => null),
        loadBundledDocsJson(true).catch(() => null),
        loadBundledLocalJson(true).catch(() => null)
      ]);
    } catch (e) { }
    state.loading = false;
    render();
    if (navigator.onLine !== false) {
      syncUpdates({ silent: true });
    }
  }

  function init(c) {
    ctx = c || {};
    loadCache();
  }

  window.LandQA = { init, show, close: closePage };
})();
