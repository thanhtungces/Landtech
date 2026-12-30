/*
 * Xem lùi thời gian ảnh vệ tinh – dùng kho ảnh lưu trữ Esri World Imagery Wayback (2014 → nay).
 * - Hiển thị ngay các mốc đầu tiên trong khi tiếp tục quét ngầm các mốc cũ hơn (nhanh hơn nhiều lần).
 * - Lưu đệm danh sách mốc theo vùng & tải trước ô ảnh mốc kế cận để chuyển ◀ / ▶ tức thì.
 * - Giao diện 2 dòng siêu gọn, hỗ trợ phím mũi tên ← / → trên máy tính và kéo vạch so sánh.
 */
(function (global) {
  'use strict';
  const CONFIG_URL = 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com/waybackconfig.json';
  const TILE_URL = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer/tile/{rel}/{z}/{y}/{x}';
  const TILEMAP_URL = 'https://wayback.maptiles.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tilemap/';

  let ctx, map, releases = null, byNum = {}, versions = [], idx = -1, layer = null, active = false;
  let compare = false, divX = 0.5, lastKey = '', searching = 0;
  let searchAc = null, metaAc = null, loadingMore = false;
  const metaCache = {};
  const tileCache = {};
  const preloaded = new Set();
  const $ = (id) => document.getElementById(id);
  const dmy = (iso) => iso.slice(8, 10) + '/' + iso.slice(5, 7) + '/' + iso.slice(0, 4);
  const my = (iso) => iso.slice(5, 7) + '/' + iso.slice(0, 4);

  async function loadConfig() {
    if (releases) return releases;
    let cfg = null;
    try {
      const c = JSON.parse(localStorage.getItem('waybackCfg') || 'null');
      if (c && Date.now() - c.t < 7 * 24 * 3600e3) cfg = c.d;
    } catch (e) { }
    if (!cfg) {
      const r = await fetch(CONFIG_URL, { cache: 'default' });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      cfg = await r.json();
      try { localStorage.setItem('waybackCfg', JSON.stringify({ t: Date.now(), d: cfg })); } catch (e) { }
    }
    releases = Object.keys(cfg).map(k => {
      const m = /(\d{4}-\d{2}-\d{2})/.exec(cfg[k].itemTitle || '');
      return { num: +k, date: m ? m[1] : '', meta: cfg[k].metadataLayerUrl };
    }).filter(r => r.date).sort((a, b) => b.date.localeCompare(a.date));
    releases.forEach(r => byNum[r.num] = r);
    return releases;
  }

  function centerTile(maxZ) {
    const z = Math.max(10, Math.min(maxZ || 15, Math.round(map.getZoom())));
    const c = map.getCenter(), n = Math.pow(2, z);
    const x = Math.floor((c.lng + 180) / 360 * n);
    const y = Math.floor((1 - Math.asinh(Math.tan(c.lat * Math.PI / 180)) / Math.PI) / 2 * n);
    return { z, x, y };
  }

  /** Quét dần các mốc có ảnh thay đổi tại ô ảnh tâm màn hình (mới → cũ), gọi onStep ngay khi có mốc mới. */
  async function findVersions(t, signal, onStep) {
    const rel = await loadConfig();
    const out = [];
    const seen = new Set();
    let i = 0;
    while (i < rel.length) {
      if (signal.aborted) return out;
      const r = await fetch(TILEMAP_URL + rel[i].num + '/' + t.z + '/' + t.y + '/' + t.x, { signal });
      if (!r.ok) break;
      const j = await r.json();
      if (!j.data || !j.data[0]) break;
      const sel = j.select && j.select[0] != null ? byNum[j.select[0]] : rel[i];
      if (!sel) break;
      if (!seen.has(sel.num)) {
        seen.add(sel.num);
        out.push(sel);
        if (onStep) onStep(out.slice());
      }
      const next = rel.indexOf(sel) + 1;
      i = next > i ? next : i + 1;
    }
    return out;
  }

  async function metadata(r) {
    const c = map.getCenter(), z = Math.max(10, Math.min(23, Math.round(map.getZoom())));
    const key = r.num + '|' + z + '|' + c.lat.toFixed(3) + ',' + c.lng.toFixed(3);
    if (metaCache[key]) return metaCache[key];
    if (metaAc) { try { metaAc.abort(); } catch (e) { } }
    metaAc = new AbortController();
    const ac = metaAc;
    const url = r.meta + '/' + (23 - z) + '/query?geometry=' + c.lng + ',' + c.lat +
      '&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=SRC_DATE2,NICE_DESC,SRC_RES&returnGeometry=false&f=json';
    try {
      const to = setTimeout(() => ac.abort(), 8000);
      const j = await (await fetch(url, { signal: ac.signal })).json();
      clearTimeout(to);
      const a = j.features && j.features[0] && j.features[0].attributes;
      if (!a) return null;
      const d = a.SRC_DATE2 ? new Date(a.SRC_DATE2).toISOString().slice(0, 10) : null;
      return (metaCache[key] = { date: d, src: a.NICE_DESC, res: a.SRC_RES });
    } catch (e) { return null; }
  }

  /** Tải trước 1 ô trung tâm của mốc lân cận vào cache trình duyệt để bấm ◀ / ▶ tức thì. */
  function preloadNear(i) {
    const t = centerTile(19);
    [i + 1, i - 1].forEach(k => {
      const v = versions[k];
      if (!v) return;
      const key = v.num + '/' + t.z + '/' + t.y + '/' + t.x;
      if (preloaded.has(key)) return;
      preloaded.add(key);
      if (preloaded.size > 120) preloaded.clear();
      const img = new Image();
      img.decoding = 'async';
      img.src = TILE_URL.replace('{rel}', v.num).replace('{z}', t.z).replace('{y}', t.y).replace('{x}', t.x);
    });
  }

  // ---------- Giao diện gọn 2 dòng ----------
  function buildUI() {
    const bar = document.createElement('div');
    bar.id = 'timeBar'; bar.className = 'hidden';
    bar.innerHTML =
      '<div class="tb-top">' +
        '<button id="tbPrev" class="tb-ic" title="Ảnh cũ hơn" aria-label="Cũ hơn">◀</button>' +
        '<div class="tb-info">' +
          '<div class="tb-line1"><span id="tbDate">—</span><span id="tbCount" class="tb-cnt"></span></div>' +
          '<div id="tbMeta" class="tb-meta"></div>' +
        '</div>' +
        '<button id="tbNext" class="tb-ic" title="Ảnh mới hơn" aria-label="Mới hơn">▶</button>' +
        '<button id="tbCompare" class="tb-ic" title="So sánh kéo vạch">⇆</button>' +
        '<input type="range" id="tbOpacity" class="tb-op" min="20" max="100" value="100" title="Độ mờ ảnh lịch sử">' +
        '<button id="tbReload" class="tb-ic" title="Tìm lại mốc ảnh tại đây">↻</button>' +
        '<button id="tbClose" class="tb-ic" title="Đóng">✕</button>' +
      '</div>' +
      '<div id="tbChips" class="tb-chips"></div>';
    document.body.appendChild(bar);
    const sw = document.createElement('div');
    sw.id = 'swipe'; sw.className = 'hidden';
    sw.innerHTML = '<div class="sw-line"></div><div class="sw-knob">⇆</div><div class="sw-lab sw-l"></div><div class="sw-lab sw-r">Hiện tại</div>';
    document.body.appendChild(sw);

    $('tbPrev').onclick = () => select(idx + 1);
    $('tbNext').onclick = () => select(idx - 1);
    $('tbClose').onclick = () => toggle(false);
    $('tbReload').onclick = () => refresh(true);
    $('tbCompare').onclick = () => setCompare(!compare);
    $('tbOpacity').oninput = (e) => { if (layer) layer.setOpacity(e.target.value / 100); };

    // kéo vạch so sánh
    let drag = false;
    const knob = sw.querySelector('.sw-knob');
    const move = (x) => { divX = Math.max(0.02, Math.min(0.98, x / window.innerWidth)); clip(); };
    knob.addEventListener('pointerdown', (e) => { drag = true; knob.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation(); });
    knob.addEventListener('pointermove', (e) => { if (drag) move(e.clientX); });
    knob.addEventListener('pointerup', () => { drag = false; });
    knob.addEventListener('pointercancel', () => { drag = false; });
    L.DomEvent.disableClickPropagation(bar);
    L.DomEvent.disableScrollPropagation(bar);
  }

  function renderChips() {
    const box = $('tbChips');
    let html = versions.map((v, i) => '<button data-i="' + i + '" class="' + (i === idx ? 'on' : '') + '">' + my(v.date) + '</button>').join('');
    if (loadingMore) html += '<span class="tb-more">…</span>';
    box.innerHTML = html;
    box.querySelectorAll('button').forEach(b => b.onclick = () => select(+b.dataset.i));
    const on = box.querySelector('.on');
    if (on) on.scrollIntoView({ inline: 'center', block: 'nearest' });
  }

  function updateNav() {
    $('tbPrev').disabled = idx < 0 || idx >= versions.length - 1;
    $('tbNext').disabled = idx <= 0;
    $('tbCount').textContent = versions.length ? ((versions.length - idx) + '/' + versions.length + (loadingMore ? '+' : '')) : '';
  }

  async function select(i) {
    if (!versions.length || i < 0 || i >= versions.length) return;
    idx = i;
    const v = versions[i];
    const url = TILE_URL.replace('{rel}', v.num);
    if (!layer) {
      if (!map.getPane('waybackPane')) { const p = map.createPane('waybackPane'); p.style.zIndex = 250; }
      layer = L.tileLayer(url, {
        pane: 'waybackPane', maxNativeZoom: 19, maxZoom: 22,
        keepBuffer: 2, updateWhenIdle: false, updateWhenZooming: false,
        opacity: $('tbOpacity').value / 100,
        attribution: 'Ảnh lịch sử © Esri World Imagery Wayback'
      });
      layer.on('load tileload', clip);
      layer.addTo(map);
    } else layer.setUrl(url);
    $('tbDate').textContent = dmy(v.date);
    $('tbMeta').textContent = 'Đang lấy thông tin ảnh…';
    updateNav();
    document.querySelector('#swipe .sw-l').textContent = dmy(v.date);
    renderChips();
    clip();
    preloadNear(i);
    const m = await metadata(v);
    if (versions[idx] !== v || !active) return;
    if (m) {
      const parts = [];
      if (m.src) parts.push(m.src);
      if (m.res) parts.push((+m.res).toFixed(2) + 'm');
      $('tbMeta').textContent = parts.join(' · ') || 'Esri Wayback';
      if (m.date) {
        $('tbDate').textContent = dmy(m.date);
        document.querySelector('#swipe .sw-l').textContent = dmy(m.date);
      }
    } else $('tbMeta').textContent = 'Ngày phát hành · Esri Wayback';
  }

  function applyVersions(vs, keepDate, pickedYet) {
    versions = vs;
    if (!pickedYet) {
      let pick = vs.length > 1 ? 1 : 0;
      if (keepDate) {
        let best = Infinity;
        vs.forEach((v, i) => { const d = Math.abs(Date.parse(v.date) - Date.parse(keepDate)); if (d < best) { best = d; pick = i; } });
      }
      select(pick);
    } else {
      updateNav();
      renderChips();
      preloadNear(idx);
    }
  }

  async function refresh(force) {
    const t = centerTile(15);
    const key = t.z + '/' + t.x + '/' + t.y;
    if (!force && key === lastKey) return;
    lastKey = key;
    const myId = ++searching;
    if (searchAc) { try { searchAc.abort(); } catch (e) { } }
    searchAc = new AbortController();
    const keepDate = versions[idx] ? versions[idx].date : null;

    if (!force && tileCache[key]) {
      loadingMore = false;
      applyVersions(tileCache[key], keepDate, false);
      return;
    }

    loadingMore = true;
    $('tbMeta').textContent = 'Đang tìm mốc ảnh…';
    let picked = false;
    try {
      const vs = await findVersions(t, searchAc.signal, (partial) => {
        if (myId !== searching || !active) return;
        // Hiện ngay khi có mốc thứ 2 (hoặc mốc đầu tiên) để không phải chờ quét xong toàn bộ
        if (!picked && partial.length >= 2) {
          picked = true;
          applyVersions(partial, keepDate, false);
        } else if (picked) {
          applyVersions(partial, keepDate, true);
        }
      });
      if (myId !== searching || !active) return;
      loadingMore = false;
      if (!vs.length) {
        versions = []; idx = -1;
        $('tbChips').innerHTML = '';
        $('tbDate').textContent = 'Không có ảnh lưu trữ';
        $('tbCount').textContent = '';
        $('tbMeta').textContent = '';
        return;
      }
      tileCache[key] = vs;
      applyVersions(vs, keepDate, picked);
    } catch (e) {
      if (e && e.name === 'AbortError') return;
      loadingMore = false;
      if (myId === searching) {
        $('tbMeta').textContent = 'Lỗi kết nối kho ảnh lịch sử';
        ctx.toast('Không tải được ảnh lịch sử. Kiểm tra kết nối Internet.', true);
      }
    }
  }

  function clip() {
    if (!layer) return;
    const el = layer.getContainer();
    if (!el) return;
    const swEl = $('swipe');
    if (!compare) { el.style.clip = ''; swEl.classList.add('hidden'); return; }
    swEl.classList.remove('hidden');
    const size = map.getSize();
    const nw = map.containerPointToLayerPoint([0, 0]);
    const se = map.containerPointToLayerPoint(size);
    const x = nw.x + size.x * divX;
    el.style.clip = 'rect(' + [nw.y, x, se.y, nw.x].map(v => v + 'px').join(',') + ')';
    swEl.style.left = (size.x * divX) + 'px';
  }

  function setCompare(on) {
    compare = on;
    $('tbCompare').classList.toggle('on', on);
    $('tbOpacity').value = 100; if (layer) layer.setOpacity(1);
    clip();
  }

  async function toggle(on) {
    active = on == null ? !active : on;
    $('btnTime').classList.toggle('on', active);
    $('timeBar').classList.toggle('hidden', !active);
    document.body.classList.toggle('time-on', active);
    if (active) {
      if (map.getZoom() < 12) ctx.toast('Phóng to tới khu vực cần xem (mức xã/phường) để tìm đủ các mốc ảnh.', false, 4000);
      lastKey = '';
      refresh(false);
    } else {
      searching++;
      loadingMore = false;
      if (searchAc) { try { searchAc.abort(); } catch (e) { } searchAc = null; }
      if (metaAc) { try { metaAc.abort(); } catch (e) { } metaAc = null; }
      setCompare(false);
      if (layer) { map.removeLayer(layer); layer = null; }
      versions = []; idx = -1;
    }
  }

  function init(c) {
    ctx = c; map = c.map;
    buildUI();
    $('btnTime').onclick = () => toggle();
    map.on('move zoom', clip);
    map.on('moveend', () => { if (active) { clearTimeout(init._t); init._t = setTimeout(() => refresh(false), 900); } });
    document.addEventListener('keydown', (e) => {
      if (!active || !versions.length) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') { e.preventDefault(); select(idx + 1); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); select(idx - 1); }
    });
  }

  global.Wayback = { init, toggle };
})(window);
