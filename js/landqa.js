/*
 * Tung_LandTech – Hỏi đáp Đất đai (Bộ Nông nghiệp và Môi trường trả lời)
 * Nguồn: Cổng TTĐT Chính phủ (chinhsachonline.chinhphu.vn)
 */
(function () {
  'use strict';

  const CACHE_KEY = 'landqa_cache_v1';
  const SOURCE_URL = 'https://chinhsachonline.chinhphu.vn/hoi-dap-ve-quyen-su-dung-dat/t3/12.htm';
  const BASE_URL = 'https://chinhsachonline.chinhphu.vn';

  const CATS = [
    { id: 'all', name: 'Tất cả', icon: '📚' },
    { id: 'cap-gcn', name: 'Cấp Sổ đỏ', icon: '📜' },
    { id: 'tach-hop', name: 'Tách/Hợp thửa & Biến động', icon: '✂️' },
    { id: 'boi-thuong', name: 'Thu hồi & Bồi thường', icon: '🏗️' },
    { id: 'chuyen-muc-dich', name: 'Chuyển mục đích & Loại đất', icon: '🌾' },
    { id: 'tai-chinh', name: 'Giá đất & Tài chính', icon: '💰' },
    { id: 'quy-hoach', name: 'Quy hoạch, Đo đạc & Khác', icon: '📐' }
  ];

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

  let ctx = {};
  let data = { updatedAt: '', items: [] };
  let state = { cat: 'all', q: '', selectedId: null, loading: false, syncing: false };

  const catInfo = (id) => CATS.find(c => c.id === id) || CATS[0];

  function loadCache() {
    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.items)) data = parsed;
      }
    } catch (e) { }
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(data));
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

  async function loadBundledJson(bust) {
    const url = 'data/land_qa.json' + (bust ? ('?t=' + Date.now()) : '');
    const res = await fetch(url, bust ? { cache: 'no-cache' } : undefined);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();
    if (json && Array.isArray(json.items)) {
      return { added: mergeItems(json.items, json.updatedAt), total: json.items.length };
    }
    return { added: 0, total: 0 };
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

  async function syncUpdates(opts) {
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

      const now = new Date();
      const stamp = now.getFullYear() + '-' +
        String(now.getMonth() + 1).padStart(2, '0') + '-' +
        String(now.getDate()).padStart(2, '0') + ' ' +
        String(now.getHours()).padStart(2, '0') + ':' +
        String(now.getMinutes()).padStart(2, '0');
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
      if (totalAdded > 0 && !state.selectedId) {
        updateCatCounts();
        renderListOnly();
      }
      updateSyncBar();
    }
  }

  function updateSyncBar() {
    const btn = document.getElementById('qaSync');
    if (btn) {
      btn.disabled = state.syncing;
      btn.textContent = state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật';
    }
    const st = document.querySelector('#qaPage .qa-status');
    if (st) {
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

  function formatAnswerHtml(text) {
    const esc = ctx.esc;
    return text.split(/\n{2,}/).map(p => {
      let s = esc(p.trim());
      s = s.replace(/(Luật Đất đai(?:\s+năm)?\s+\d{4}|Nghị quyết(?:\s+số)?\s+\d+\/\d{4}\/QH\d+|Nghị định(?:\s+số)?\s+\d+\/\d{4}\/NĐ-CP|Thông tư(?:\s+số)?\s+\d+\/\d{4}\/TT-[A-ZĐ]+|Điều\s+\d+(?:\s+khoản\s+\d+)?)/g,
        '<span class="qa-law-hl">$1</span>');
      return '<p>' + s.replace(/\n/g, '<br>') + '</p>';
    }).join('');
  }

  function isRecent(ts) {
    if (!ts) return false;
    const nowSec = Math.floor(Date.now() / 1000);
    return (nowSec - ts) <= 7 * 86400;
  }

  function filteredItems() {
    const q = state.q.trim().toLowerCase();
    return data.items.filter(it => {
      if (state.cat !== 'all' && it.cat !== state.cat) return false;
      if (!q) return true;
      const hay = (it.title + ' ' + it.question + ' ' + it.answer + ' ' + (it.laws || []).join(' ')).toLowerCase();
      return hay.includes(q);
    });
  }

  function getPage() { return document.getElementById('qaPage'); }
  function closePage() {
    const p = getPage();
    if (p) p.classList.add('hidden');
  }

  function render() {
    const page = getPage();
    if (!page || page.classList.contains('hidden')) return;
    const esc = ctx.esc;

    if (state.selectedId) {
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
              (isRecent(it.ts) ? '<span class="qa-new">MỚI</span>' : '') +
            '</div>' +
            '<h1 class="qa-dtitle">' + esc(it.title) + '</h1>' +
            '<div class="qa-dmeta">' +
              (it.author ? '<span>👤 ' + esc(it.author) + '</span>' : '') +
              (it.date ? '<span>📅 ' + esc(it.date) + '</span>' : '') +
              '<span>🏛️ ' + esc(it.agency || 'Bộ Nông nghiệp và Môi trường') + '</span>' +
            '</div>' +
            (it.laws && it.laws.length ? '<div class="qa-laws">' + it.laws.map(l => '<span class="qa-law">' + esc(l) + '</span>').join('') + '</div>' : '') +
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

    // Count per category
    const counts = { all: data.items.length };
    for (const it of data.items) counts[it.cat] = (counts[it.cat] || 0) + 1;
    const list = filteredItems();

    page.innerHTML =
      '<header class="qap-head">' +
        '<button type="button" id="qaClose" class="qap-btn">← Bản đồ</button>' +
        '<div class="qap-title">⚖ Hỏi đáp Đất đai (Bộ NN&MT)</div>' +
        '<button type="button" id="qaSync" class="qap-btn primary"' + (state.syncing ? ' disabled' : '') + '>' + (state.syncing ? '⏳ Đang cập nhật…' : '🔄 Cập nhật') + '</button>' +
      '</header>' +
      '<div class="qap-subbar">' +
        '<div class="qap-inner">' +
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

    const listEl = document.getElementById('qaList');
    if (state.loading && !data.items.length) {
      listEl.innerHTML = '<div class="qa-empty">Đang tải danh sách hỏi đáp…</div>';
    } else if (!list.length) {
      listEl.innerHTML = '<div class="qa-empty">Không có câu hỏi nào phù hợp bộ lọc.</div>';
    } else {
      const frag = document.createDocumentFragment();
      for (const it of list) {
        const c = catInfo(it.cat);
        const card = document.createElement('div');
        card.className = 'qa-card';
        card.dataset.id = it.id;
        card.innerHTML =
          '<div class="qa-chead">' +
            '<span class="qa-cat-badge">' + c.icon + ' ' + esc(c.name) + '</span>' +
            (isRecent(it.ts) ? '<span class="qa-new">MỚI</span>' : '') +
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

    document.getElementById('qaClose').onclick = closePage;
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
          (isRecent(it.ts) ? '<span class="qa-new">MỚI</span>' : '') +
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

  async function show() {
    state.selectedId = null;
    loadCache();
    if (ctx.closeSheet) ctx.closeSheet();
    const page = getPage();
    if (!page) return;
    page.classList.remove('hidden');
    if (!data.items.length) {
      state.loading = true;
    }
    render();
    try {
      await loadBundledJson(true);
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
