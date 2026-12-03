/* 網址轉 QR Code — app logic
 * Depends on js/vendor/qrcode.js (qrcode-generator by Kazuhiko Arase, MIT).
 */
(function () {
  'use strict';

  var $ = function (id) { return document.getElementById(id); };

  var form = $('qr-form');
  var input = $('url-input');
  var errorEl = $('url-error');
  var resetBtn = $('reset-btn');
  var viewfinder = $('viewfinder');
  var slot = $('qr-slot');
  var meta = $('result-meta');
  var link = $('encoded-link');
  var statusEl = $('status');
  var pngBtn = $('dl-png');
  var svgBtn = $('dl-svg');
  var copyBtn = $('copy-img');
  var shareBtn = $('share-img');
  var eclHint = $('ecl-hint');

  var QUIET_ZONE = 4;          // modules of white border required by the QR spec
  var DARK = '#000000';
  var LIGHT = '#FFFFFF';
  var ALLOWED_PROTOCOLS = ['http:', 'https:', 'ftp:', 'mailto:', 'tel:'];
  var ECL_HINTS = {
    L: '低：約 7% 損毀仍可讀取，圖案最簡單。',
    M: '中：約 15% 損毀仍可讀取，一般用途建議使用。',
    Q: '較高：約 25% 損毀仍可讀取，適合戶外或容易弄髒的地方。',
    H: '高：約 30% 損毀仍可讀取，適合印刷或之後要加 Logo。'
  };

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var narrowScreen = window.matchMedia('(max-width: 879px)');

  // { href, display, qr }
  var current = null;
  var statusTimer = null;

  /* ---------- Storage (optional, may be blocked) ---------- */

  var store = {
    get: function (key, fallback) {
      try {
        var v = window.localStorage.getItem(key);
        return v === null ? fallback : v;
      } catch (e) { return fallback; }
    },
    set: function (key, value) {
      try { window.localStorage.setItem(key, value); } catch (e) { /* ignore */ }
    }
  };

  /* ---------- Settings ---------- */

  function radioValue(name) {
    var el = form.querySelector('input[name="' + name + '"]:checked');
    return el ? el.value : null;
  }

  function setRadio(name, value) {
    var el = form.querySelector('input[name="' + name + '"][value="' + value + '"]');
    if (el) el.checked = true;
  }

  function getSize() { return parseInt(radioValue('size'), 10) || 1024; }
  function getEcl() { return radioValue('ecl') || 'M'; }

  function updateEclHint() { eclHint.textContent = ECL_HINTS[getEcl()]; }

  /* ---------- URL validation ---------- */

  function normalize(raw) {
    var s = raw.trim();
    if (!s) return { error: '請先輸入網址。' };
    if (/\s/.test(s)) return { error: '網址中間有空白，請刪除空白後再轉換。' };

    var candidate = s;
    var hasScheme = /^[a-z][a-z0-9+.\-]*:\/\//i.test(s);
    var isSpecial = /^(mailto|tel):/i.test(s);
    if (!hasScheme && !isSpecial) {
      candidate = 'https://' + s.replace(/^\/+/, '');
    }

    var url;
    try {
      url = new URL(candidate);
    } catch (e) {
      return { error: '這不是有效的網址，請檢查是否打錯字。' };
    }

    if (ALLOWED_PROTOCOLS.indexOf(url.protocol) === -1) {
      return { error: '不支援這種網址，請使用 http:// 或 https:// 開頭的網址。' };
    }

    if (url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'ftp:') {
      var host = url.hostname;
      var hostOk = host === 'localhost' || host.indexOf('.') > 0 || host.charAt(0) === '[';
      if (!hostOk) return { error: '網址缺少網域，例如 example.com。' };
    }

    var display = url.href;
    try { display = decodeURI(url.href); } catch (e) { /* keep encoded */ }

    return { href: url.href, display: display };
  }

  /* ---------- QR building ---------- */

  function buildQR(text, ecl) {
    qrcode.stringToBytes = qrcode.stringToBytesFuncs['UTF-8'];
    var qr = qrcode(0, ecl);      // 0 = pick the smallest version that fits
    qr.addData(text, 'Byte');
    qr.make();                    // throws when the data is too long
    return qr;
  }

  function svgMarkup(qr, pixelSize) {
    var n = qr.getModuleCount();
    var total = n + QUIET_ZONE * 2;
    var d = '';
    for (var r = 0; r < n; r++) {
      var c = 0;
      while (c < n) {
        if (!qr.isDark(r, c)) { c++; continue; }
        var start = c;
        while (c < n && qr.isDark(r, c)) c++;
        var len = c - start;
        d += 'M' + (start + QUIET_ZONE) + ' ' + (r + QUIET_ZONE) + 'h' + len + 'v1h-' + len + 'z';
      }
    }
    var sizeAttr = pixelSize ? ' width="' + pixelSize + '" height="' + pixelSize + '"' : '';
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + total + ' ' + total + '"' +
      sizeAttr + ' shape-rendering="crispEdges">' +
      '<rect width="' + total + '" height="' + total + '" fill="' + LIGHT + '"/>' +
      '<path d="' + d + '" fill="' + DARK + '"/></svg>';
  }

  function toCanvas(qr, size) {
    var n = qr.getModuleCount();
    var total = n + QUIET_ZONE * 2;
    var cell = size / total;
    var canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext('2d');
    ctx.fillStyle = LIGHT;
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = DARK;
    for (var r = 0; r < n; r++) {
      var y0 = Math.round((r + QUIET_ZONE) * cell);
      var y1 = Math.round((r + QUIET_ZONE + 1) * cell);
      for (var c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        var x0 = Math.round((c + QUIET_ZONE) * cell);
        var x1 = Math.round((c + QUIET_ZONE + 1) * cell);
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
    }
    return canvas;
  }

  function canvasToBlob(canvas) {
    return new Promise(function (resolve, reject) {
      canvas.toBlob(function (blob) {
        if (blob) resolve(blob); else reject(new Error('toBlob failed'));
      }, 'image/png');
    });
  }

  function pngBlob() { return canvasToBlob(toCanvas(current.qr, getSize())); }

  /* ---------- UI helpers ---------- */

  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
    input.setAttribute('aria-invalid', 'true');
  }

  function clearError() {
    errorEl.textContent = '';
    errorEl.hidden = true;
    input.removeAttribute('aria-invalid');
  }

  function setStatus(message, sticky) {
    window.clearTimeout(statusTimer);
    statusEl.textContent = message;
    if (message && !sticky) {
      statusTimer = window.setTimeout(function () { statusEl.textContent = ''; }, 4000);
    }
  }

  function syncResetBtn() {
    resetBtn.disabled = !input.value && !current;
  }

  function fileBase() {
    var host = 'link';
    try {
      var u = new URL(current.href);
      host = u.hostname || u.protocol.replace(':', '');
    } catch (e) { /* keep default */ }
    host = host.replace(/^www\./, '').replace(/[^a-z0-9.\-]/gi, '-').slice(0, 40);
    return 'qrcode-' + (host || 'link');
  }

  function download(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  }

  function updateQuery(href) {
    if (!window.history || !window.history.replaceState) return;
    var next = href ? '?url=' + encodeURIComponent(href) : window.location.pathname;
    try { window.history.replaceState(null, '', next); } catch (e) { /* ignore */ }
  }

  function playScan() {
    viewfinder.classList.remove('is-scanning');
    void viewfinder.offsetWidth;  // restart the CSS animation
    viewfinder.classList.add('is-scanning');
  }

  /* ---------- Core actions ---------- */

  function render() {
    slot.innerHTML = svgMarkup(current.qr);
    slot.setAttribute('role', 'img');
    slot.setAttribute('aria-label', 'QR Code，內容為 ' + current.display);
    link.href = current.href;
    link.textContent = current.display;
    meta.hidden = false;
    viewfinder.dataset.state = 'ready';
    viewfinder.classList.remove('is-stale');
    playScan();
    syncResetBtn();
  }

  function convert(options) {
    var opts = options || {};
    var result = normalize(input.value);
    if (result.error) {
      showError(result.error);
      input.focus();
      return false;
    }
    clearError();

    var qr;
    try {
      qr = buildQR(result.href, getEcl());
    } catch (e) {
      showError('網址太長，放不進 QR Code。請改用短網址，或在「進階設定」把容錯等級調低。');
      return false;
    }

    current = { href: result.href, display: result.display, qr: qr };
    render();
    setStatus('已轉換完成。');
    updateQuery(result.href);

    if (opts.scroll !== false && narrowScreen.matches) {
      input.blur();  // close the on-screen keyboard so the code is visible
      viewfinder.scrollIntoView({ behavior: reduceMotion.matches ? 'auto' : 'smooth', block: 'center' });
    }
    return true;
  }

  function reset() {
    input.value = '';
    current = null;
    slot.innerHTML = '';
    slot.removeAttribute('role');
    slot.removeAttribute('aria-label');
    link.removeAttribute('href');
    link.textContent = '';
    meta.hidden = true;
    viewfinder.dataset.state = 'empty';
    viewfinder.classList.remove('is-stale', 'is-scanning');
    clearError();
    setStatus('');
    updateQuery(null);
    syncResetBtn();
    input.focus();
    if (narrowScreen.matches) {
      window.scrollTo({ top: 0, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    }
  }

  /* ---------- Events ---------- */

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    convert();
  });

  resetBtn.addEventListener('click', reset);

  function refreshStale() {
    if (!current) return false;
    var r = normalize(input.value);
    var stale = Boolean(r.error) || r.href !== current.href;
    viewfinder.classList.toggle('is-stale', stale);
    if (stale) setStatus('網址已修改，按「轉換」產生新的 QR Code。', true);
    return stale;
  }

  input.addEventListener('input', function () {
    if (!errorEl.hidden) clearError();
    syncResetBtn();
    if (current && !refreshStale()) setStatus('');
  });

  form.querySelectorAll('input[name="size"]').forEach(function (el) {
    el.addEventListener('change', function () { store.set('qr.size', String(getSize())); });
  });

  form.querySelectorAll('input[name="ecl"]').forEach(function (el) {
    el.addEventListener('change', function () {
      store.set('qr.ecl', getEcl());
      updateEclHint();
      if (!current) return;
      try {
        current.qr = buildQR(current.href, getEcl());
        render();
        if (!refreshStale()) setStatus('已套用新的容錯等級。');
      } catch (err) {
        showError('網址太長，這個容錯等級放不下。請選擇較低的容錯等級。');
      }
    });
  });

  pngBtn.addEventListener('click', function () {
    if (!current) return;
    pngBlob().then(function (blob) {
      download(blob, fileBase() + '.png');
      setStatus('已下載 PNG（' + getSize() + ' × ' + getSize() + ' px）。');
    }).catch(function () {
      setStatus('PNG 下載失敗，請改用「下載 SVG」。');
    });
  });

  svgBtn.addEventListener('click', function () {
    if (!current) return;
    var size = getSize();
    var blob = new Blob([svgMarkup(current.qr, size)], { type: 'image/svg+xml' });
    download(blob, fileBase() + '.svg');
    setStatus('已下載 SVG。');
  });

  var canCopyImage = Boolean(navigator.clipboard && navigator.clipboard.write && window.ClipboardItem);
  if (canCopyImage) {
    copyBtn.hidden = false;
    copyBtn.addEventListener('click', function () {
      if (!current) return;
      try {
        // Pass the promise directly so Safari keeps the user gesture.
        var item = new ClipboardItem({ 'image/png': pngBlob() });
        navigator.clipboard.write([item]).then(function () {
          setStatus('已複製圖片，可以直接貼上。');
        }).catch(function () {
          setStatus('無法複製圖片，請改用「下載 PNG」。');
        });
      } catch (err) {
        setStatus('無法複製圖片，請改用「下載 PNG」。');
      }
    });
  }

  var canShareFiles = false;
  try {
    canShareFiles = Boolean(navigator.share && navigator.canShare &&
      navigator.canShare({ files: [new File([''], 'qrcode.png', { type: 'image/png' })] }));
  } catch (e) { canShareFiles = false; }

  if (canShareFiles) {
    shareBtn.hidden = false;
    shareBtn.addEventListener('click', function () {
      if (!current) return;
      var href = current.href;
      pngBlob().then(function (blob) {
        var file = new File([blob], fileBase() + '.png', { type: 'image/png' });
        return navigator.share({ files: [file], title: 'QR Code', text: href });
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        setStatus('無法分享，請改用「下載 PNG」。');
      });
    });
  }

  /* ---------- Init ---------- */

  setRadio('size', store.get('qr.size', '1024'));
  setRadio('ecl', store.get('qr.ecl', 'M'));
  updateEclHint();

  var preset = new URLSearchParams(window.location.search).get('url');
  if (preset) {
    input.value = preset;
    convert({ scroll: false });
  }
  syncResetBtn();
})();
