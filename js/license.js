/*
 * Tung_LandTech – giấy phép. © Nguyễn Thanh Tùng – 0356198189
 * Mã kích hoạt gắn với từng máy + ngày hết hạn, do công cụ cap_ma của tác giả tạo.
 */
(function () {
  'use strict';
  const TRIAL_DAYS = 30, DAY = 86400000, KEY = 'tlt_lic', SECRET = 'TLT-Tung-2026-nhau', EPOCH = Date.UTC(2026, 0, 1);
  const rd = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } };
  const wr = (o) => { try { localStorage.setItem(KEY, JSON.stringify(o)); return localStorage.getItem(KEY) !== null; } catch (e) { return false; } };

  // SHA-256 thuần JS (chạy được cả trên http:// LAN và file:// khi không có crypto.subtle)
  function shaSync(str) {
    const bytes = new TextEncoder().encode(str);
    const K = [
      0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
      0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
      0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
      0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
      0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
      0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
      0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
      0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2
    ];
    const H = [0x6a09e667,0xbb67ae85,0x3c6ef372,0xa54ff53a,0x510e527f,0x9b05688c,0x1f83d9ab,0x5be0cd19];
    const l = bytes.length;
    const padded = new Uint8Array(((l + 9 + 63) >> 6) << 6);
    padded.set(bytes);
    padded[l] = 0x80;
    const bitLen = l * 8;
    const dv = new DataView(padded.buffer);
    dv.setUint32(padded.length - 4, bitLen >>> 0, false);
    dv.setUint32(padded.length - 8, Math.floor(bitLen / 0x100000000) >>> 0, false);
    const w = new Uint32Array(64);
    const rotr = (x, n) => (x >>> n) | (x << (32 - n));
    for (let i = 0; i < padded.length; i += 64) {
      for (let t = 0; t < 16; t++) w[t] = dv.getUint32(i + t * 4, false);
      for (let t = 16; t < 64; t++) {
        const s0 = rotr(w[t - 15], 7) ^ rotr(w[t - 15], 18) ^ (w[t - 15] >>> 3);
        const s1 = rotr(w[t - 2], 17) ^ rotr(w[t - 2], 19) ^ (w[t - 2] >>> 10);
        w[t] = (w[t - 16] + s0 + w[t - 7] + s1) >>> 0;
      }
      let [a, b, c, d, e, f, g, h] = H;
      for (let t = 0; t < 64; t++) {
        const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
        const ch = (e & f) ^ (~e & g);
        const temp1 = (h + S1 + ch + K[t] + w[t]) >>> 0;
        const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
        const maj = (a & b) ^ (a & c) ^ (b & c);
        const temp2 = (S0 + maj) >>> 0;
        h = g; g = f; f = e; e = (d + temp1) >>> 0;
        d = c; c = b; b = a; a = (temp1 + temp2) >>> 0;
      }
      H[0] = (H[0] + a) >>> 0; H[1] = (H[1] + b) >>> 0; H[2] = (H[2] + c) >>> 0; H[3] = (H[3] + d) >>> 0;
      H[4] = (H[4] + e) >>> 0; H[5] = (H[5] + f) >>> 0; H[6] = (H[6] + g) >>> 0; H[7] = (H[7] + h) >>> 0;
    }
    return H.map(x => x.toString(16).padStart(8, '0')).join('');
  }

  let raw = '';
  try { if (window.AndroidBridge && AndroidBridge.deviceId) raw = String(AndroidBridge.deviceId() || ''); } catch (e) { }
  const o0 = rd();
  if (!raw) { raw = o0.rid || (Math.random().toString(36).slice(2) + Date.now().toString(36)); }
  function deviceCode() {
    const h = shaSync('dev|' + raw).slice(0, 8).toUpperCase();
    return h.slice(0, 4) + '-' + h.slice(4);
  }

  // Lưu dự phòng sang IndexedDB để chống reset khi xóa localStorage / ITP Safari
  function syncIdb(o, onCheck) {
    try {
      if (!window.indexedDB) return;
      const req = indexedDB.open('tlt_lic_db', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('lic')) req.result.createObjectStore('lic');
      };
      req.onsuccess = () => {
        try {
          const db = req.result;
          const tx = db.transaction('lic', 'readwrite');
          const st = tx.objectStore('lic');
          const g = st.get('state');
          g.onsuccess = () => {
            const prev = g.result;
            const merged = Object.assign({}, o);
            if (prev) {
              if (prev.first && (!merged.first || prev.first < merged.first)) merged.first = prev.first;
              if (prev.seen && (!merged.seen || prev.seen > merged.seen)) merged.seen = prev.seen;
              if (prev.exp && (!merged.exp || prev.exp > merged.exp)) merged.exp = prev.exp;
              if (prev.rid && !o0.rid && !(window.AndroidBridge && AndroidBridge.deviceId)) {
                merged.rid = prev.rid;
                raw = prev.rid;
              }
            }
            const now = Date.now();
            if (merged.seen && now < merged.seen - DAY) merged.tamper = true;
            merged.seen = Math.max(merged.seen || 0, now);
            wr(merged);
            try { st.put(merged, 'state'); } catch (e) { }
            if (onCheck) onCheck(merged);
          };
        } catch (e) { }
      };
    } catch (e) { }
  }

  function evalObj(o, canPersist) {
    const now = Date.now();
    if (!canPersist) return { ok: false };
    if (o.tamper) return { ok: false };
    if (o.exp && now < o.exp) return { ok: true };
    return { ok: now < o.first + TRIAL_DAYS * DAY };
  }

  function status() {
    const now = Date.now(), o = rd();
    if (!o.first) o.first = now;
    if (!o.rid) o.rid = raw;
    if (o.seen && now < o.seen - DAY) o.tamper = true;
    o.seen = Math.max(o.seen || 0, now);
    const canPersist = wr(o);
    return { res: evalObj(o, canPersist), obj: o };
  }

  function lock() {
    if (document.getElementById('tltLockOverlay')) return;
    window.__locked = true;
    const dc = deviceCode();
    const d = document.createElement('div');
    d.id = 'tltLockOverlay';
    d.style.cssText = 'position:fixed;inset:0;z-index:99999;background:#12161c;color:#e8edf3;display:flex;align-items:center;justify-content:center;padding:24px;font:16px/1.5 system-ui,sans-serif;text-align:center;overflow:auto';
    d.innerHTML = '<div style="max-width:420px"><div style="font-size:44px">🍻</div><h2 style="margin:8px 0">Tung_LandTech</h2>' +
      '<p>Bạn đã hết hạn dùng thử, muốn được trải nghiệm tiếp bạn hãy liên hệ tác giả để mời nhậu nhé...</p>' +
      '<p><b>Nguyễn Thanh Tùng</b><br>Đội đo đạc – VPĐK đất đai thành phố Đồng Nai<br><a style="color:#7cc4ff;font-size:20px" href="tel:0356198189">0356198189</a></p>' +
      '<p style="color:#9aa7b6;margin-bottom:4px">Mã máy của bạn (gửi cho tác giả):</p><div style="font:700 24px monospace;letter-spacing:2px;color:#ffd54a">' + dc + '</div>' +
      '<input id="licCode" type="text" placeholder="Nhập mã kích hoạt" style="margin-top:14px;width:100%;padding:10px;border-radius:8px;border:1px solid #333d4a;background:#252d38;color:#fff;font-size:16px;text-align:center">' +
      '<button id="licGo" style="margin-top:10px;width:100%;padding:11px;border-radius:10px;border:0;background:#2f9bff;color:#fff;font-size:16px;font-weight:600">Kích hoạt</button><div id="licMsg" style="color:#ff8a8a;margin-top:8px"></div></div>';
    document.body.appendChild(d);
    d.querySelector('#licGo').onclick = () => {
      const c = d.querySelector('#licCode').value.trim().toUpperCase().replace(/\s/g, '');
      const m = /^([0-9A-F]{4})-([0-9A-F]{8})$/.exec(c);
      const msg = d.querySelector('#licMsg');
      if (!m) { msg.textContent = 'Mã không đúng.'; return; }
      const days = parseInt(m[1], 16);
      const mac = shaSync('tlt|' + SECRET + '|' + dc + '|' + days).slice(0, 8).toUpperCase();
      if (mac !== m[2]) { msg.textContent = 'Mã không đúng hoặc không dành cho máy này.'; return; }
      const exp = EPOCH + (days + 1) * DAY;
      if (Date.now() >= exp) { msg.textContent = 'Mã này đã hết hạn.'; return; }
      const o = rd(); o.exp = exp; o.tamper = false; o.seen = Date.now(); o.rid = o.rid || raw;
      wr(o);
      syncIdb(o);
      location.reload();
    };
  }

  const showLock = () => {
    if (document.readyState === 'loading') window.addEventListener('DOMContentLoaded', lock);
    else lock();
  };

  const { res, obj } = status();
  window.__license = res;
  if (!res.ok) {
    window.__locked = true;
    showLock();
  }
  syncIdb(obj, (merged) => {
    const r2 = evalObj(merged, true);
    window.__license = r2;
    if (!r2.ok && !window.__locked) {
      window.__locked = true;
      showLock();
    }
  });
})();
