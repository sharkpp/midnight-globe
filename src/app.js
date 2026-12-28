// MIDNIGHT GLOBE main app: corrected clock, rotating dotted globe,
// per-timezone midnight countdown, focus + celebration effects, settings.
(function () {
  'use strict';
  var TC = window.TimeCore;
  var CITIES = window.CITIES;

  // ---------- settings ----------
  var DEFAULTS = {
    uiMode: 'full', accent: 'cyan', showList: true, listSort: 'soon',
    language: 'ja', showNext: true, resumeDelaySec: 8, zoomScale: 1,
    seconds: true, hour12: false, cityEn: false,
    rotationSpeed: 1.6, tilt: 16, graticule: true, terminator: true,
    autoFocus: true, focusLeadSec: 120,
    callouts: true, calloutDensity: 'all', calloutGrouping: 'group',
    calloutPlacement: 'around',
    countdownSec: 10, effects: 'max', sound: true,
    bgm: true, tickSound: true, beepPattern: 'classic', chimePattern: 'classic',
    intro: true, uiFade: true,
    syncIntervalSec: 60
  };
  var settings = Object.assign({}, DEFAULTS);
  try {
    var saved = JSON.parse(localStorage.getItem('midnight-globe-settings-v1') || '{}');
    Object.keys(DEFAULTS).forEach(function (k) { if (k in saved) settings[k] = saved[k]; });
    // One-time migration: sound on + max effects became the defaults.
    if (Object.keys(saved).length && !saved._defaultsV2) {
      settings.sound = true;
      settings.effects = 'max';
      saved._defaultsV2 = true;
      try {
        localStorage.setItem('midnight-globe-settings-v1',
          JSON.stringify(Object.assign({}, settings, { _defaultsV2: true })));
      } catch (e) {}
    }
  } catch (e) { /* private mode etc. */ }
  var params = new URLSearchParams(location.search);
  if (['full', 'button', 'hidden'].indexOf(params.get('ui')) >= 0) settings.uiMode = params.get('ui');
  if (['ja', 'en'].indexOf(params.get('lang')) >= 0) settings.language = params.get('lang');

  function saveSettings() {
    // Keep _defaultsV2 in every save: without it the one-time migration
    // above would run again on the next load and force sound on / max
    // effects back over the user's later choices.
    try {
      localStorage.setItem('midnight-globe-settings-v1',
        JSON.stringify(Object.assign({}, settings, { _defaultsV2: true })));
    } catch (e) {}
  }

  // ---------- i18n (ja / en) ----------
  // Static template text is translated by exact-match lookup of the
  // Japanese source string; dynamic strings use t(ja, en) at the call site.
  function t(ja, en) { return settings.language === 'en' ? en : ja; }
  var EN_TEXT = {
    '世界の0時カウントダウン': 'Countdown to midnight around the world',
    '時刻同期中…': 'Syncing time…',
    'デモ表示中（実際の時刻ではありません）': 'Demo mode (not the real time)',
    '解除': 'Exit',
    '表示': 'Display',
    '言語 / Language': 'Language / 言語',
    'UIモード': 'UI mode',
    'フル表示': 'Full',
    'ボタンのみ': 'Button only',
    '非表示（右下隅に寄せるとボタン表示）': 'Hidden (button appears at bottom-right corner)',
    'アクセントカラー': 'Accent color',
    'シアン': 'Cyan', 'マゼンタ': 'Magenta', 'グリーン': 'Green', 'アンバー': 'Amber',
    'タイムゾーン一覧を表示': 'Show time zone list',
    '一覧の並び順': 'List order',
    '0時が近い順': 'Soonest midnight first',
    'UTCオフセット順': 'By UTC offset',
    '秒を表示': 'Show seconds',
    '12時間表示': '12-hour clock',
    '都市名を英語で表示': 'City names in English',
    '地球': 'Globe',
    '回転速度': 'Rotation speed',
    '傾き': 'Tilt',
    '地球の縮尺': 'Globe scale',
    '自動回転に戻るまで': 'Resume auto-rotation after',
    '3秒': '3 sec', '8秒': '8 sec', '15秒': '15 sec', '30秒': '30 sec',
    '1分': '1 min', '戻らない': 'Never',
    '緯度経度線を表示': 'Show graticule',
    '昼夜の境目（太陽方向）を表示': 'Show day/night terminator',
    '引出線ラベルで時刻を表示': 'Show leader-line time labels',
    '引出線のまとめ方': 'Leader-line grouping',
    '同じ時刻でまとめる': 'Group by same time',
    'まとめない（地域ごと）': 'Ungrouped (per region)',
    '引出線ラベルの配置': 'Leader-line placement',
    '地球の周囲': 'Around the globe',
    '地球に重ねる': 'Overlaid on the globe',
    '引出線ラベルの密度': 'Leader-line density',
    'すべての時間帯': 'All time zones',
    '1時間刻みのみ': 'Hourly only',
    '3時間刻みのみ': 'Every 3 hours only',
    '0時が近づいたら地球を向ける': 'Turn globe toward approaching midnight',
    'フォーカス開始（0時の何秒前）': 'Focus starts (seconds before midnight)',
    '30秒前': '30 sec before', '1分前': '1 min before', '2分前': '2 min before',
    '5分前': '5 min before', '10分前': '10 min before',
    'カウントダウン・演出': 'Countdown & effects',
    '大カウントダウン開始（秒前）': 'Big countdown starts (seconds before)',
    '5秒': '5 sec', '10秒': '10 sec',
    '演出の強さ': 'Effect intensity',
    '控えめ': 'Subtle', '通常': 'Normal', '最大': 'Maximum',
    'カウントダウン音・チャイム': 'Countdown beeps & chime',
    'BGM': 'BGM',
    '秒針音（1秒ごとの音）': 'Second tick (every second)',
    'カウントダウン音のパターン': 'Countdown beep pattern',
    'チャイムのパターン': 'Chime pattern',
    'クラシック': 'Classic', 'ソフト': 'Soft', 'ベル': 'Bell',
    'デジタル': 'Digital',
    '起動時の演出': 'Startup animation',
    'ラベル・UIのフェード': 'Fade labels & UI in/out',
    '時刻補正': 'Time correction',
    '外部APIとの再同期': 'Re-sync with external API',
    '最初だけ': 'Once at startup',
    '30秒ごと': 'Every 30 sec', '1分ごと': 'Every minute', '5分ごと': 'Every 5 min',
    '未同期': 'Not synced yet',
    '今すぐ再同期': 'Re-sync now',
    '演出テスト（デモ）': 'Effect test (demo)',
    '次の0時の12秒前へジャンプ': 'Jump to 12 sec before next midnight',
    '新年の12秒前へジャンプ': 'Jump to 12 sec before New Year',
    '表示時刻だけをずらすデモです。実際の時計には影響しません。':
      'Demo that only shifts the displayed time. Your real clock is unaffected.',
    '設定を初期化': 'Reset settings',
    'リセット': 'Reset',
    'バージョン一覧': 'All versions',
    '設定は自動で保存されます（localStorage）': 'Settings are saved automatically (localStorage)',
    'URLパラメータ:': 'URL parameters:',
    'で起動時のUIモードを指定できます（サイネージ用）。':
      'sets the startup UI mode (for signage). ?lang=en starts in English.'
  };
  var EN_ATTR = {
    '回転する地球': 'Rotating globe',
    '地球の拡大縮小': 'Globe zoom',
    '拡大': 'Zoom in', '縮小': 'Zoom out',
    '縮尺をリセット': 'Reset scale',
    '拡大 (+)': 'Zoom in (+)', '縮小 (-)': 'Zoom out (-)',
    '縮尺リセット (0)': 'Reset scale (0)',
    'NEXT MIDNIGHT表示切替 (N)': 'Toggle NEXT MIDNIGHT (N)',
    '全画面表示切替': 'Toggle fullscreen',
    '全画面表示切替 (F)': 'Toggle fullscreen (F)',
    '前のタイムゾーンへ': 'Previous time zone',
    '次のタイムゾーンへ': 'Next time zone',
    '前のタイムゾーンへ (←)': 'Previous time zone (←)',
    '次のタイムゾーンへ (→)': 'Next time zone (→)',
    '設定を開く': 'Open settings', '設定 (S)': 'Settings (S)',
    '設定': 'Settings', '設定を閉じる': 'Close settings'
  };
  var i18nOriginals = null;
  function applyLanguage() {
    document.documentElement.lang = settings.language;
    if (!i18nOriginals) {
      i18nOriginals = { text: [], attr: [] };
      var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      var node;
      while ((node = walker.nextNode())) {
        var parent = node.parentElement;
        if (!parent || parent.closest('script, style')) continue;
        if (node.nodeValue.trim()) i18nOriginals.text.push([node, node.nodeValue]);
      }
      document.querySelectorAll('[title], [aria-label]').forEach(function (el) {
        ['title', 'aria-label'].forEach(function (name) {
          if (el.hasAttribute(name)) i18nOriginals.attr.push([el, name, el.getAttribute(name)]);
        });
      });
    }
    var en = settings.language === 'en';
    i18nOriginals.text.forEach(function (entry) {
      var original = entry[1];
      var key = original.trim();
      entry[0].nodeValue = en && EN_TEXT[key]
        ? original.replace(key, EN_TEXT[key]) : original;
    });
    i18nOriginals.attr.forEach(function (entry) {
      entry[0].setAttribute(entry[1],
        en && EN_ATTR[entry[2]] ? EN_ATTR[entry[2]] : entry[2]);
    });
  }

  // Virtual performance clock, only used by the intro-video recorder
  // (MG_RECORD builds) to step frames deterministically at 30fps.
  var recordPerf = null;
  function perfNowMs() {
    return recordPerf != null ? recordPerf : performance.now();
  }

  // ---------- corrected clock ----------
  // correctionMs is added to Date.now(). Between syncs we ride on
  // performance.now() so system clock jumps do not disturb the countdown.
  var clock = {
    correctionMs: 0, synced: false, source: null, rttMs: null,
    lastSyncAt: null, basePerf: perfNowMs(), baseCorrected: Date.now(),
    syncing: false
  };
  function correctedNow() {
    return clock.baseCorrected + (perfNowMs() - clock.basePerf);
  }
  var demoShiftMs = 0;
  var recordShiftMs = 0; // intro-video recording only (MG_RECORD builds)
  function displayNow() { return correctedNow() + demoShiftMs + recordShiftMs; }

  var SYNC_SOURCES = [
    {
      name: 'timeapi.io',
      url: 'https://timeapi.io/api/Time/current/zone?timeZone=UTC',
      parse: function (text) {
        var j = JSON.parse(text);
        // dateTime looks like 2026-12-12T12:00:00.1234567 (UTC, no suffix)
        var ms = Date.parse(j.dateTime + 'Z');
        return isNaN(ms) ? null : ms;
      }
    },
    {
      name: 'worldtimeapi.org',
      url: 'https://worldtimeapi.org/api/timezone/Etc/UTC',
      parse: function (text) {
        var j = JSON.parse(text);
        var ms = Date.parse(j.datetime); // includes microseconds + offset
        return isNaN(ms) ? null : ms;
      }
    },
    {
      // Last resort: ts has only second precision, so estimate the
      // midpoint of that second (error up to +-500ms).
      name: 'Cloudflare',
      url: 'https://www.cloudflare.com/cdn-cgi/trace',
      parse: function (text) {
        var m = text.match(/^ts=([0-9.]+)$/m);
        return m ? Number(m[1]) * 1000 + 500 : null;
      }
    }
  ];

  function fetchWithTimeout(url, ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, ms);
    return fetch(url, { signal: ctrl.signal, cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
      .finally(function () { clearTimeout(timer); });
  }

  function syncClock() {
    if (recordPerf != null) return Promise.resolve(false); // recording
    if (clock.syncing) return Promise.resolve(false);
    clock.syncing = true;
    var chain = Promise.reject(new Error('start'));
    SYNC_SOURCES.forEach(function (src) {
      chain = chain.catch(function () {
        var sentAt = Date.now();
        return fetchWithTimeout(src.url, 4500).then(function (text) {
          var receivedAt = Date.now();
          var serverMs = src.parse(text);
          if (serverMs == null || Math.abs(serverMs - receivedAt) > 86400000) {
            throw new Error('implausible sample');
          }
          return { src: src, serverMs: serverMs, sentAt: sentAt, receivedAt: receivedAt };
        });
      });
    });
    return chain.then(function (sample) {
      var correction = TC.correctionFromSample(sample.serverMs, sample.sentAt, sample.receivedAt);
      // Rebase the monotonic clock; keep demo shift untouched.
      clock.baseCorrected = Date.now() + correction;
      clock.basePerf = perfNowMs();
      clock.correctionMs = correction;
      clock.synced = true;
      clock.source = sample.src.name;
      clock.rttMs = sample.receivedAt - sample.sentAt;
      clock.lastSyncAt = new Date();
      clock.syncing = false;
      renderSyncStatus();
      return true;
    }).catch(function () {
      clock.syncing = false;
      renderSyncStatus();
      return false;
    });
  }

  var syncTimer = null;
  function scheduleSync() {
    if (syncTimer) clearInterval(syncTimer);
    syncTimer = null;
    if (settings.syncIntervalSec > 0) {
      syncTimer = setInterval(syncClock, settings.syncIntervalSec * 1000);
    }
  }

  // ---------- DOM ----------
  function $(id) { return document.getElementById(id); }
  var els = {
    globe: $('globe'), fx: $('fx'), flash: $('flash'),
    utcClock: $('utc-clock'), syncStatus: $('sync-status'), syncDetail: $('sync-detail'),
    nextOffset: $('next-offset'), nextCountdown: $('next-countdown'),
    nextDate: $('next-date'), nextCities: $('next-cities'), nextAfter: $('next-after'),
    tzPanel: $('tz-panel'), tzList: $('tz-list'), tzCount: $('tz-count'),
    localClock: $('local-clock'), focusStatus: $('focus-status'),
    countdown: $('countdown-overlay'), countdownNumber: $('countdown-number'),
    countdownLabel: $('countdown-label'), countdownCities: $('countdown-cities'),
    celebration: $('celebration'), celebrationTitle: $('celebration-title'),
    celebrationSub: $('celebration-sub'), celebrationCities: $('celebration-cities'),
    demoBanner: $('demo-banner'), settings: $('settings'), settingsButton: $('settings-button'),
    zoomValue: $('zoom-value'), hint: $('control-hint'),
    nextPanel: $('next-panel'), nextToggle: $('next-toggle'), tzToast: $('tz-toast')
  };

  function cityName(city) {
    return (settings.language === 'en' || settings.cityEn) ? city.en : city.name;
  }
  function cityJoin(names) {
    return names.join(settings.language === 'en' ? ', ' : '・');
  }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderSyncStatus() {
    if (clock.synced) {
      var sign = clock.correctionMs >= 0 ? '+' : '';
      els.syncStatus.textContent = '✓ ' + clock.source +
        t(' 同期済み（補正 ', ' synced (correction ') + sign +
        Math.round(clock.correctionMs) + 'ms' + t('）', ')');
      els.syncStatus.className = 'sync-status ok';
      els.syncDetail.textContent =
        t('ソース: ', 'Source: ') + clock.source + ' / RTT ' + clock.rttMs +
        t('ms（誤差目安 ±', 'ms (error ~±') +
        Math.round(clock.rttMs / 2) + 'ms' + t('）\n補正量: ', ')\nCorrection: ') +
        sign + Math.round(clock.correctionMs) +
        t('ms / 最終同期 ', 'ms / last sync ') +
        clock.lastSyncAt.toLocaleTimeString(t('ja-JP', 'en-US'));
    } else {
      els.syncStatus.textContent = t('⚠ 外部API未接続 — PC時刻を使用中',
        '⚠ Time API unreachable — using PC clock');
      els.syncStatus.className = 'sync-status warn';
      els.syncDetail.textContent = t('外部APIに接続できていないため、PCの時刻をそのまま使っています。',
        'The external time API is unreachable, so the PC clock is used as-is.');
    }
  }

  // ---------- land dots ----------
  var landDots = [];
  (function decodeLand() {
    var g = window.LAND_GRID;
    g.rows.forEach(function (b64, r) {
      var bin = atob(b64);
      var lat = g.latTop - r * g.step;
      for (var c = 0; c < g.cols; c++) {
        if (bin.charCodeAt(c >> 3) & (1 << (c % 8))) {
          var lonDeg = -180 + c * g.step;
          landDots.push({
            lat: lat, lon: lonDeg,
            sinLat: Math.sin(lat * Math.PI / 180),
            cosLat: Math.cos(lat * Math.PI / 180),
            sinLon: Math.sin(lonDeg * Math.PI / 180),
            cosLon: Math.cos(lonDeg * Math.PI / 180)
          });
        }
      }
    });
  })();

  // ---------- globe rendering ----------
  var gtx = els.globe.getContext('2d');
  var ftx = els.fx.getContext('2d');
  var view = { w: 0, h: 0, cx: 0, cy: 0, radius: 0, dpr: 1 };
  var centerLon = 139.7; // start looking at Japan
  // Startup intro: small spinning globe grows to normal size, then
  // labels and UI fade in. Runs on page open (navigation), not on a
  // plain reload; a super-reload / cache-clear + open counts as
  // navigation. Toggleable in settings.
  var introStartPerf = null;
  var introScale = 1;
  var introLonOffset = 0;
  var introUiAlpha = 1;
  var calloutAlpha = 1;
  function introWanted() {
    if (!settings.intro) return false;
    try {
      var nav = performance.getEntriesByType('navigation')[0];
      if (nav && nav.type === 'reload') return false;
    } catch (e) {}
    return true;
  }
  function updateIntro(perfNow) {
    if (introStartPerf == null) { introScale = 1; introLonOffset = 0; introUiAlpha = 1; return; }
    var t = (perfNow - introStartPerf) / 2400;
    if (t >= 1) {
      introStartPerf = null;
      introScale = 1; introLonOffset = 0; introUiAlpha = 1;
      document.body.style.setProperty('--intro-opacity', '1');
      return;
    }
    var grow = Math.min(1, t / 0.72);
    var ease = 1 - Math.pow(1 - grow, 3);
    introScale = 0.30 + 0.70 * ease;
    introLonOffset = -150 * (1 - ease);
    var fade = Math.max(0, Math.min(1, (t - 0.52) / 0.42));
    introUiAlpha = fade * fade * (3 - 2 * fade);
    document.body.style.setProperty('--intro-opacity', String(introUiAlpha));
  }
  var centerLat = settings.tilt;
  var zoom = 1;
  var manualZoom = 1;
  var dragging = false;
  var dragLastX = 0, dragLastY = 0, dragLastT = 0;
  var spinVelLon = 0, spinVelLat = 0; // deg/sec, for inertia after a drag
  var manualUntilPerf = 0; // auto rotation/focus paused until this time
  var lastCalloutBoxes = []; // hit boxes from the latest frame, for dblclick focus
  // Primary pointer decides: a touch-capable PC (mouse primary) stays in
  // PC mode even though maxTouchPoints > 0; phones/tablets are coarse.
  var coarsePointer = window.matchMedia('(pointer: coarse)');
  var isTouchDevice = coarsePointer.matches;

  function resize() {
    view.dpr = Math.min(window.devicePixelRatio || 1, 2);
    view.w = window.innerWidth; view.h = window.innerHeight;
    [els.globe, els.fx].forEach(function (cv) {
      cv.width = view.w * view.dpr; cv.height = view.h * view.dpr;
    });
    gtx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ftx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    var portrait = view.h >= view.w;
    document.body.dataset.orientation = portrait ? 'portrait' : 'landscape';
    if (portrait) {
      // Globe up top; the next-midnight panel sits at the bottom.
      var smallP = view.w <= 760;
      view.cx = view.w / 2; view.cy = view.h * (smallP ? 0.37 : 0.40);
      view.radius = smallP
        ? Math.min(view.w * 0.37, view.h * 0.255)
        : Math.min(view.w * 0.40, view.h * 0.29);
    } else if (view.h <= 560) {
      // Phone landscape: panel on the left, globe shifted right.
      view.cx = view.w * 0.60; view.cy = view.h * 0.52;
      view.radius = view.h * 0.335;
    } else {
      // Panels on the left/right, globe centered.
      view.cx = view.w / 2; view.cy = view.h / 2;
      view.radius = Math.min(view.w, view.h) * 0.365;
    }
  }
  window.addEventListener('resize', resize);
  resize();

  function accentColor() {
    return getComputedStyle(document.body).getPropertyValue('--accent').trim() || '#22d3ee';
  }
  var ACCENT_RGB = {
    cyan: [34, 211, 238], magenta: [240, 171, 252],
    green: [74, 222, 128], amber: [251, 191, 36]
  };
  function rgba(rgb, a) { return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + a + ')'; }

  var DEG = Math.PI / 180;
  // Orthographic projection. Returns null for the far side.
  function project(lat, lon) {
    var phi = lat * DEG, lam = (lon - centerLon - introLonOffset) * DEG;
    var phi0 = centerLat * DEG;
    var cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
    if (cosc < 0.02) return null;
    var r = view.radius * zoom * manualZoom * introScale;
    return {
      x: view.cx + r * Math.cos(phi) * Math.sin(lam),
      y: view.cy - r * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam)),
      depth: cosc
    };
  }

  function drawGlobe(nowMs, focusGroup, focusStrength, groups) {
    var rgb = ACCENT_RGB[settings.accent] || ACCENT_RGB.cyan;
    var r = view.radius * zoom * manualZoom * introScale;
    gtx.clearRect(0, 0, view.w, view.h);

    // starfield (deterministic pseudo-random)
    gtx.fillStyle = 'rgba(180,220,255,0.5)';
    for (var i = 0; i < 130; i++) {
      var sx = ((i * 7919) % 1000) / 1000 * view.w;
      var sy = ((i * 104729) % 1000) / 1000 * view.h;
      var tw = 0.25 + 0.55 * Math.abs(Math.sin(nowMs / 1400 + i));
      gtx.globalAlpha = tw * 0.6;
      gtx.fillRect(sx, sy, 1.4, 1.4);
    }
    gtx.globalAlpha = 1;

    // atmosphere + ocean disc (gradients cached: recreating them and
    // repainting big discs every frame is a major frame cost)
    var gradKey = [Math.round(view.cx), Math.round(view.cy), Math.round(r),
      settings.accent].join('|');
    if (drawGlobe._gradKey !== gradKey) {
      drawGlobe._gradKey = gradKey;
      var glow = gtx.createRadialGradient(view.cx, view.cy, r * 0.92, view.cx, view.cy, r * 1.22);
      glow.addColorStop(0, rgba(rgb, 0.20));
      glow.addColorStop(0.55, rgba(rgb, 0.07));
      glow.addColorStop(1, rgba(rgb, 0));
      drawGlobe._glow = glow;
      var ocean = gtx.createRadialGradient(
        view.cx - r * 0.35, view.cy - r * 0.4, r * 0.1, view.cx, view.cy, r);
      ocean.addColorStop(0, 'rgba(14,52,96,0.92)');
      ocean.addColorStop(0.7, 'rgba(6,28,58,0.94)');
      ocean.addColorStop(1, 'rgba(2,12,30,0.97)');
      drawGlobe._ocean = ocean;
    }
    gtx.fillStyle = drawGlobe._glow;
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r * 1.22, 0, Math.PI * 2); gtx.fill();
    gtx.fillStyle = drawGlobe._ocean;
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r, 0, Math.PI * 2); gtx.fill();

    gtx.save();
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r, 0, Math.PI * 2); gtx.clip();

    // graticule (precomputed trig, inline projection)
    if (settings.graticule) {
      if (!drawGlobe._grat) {
        var grat = { lats: [], lons: [] };
        for (var glat = -60; glat <= 75; glat += 15) {
          grat.lats.push({ sin: Math.sin(glat * DEG), cos: Math.cos(glat * DEG) });
        }
        for (var glon = -180; glon < 180; glon += 15) {
          grat.lons.push({ sin: Math.sin(glon * DEG), cos: Math.cos(glon * DEG) });
        }
        grat.steps = [];
        for (var gs = -180; gs <= 180; gs += 4) {
          grat.steps.push({ deg: gs, sin: Math.sin(gs * DEG), cos: Math.cos(gs * DEG) });
        }
        drawGlobe._grat = grat;
      }
      var grat2 = drawGlobe._grat;
      var gPhi0 = centerLat * DEG;
      var gSinPhi0 = Math.sin(gPhi0), gCosPhi0 = Math.cos(gPhi0);
      var gCL = (centerLon + introLonOffset) * DEG;
      var gCosCL = Math.cos(gCL), gSinCL = Math.sin(gCL);
      gtx.strokeStyle = rgba(rgb, 0.13);
      gtx.lineWidth = 1;
      gtx.beginPath();
      grat2.lats.forEach(function (la) {
        var started = false;
        grat2.steps.forEach(function (st) {
          var cosLam = st.cos * gCosCL + st.sin * gSinCL;
          var cosc = gSinPhi0 * la.sin + gCosPhi0 * la.cos * cosLam;
          if (cosc < 0.02) { started = false; return; }
          var sinLam = st.sin * gCosCL - st.cos * gSinCL;
          var x = view.cx + r * la.cos * sinLam;
          var y = view.cy - r * (gCosPhi0 * la.sin - gSinPhi0 * la.cos * cosLam);
          if (!started) { gtx.moveTo(x, y); started = true; } else gtx.lineTo(x, y);
        });
      });
      grat2.lons.forEach(function (lo) {
        var cosLam = lo.cos * gCosCL + lo.sin * gSinCL;
        var sinLam = lo.sin * gCosCL - lo.cos * gSinCL;
        var started = false;
        for (var laDeg = -84; laDeg <= 84; laDeg += 4) {
          var laRad = laDeg * DEG;
          var sinLa = Math.sin(laRad), cosLa = Math.cos(laRad);
          var cosc = gSinPhi0 * sinLa + gCosPhi0 * cosLa * cosLam;
          if (cosc < 0.02) { started = false; continue; }
          var x = view.cx + r * cosLa * sinLam;
          var y = view.cy - r * (gCosPhi0 * sinLa - gSinPhi0 * cosLa * cosLam);
          if (!started) { gtx.moveTo(x, y); started = true; } else gtx.lineTo(x, y);
        }
      });
      gtx.stroke();
    }

    // focus timezone band: the longitude wedge that is about to hit 00:00
    var p = null, started = false;
    if (focusGroup && focusStrength > 0.01) {
      var bandCenter = focusGroup.offsetMin / 4; // 15 deg per hour
      gtx.beginPath();
      var first = true;
      for (var blat = -85; blat <= 85; blat += 2.5) {
        p = project(blat, bandCenter - 7.5);
        if (p) { if (first) { gtx.moveTo(p.x, p.y); first = false; } else gtx.lineTo(p.x, p.y); }
      }
      for (var blat2 = 85; blat2 >= -85; blat2 -= 2.5) {
        p = project(blat2, bandCenter + 7.5);
        if (p) gtx.lineTo(p.x, p.y);
      }
      gtx.closePath();
      gtx.fillStyle = rgba(rgb, 0.13 * focusStrength);
      gtx.fill();
      // glowing center meridian
      gtx.beginPath(); started = false;
      for (var mlat = -85; mlat <= 85; mlat += 2) {
        p = project(mlat, bandCenter);
        if (p) { if (!started) { gtx.moveTo(p.x, p.y); started = true; } else gtx.lineTo(p.x, p.y); }
        else started = false;
      }
      gtx.strokeStyle = rgba(rgb, 0.75 * focusStrength);
      gtx.lineWidth = 1.6;
      gtx.shadowColor = rgba(rgb, 0.9); gtx.shadowBlur = 10 * focusStrength;
      gtx.stroke();
      gtx.shadowBlur = 0;
    }

    // Land dots, shaded by depth and day/night. Batched into alpha
    // buckets (one path + one fill each) with inline projection from
    // precomputed trig: per-dot arc/fill/fillStyle was the biggest
    // frame cost (~3900 visible dots).
    var utcDate = new Date(nowMs);
    var sunLonRad = (180 - (utcDate.getUTCHours() + utcDate.getUTCMinutes() / 60) * 15) * DEG;
    var cosSunLon = Math.cos(sunLonRad), sinSunLon = Math.sin(sunLonRad);
    var dotR = Math.max(1.1, r / 330);
    var phi0 = centerLat * DEG;
    var sinPhi0 = Math.sin(phi0), cosPhi0 = Math.cos(phi0);
    var centerLonRad = (centerLon + introLonOffset) * DEG;
    var cosCL = Math.cos(centerLonRad), sinCL = Math.sin(centerLonRad);
    var BUCKETS = 12;
    var bucketPaths = drawGlobe._buckets;
    if (!bucketPaths) {
      bucketPaths = drawGlobe._buckets = [];
      for (var bi = 0; bi < BUCKETS; bi++) bucketPaths.push([]);
    }
    for (var bj = 0; bj < BUCKETS; bj++) bucketPaths[bj].length = 0;
    for (var d = 0; d < landDots.length; d++) {
      var dot = landDots[d];
      var cosLam = dot.cosLon * cosCL + dot.sinLon * sinCL;
      var cosc = sinPhi0 * dot.sinLat + cosPhi0 * dot.cosLat * cosLam;
      if (cosc < 0.02) continue;
      var sinLam = dot.sinLon * cosCL - dot.cosLon * sinCL;
      var x = view.cx + r * dot.cosLat * sinLam;
      var y = view.cy - r * (cosPhi0 * dot.sinLat - sinPhi0 * dot.cosLat * cosLam);
      var alpha = 0.25 + 0.75 * cosc;
      if (settings.terminator) {
        var cosSun = (dot.cosLon * cosSunLon + dot.sinLon * sinSunLon) * dot.cosLat;
        alpha *= 0.35 + 0.65 * Math.max(0, Math.min(1, (cosSun + 0.25) / 0.9));
      }
      var bucket = Math.min(BUCKETS - 1, (alpha * BUCKETS) | 0);
      bucketPaths[bucket].push(x, y, dotR * (0.6 + 0.6 * cosc));
    }
    for (var bk = 0; bk < BUCKETS; bk++) {
      var pts = bucketPaths[bk];
      if (!pts.length) continue;
      gtx.fillStyle = rgba(rgb, ((bk + 0.5) / BUCKETS) * 0.9);
      gtx.beginPath();
      for (var pi = 0; pi < pts.length; pi += 3) {
        gtx.moveTo(pts[pi] + pts[pi + 2], pts[pi + 1]);
        gtx.arc(pts[pi], pts[pi + 1], pts[pi + 2], 0, Math.PI * 2);
      }
      gtx.fill();
    }

    // focus city markers + labels
    if (focusGroup && focusStrength > 0.05) {
      gtx.font = '600 12px sans-serif';
      focusGroup.cities.forEach(function (city) {
        var mp = project(city.lat, city.lon);
        if (!mp) return;
        var pulse = 1 + 0.35 * Math.sin(nowMs / 220);
        gtx.beginPath();
        gtx.arc(mp.x, mp.y, 9 * pulse, 0, Math.PI * 2);
        gtx.strokeStyle = rgba(rgb, 0.65 * focusStrength);
        gtx.lineWidth = 1.5; gtx.stroke();
        gtx.beginPath();
        gtx.arc(mp.x, mp.y, 3.2, 0, Math.PI * 2);
        gtx.fillStyle = '#ffffff';
        gtx.shadowColor = rgba(rgb, 1); gtx.shadowBlur = 12;
        gtx.fill(); gtx.shadowBlur = 0;
        gtx.fillStyle = 'rgba(255,255,255,' + (0.92 * focusStrength) + ')';
        gtx.fillText(cityName(city), mp.x + 12, mp.y + 4);
      });
    }

    gtx.restore();

    // rim
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r, 0, Math.PI * 2);
    gtx.strokeStyle = rgba(rgb, 0.55); gtx.lineWidth = 1.4;
    gtx.shadowColor = rgba(rgb, 0.8); gtx.shadowBlur = 16;
    gtx.stroke(); gtx.shadowBlur = 0;

    // orbit ring decoration
    gtx.save();
    gtx.translate(view.cx, view.cy);
    gtx.rotate(-0.32);
    gtx.scale(1, 0.32);
    gtx.beginPath(); gtx.arc(0, 0, r * 1.28, 0, Math.PI * 2);
    gtx.strokeStyle = rgba(rgb, 0.20); gtx.lineWidth = 1.2;
    gtx.setLineDash([4, 9]);
    gtx.lineDashOffset = -nowMs / 90;
    gtx.stroke();
    gtx.restore();

    if (groups) drawCallouts(groups, focusGroup, nowMs, rgb, r);
  }

  // Leader-line labels: one per visible timezone area, pointing from the
  // band's anchor point on the globe out to a label box around it.
  var labelFades = {}; // key -> {alpha, snap} for per-label fade in/out
  var lastCalloutPerf = 0;
  function drawCallouts(groups, focusGroup, nowMs, rgb, r) {
    lastCalloutBoxes = [];
    var alpha = calloutAlpha * introUiAlpha;
    if (alpha <= 0.01) return;
    gtx.save();
    gtx.globalAlpha = alpha;
    var next = groups[0];
    var separate = settings.calloutGrouping === 'city';
    var items = [];
    groups.forEach(function (g) {
      if (settings.calloutDensity === 'hourly' && g.offsetMin % 60 !== 0 && g !== next && g !== focusGroup) return;
      if (settings.calloutDensity === 'sparse' && g.offsetMin % 180 !== 0 && g !== next && g !== focusGroup) return;
      var hot = g === next || g === focusGroup;
      if (separate) {
        // One callout per city, anchored at the city itself.
        g.cities.forEach(function (city) {
          var p = project(city.lat, city.lon);
          if (!p || p.depth < 0.16) return;
          if (p.x < -30 || p.x > view.w + 30 || p.y < -30 || p.y > view.h + 30) return;
          var angle = Math.atan2(p.y - view.cy, p.x - view.cx);
          items.push({
            group: g, city: city, anchor: p, angle: angle,
            x: view.cx + Math.cos(angle) * r * 1.34,
            y: view.cy + Math.sin(angle) * r * 1.14,
            hot: hot
          });
        });
      } else {
        var latSum = 0;
        g.cities.forEach(function (c) { latSum += c.lat; });
        var anchorLat = Math.max(-48, Math.min(58, latSum / g.cities.length));
        var anchorLon = ((g.offsetMin / 4 + 540) % 360) - 180; // band center meridian
        var p2 = project(anchorLat, anchorLon);
        if (!p2 || p2.depth < 0.16) return;
        if (p2.x < -30 || p2.x > view.w + 30 || p2.y < -30 || p2.y > view.h + 30) return;
        var angle2 = Math.atan2(p2.y - view.cy, p2.x - view.cx);
        items.push({
          group: g, city: null, anchor: p2, angle: angle2,
          x: view.cx + Math.cos(angle2) * r * 1.34,
          y: view.cy + Math.sin(angle2) * r * 1.14,
          hot: hot
        });
      }
    });

    var portrait = document.body.dataset.orientation === 'portrait';
    var topLimit = portrait ? 118 : 56;
    var bottomLimit = portrait ? view.h * 0.60 : view.h - 46;
    var smallScreen = Math.min(view.w, view.h) < 560;
    var minGap = separate ? 34 : 40;
    if (smallScreen) minGap = 34;
    var overlay = settings.calloutPlacement === 'overlay';

    // Precompute label text/metrics so placement can declutter by box.
    gtx.font = smallScreen
      ? '600 11px ui-monospace, Consolas, monospace'
      : '600 12.5px ui-monospace, Consolas, monospace';
    items.forEach(function (it) {
      var g = it.group;
      var local = new Date(nowMs + g.offsetMin * 60000);
      var time = TC.formatClock({
        hour: local.getUTCHours(), minute: local.getUTCMinutes(),
        second: local.getUTCSeconds()
      }, { seconds: settings.seconds, hour12: settings.hour12 });
      if (it.city) {
        it.line1 = cityName(it.city) + '  ' + time;
        it.line2 = g.label + ' / ' + it.city.tz;
      } else {
        it.line1 = g.label + '  ' + time;
        it.line2 = cityJoin(g.cities.slice(0, 3).map(cityName)) +
          (g.cities.length > 3 ? ' +' + (g.cities.length - 3) : '');
      }
      it.w = Math.max(gtx.measureText(it.line1).width,
        gtx.measureText(it.line2).width) + 20;
      it.h = smallScreen ? 31 : separate ? 34 : 38;
      if (overlay) { it.x = it.anchor.x; it.y = it.anchor.y; }
    });

    function drawSkippedDots(list) {
      list.forEach(function (it) {
        if (!it.skipped) return;
        gtx.beginPath();
        gtx.arc(it.anchor.x, it.anchor.y, 2, 0, Math.PI * 2);
        gtx.fillStyle = rgba(rgb, 0.55);
        gtx.fill();
      });
    }

    if (overlay) {
      var accepted = [];
      items.sort(function (a, b) {
        return (b.hot - a.hot) || (b.anchor.depth - a.anchor.depth);
      }).forEach(function (it) {
        it.bx = Math.max(8, Math.min(view.w - it.w - 8, it.x - it.w / 2));
        it.by = Math.max(8, Math.min(view.h - it.h - 8, it.y - it.h / 2));
        var clash = accepted.some(function (a) {
          return it.bx < a.bx + a.w + 4 && a.bx < it.bx + it.w + 4 &&
            it.by < a.by + a.h + 4 && a.by < it.by + it.h + 4;
        });
        if (clash && !it.hot) { it.skipped = true; return; }
        accepted.push(it);
      });
      drawSkippedDots(items);
      items = accepted;
    } else if (separate) {
      var accepted2 = [];
      items.sort(function (a, b) {
        return (b.hot - a.hot) || (b.anchor.depth - a.anchor.depth);
      }).forEach(function (it) {
        it.y = Math.max(topLimit, Math.min(bottomLimit, it.y));
        var side = it.x < view.cx ? -1 : 1;
        var clash = accepted2.some(function (a) {
          return (a.x < view.cx ? -1 : 1) === side &&
            Math.abs(a.y - it.y) < minGap;
        });
        if (clash && !it.hot) { it.skipped = true; return; }
        accepted2.push(it);
      });
      drawSkippedDots(items);
      items = accepted2;
    } else {
      [-1, 1].forEach(function (side) {
        var sideItems = items.filter(function (it) {
          return (it.x < view.cx ? -1 : 1) === side;
        }).sort(function (a, b) { return a.y - b.y; });
        for (var i = 1; i < sideItems.length; i++) {
          if (sideItems[i].y - sideItems[i - 1].y < minGap) {
            sideItems[i].y = sideItems[i - 1].y + minGap;
          }
        }
        var overflow = sideItems.length
          ? sideItems[sideItems.length - 1].y - bottomLimit : 0;
        if (overflow > 0) sideItems.forEach(function (it) { it.y -= overflow; });
        sideItems.forEach(function (it) { it.y = Math.max(topLimit, it.y); });
      });
      var accepted3 = [];
      items.slice().sort(function (a, b) {
        return (b.hot - a.hot) || (b.anchor.depth - a.anchor.depth);
      }).forEach(function (it) {
        it.bx = Math.max(8, Math.min(view.w - it.w - 8, it.x - it.w / 2));
        it.by = it.y - it.h / 2;
        var clash = accepted3.some(function (a) {
          return it.bx < a.bx + a.w + 3 && a.bx < it.bx + it.w + 3 &&
            it.by < a.by + a.h + 3 && a.by < it.by + it.h + 3;
        });
        if (clash && !it.hot) { it.skipped = true; return; }
        accepted3.push(it);
      });
      drawSkippedDots(items);
      items = accepted3;
    }

    // Per-label fade: labels fade in when they appear and fade out
    // (from their last position) when decluttering/rotation drops
    // them, instead of popping. ~0.65s each way when UI fade is on.
    var perfNow = perfNowMs();
    var fadeDt = Math.min(0.1, Math.max(0, (perfNow - lastCalloutPerf) / 1000));
    lastCalloutPerf = perfNow;
    var fadeRate = settings.uiFade ? fadeDt / 0.65 : 1;
    var seenKeys = {};
    function drawItem(it, itemAlpha) {
      var g = it.group;
      var w = it.w, h = it.h;
      var bx = it.bx, by = it.by;
      gtx.globalAlpha = alpha * itemAlpha;
      if (!overlay) {
        var edgeX = it.x < view.cx ? bx + w : bx;
        var elbowX = view.cx + Math.cos(it.angle) * r * 1.07;
        var elbowY = view.cy + Math.sin(it.angle) * r * 1.07;
        gtx.beginPath();
        gtx.moveTo(it.anchor.x, it.anchor.y);
        gtx.lineTo(elbowX, elbowY);
        gtx.lineTo(edgeX, it.y);
        gtx.strokeStyle = rgba(rgb, it.hot ? 0.95 : 0.38);
        gtx.lineWidth = it.hot ? 1.7 : 1;
        if (it.hot) { gtx.shadowColor = rgba(rgb, 0.9); gtx.shadowBlur = 8; }
        gtx.stroke();
        gtx.shadowBlur = 0;
      }
      gtx.beginPath();
      if (gtx.roundRect) gtx.roundRect(bx, by, w, h, 8); else gtx.rect(bx, by, w, h);
      gtx.fillStyle = it.hot ? 'rgba(4,26,48,0.92)'
        : overlay ? 'rgba(2,12,27,0.62)' : 'rgba(2,12,27,0.78)';
      gtx.fill();
      gtx.strokeStyle = rgba(rgb, it.hot ? 0.95 : 0.35);
      gtx.lineWidth = it.hot ? 1.5 : 1;
      gtx.stroke();
      gtx.font = smallScreen
        ? '600 11px ui-monospace, Consolas, monospace'
        : '600 12.5px ui-monospace, Consolas, monospace';
      gtx.fillStyle = it.hot ? '#ffffff' : 'rgba(226,243,255,0.92)';
      gtx.fillText(it.line1, bx + 10, by + h / 2 - 2);
      gtx.font = smallScreen ? '10px sans-serif' : '11px sans-serif';
      gtx.fillStyle = 'rgba(150,185,210,0.95)';
      gtx.fillText(it.line2, bx + 10, by + h / 2 + 12);
      gtx.beginPath();
      gtx.arc(it.anchor.x, it.anchor.y, it.hot ? 3.6 : 2.4, 0, Math.PI * 2);
      gtx.fillStyle = it.hot ? '#ffffff' : rgba(rgb, 0.85);
      gtx.fill();
    }
    items.forEach(function (it) {
      var g = it.group;
      it.bx = overlay ? it.bx
        : Math.max(8, Math.min(view.w - it.w - 8, it.x - it.w / 2));
      it.by = overlay ? it.by : it.y - it.h / 2;
      lastCalloutBoxes.push({
        x: it.bx, y: it.by, w: it.w, h: it.h, offsetMin: g.offsetMin,
        lon: it.city ? it.city.lon : null,
        lat: it.city ? it.city.lat : null
      });
      var key = it.city ? 'city:' + it.city.tz : 'off:' + g.offsetMin;
      seenKeys[key] = true;
      var entry = labelFades[key];
      if (!entry) entry = labelFades[key] = { alpha: 0, snap: null };
      entry.alpha = Math.min(1, entry.alpha + fadeRate);
      entry.snap = it;
      drawItem(it, entry.alpha);
    });
    // fading-out ghosts at their last position
    Object.keys(labelFades).forEach(function (key) {
      if (seenKeys[key]) return;
      var entry = labelFades[key];
      entry.alpha -= fadeRate;
      if (entry.alpha <= 0 || !entry.snap) {
        delete labelFades[key];
        return;
      }
      drawItem(entry.snap, entry.alpha);
    });
    gtx.restore();
  }

  // ---------- fireworks ----------
  var particles = [];
  var rockets = [];
  var pendingFireworks = [];
  // Deadlines use performance.now(), NOT display time: demo mode shifts
  // display time into the future, and comparing against it made fireworks
  // run forever after the demo was cancelled.
  var celebrationUntilPerf = 0;
  var celebrationNewYear = false;
  var celebrationGroup = null;
  var celebrationShownUntilPerf = 0;
  var celebrationCardSecond = -1;

  function clearFx() {
    particles = [];
    rockets = [];
    celebrationUntilPerf = 0;
    celebrationShownUntilPerf = 0;
    celebrationGroup = null;
    els.celebration.classList.add('overlay-faded');
  }

  // Adaptive FX quality: if frames get slow, particle counts and
  // trails scale down so the celebration stays smooth instead of
  // dropping frames. Recovers when headroom returns.
  var fxQuality = 1;
  var fxFrameEma = 16;
  var PARTICLE_CAP = 6500;
  var glowSprites = {};
  function glowSprite(rgb) {
    var key = rgb.join(',');
    var sprite = glowSprites[key];
    if (!sprite) {
      sprite = document.createElement('canvas');
      sprite.width = sprite.height = 48;
      var c = sprite.getContext('2d');
      var grad = c.createRadialGradient(24, 24, 0, 24, 24, 24);
      grad.addColorStop(0, 'rgba(255,255,255,1)');
      grad.addColorStop(0.25, rgba(rgb, 0.95));
      grad.addColorStop(0.6, rgba(rgb, 0.35));
      grad.addColorStop(1, rgba(rgb, 0));
      c.fillStyle = grad;
      c.fillRect(0, 0, 48, 48);
      glowSprites[key] = sprite;
    }
    return sprite;
  }
  var FIREWORK_COLORS = [
    [251, 191, 36], [34, 211, 238], [240, 171, 252], [255, 255, 255],
    [248, 113, 113], [74, 222, 128], [147, 197, 253], [253, 224, 71]
  ];
  function launchFirework(big) {
    var rgb = celebrationNewYear
      ? FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)]
      : (ACCENT_RGB[settings.accent] || ACCENT_RGB.cyan);
    rockets.push({
      x: view.w * (0.15 + Math.random() * 0.7),
      y: view.h + 10,
      vy: -(view.h * (0.011 + Math.random() * 0.005)),
      targetY: view.h * (0.12 + Math.random() * 0.38),
      rgb: rgb, big: big
    });
  }
  function explode(rocket) {
    var max = settings.effects === 'max';
    var count = Math.round((rocket.big ? 170 : 95) *
      (max ? 2.6 : settings.effects === 'low' ? 0.55 : 1.2) * fxQuality);
    count = Math.min(count, Math.max(0, PARTICLE_CAP * fxQuality - particles.length));
    // Burst shapes: sphere, ring (uniform speed), willow (slow fall)
    var shape = Math.random();
    var ring = shape < 0.3, willow = !ring && shape < 0.55;
    var rgb2 = FIREWORK_COLORS[Math.floor(Math.random() * FIREWORK_COLORS.length)];
    for (var i = 0; i < count; i++) {
      var angle = ring ? (i / count) * Math.PI * 2
        : Math.random() * Math.PI * 2;
      var baseSpeed = rocket.big ? 8.5 : 6.0;
      var speed = ring ? baseSpeed * (0.92 + Math.random() * 0.12)
        : Math.pow(Math.random(), 0.5) * baseSpeed;
      particles.push({
        x: rocket.x, y: rocket.y, px: rocket.x, py: rocket.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 1,
        decay: willow ? 0.0035 + Math.random() * 0.004
          : 0.005 + Math.random() * 0.009,
        gravity: willow ? 0.022 : 0.045,
        rgb: max && Math.random() < 0.35 ? rgb2 : rocket.rgb,
        size: (1.6 + Math.random() * 2.6) * (max ? 1.35 : 1)
      });
    }
    if (max && particles.length < PARTICLE_CAP * fxQuality) {
      // secondary inner burst in a contrasting color
      for (var j = 0; j < 60; j++) {
        var a2 = Math.random() * Math.PI * 2;
        var s2 = Math.pow(Math.random(), 0.5) * 3.6;
        particles.push({
          x: rocket.x, y: rocket.y, px: rocket.x, py: rocket.y,
          vx: Math.cos(a2) * s2, vy: Math.sin(a2) * s2,
          life: 1, decay: 0.008 + Math.random() * 0.008, gravity: 0.04,
          rgb: [255, 255, 255], size: 1.8 + Math.random() * 1.6
        });
      }
    }
  }
  var spawnAcc = 0;
  function drawFx(nowMs, perfNow, dtSec) {
    ftx.clearRect(0, 0, view.w, view.h);
    var k = Math.min(2.5, Math.max(0.25, (dtSec || 1 / 60) * 60)); // 60fps units
    pendingFireworks = pendingFireworks.filter(function (p) {
      if (perfNow >= p.at) { launchFirework(p.big); return false; }
      return true;
    });
    if (celebrationNewYear && perfNow < celebrationUntilPerf) {
      // launches per second (frame-rate independent), scaled by quality
      var perSec = settings.effects === 'max' ? 26
        : settings.effects === 'low' ? 4 : 10;
      spawnAcc += perSec * fxQuality * (dtSec || 1 / 60);
      while (spawnAcc >= 1) {
        spawnAcc -= 1;
        if (particles.length < PARTICLE_CAP * fxQuality) launchFirework(celebrationNewYear);
      }
    } else {
      spawnAcc = 0;
    }
    rockets = rockets.filter(function (rk) {
      rk.y += rk.vy * k; rk.vy += 0.06 * k;
      var sprite = glowSprite(rk.rgb);
      ftx.globalAlpha = 0.95;
      ftx.drawImage(sprite, rk.x - 9, rk.y - 9, 18, 18);
      if (rk.y <= rk.targetY || rk.vy >= -1) { explode(rk); return false; }
      return true;
    });
    // trails: one batched path (per-particle stroke + shadowBlur was
    // the frame killer); skipped when quality drops
    var alive = [];
    if (fxQuality > 0.55) {
      ftx.strokeStyle = 'rgba(255,255,255,0.20)';
      ftx.lineWidth = 1.1;
      ftx.beginPath();
      for (var ti = 0; ti < particles.length; ti++) {
        var tp = particles[ti];
        if (tp.life > tp.decay * k) {
          ftx.moveTo(tp.x, tp.y);
          ftx.lineTo(tp.x - tp.vx * 1.6, tp.y - tp.vy * 1.6);
        }
      }
      ftx.stroke();
    }
    ftx.globalCompositeOperation = 'lighter';
    for (var i = 0; i < particles.length; i++) {
      var pt = particles[i];
      pt.x += pt.vx * k; pt.y += pt.vy * k;
      var drag = Math.pow(0.985, k);
      pt.vx *= drag; pt.vy = pt.vy * drag + (pt.gravity || 0.045) * k;
      pt.life -= pt.decay * k;
      if (pt.life <= 0) continue;
      alive.push(pt);
      var size = pt.size * (1.8 + 2.6 * pt.life);
      ftx.globalAlpha = Math.min(1, pt.life * 1.15);
      ftx.drawImage(glowSprite(pt.rgb),
        pt.x - size / 2, pt.y - size / 2, size, size);
    }
    particles = alive;
    ftx.globalCompositeOperation = 'source-over';
    ftx.globalAlpha = 1;
    // confetti for new year
    var confettiN = settings.effects === 'max' ? 3 : 1;
    for (var ci = 0; ci < confettiN; ci++) {
    if (celebrationNewYear && perfNow < celebrationUntilPerf && particles.length < PARTICLE_CAP * fxQuality && Math.random() < 0.6) {
      particles.push({
        x: Math.random() * view.w, y: -8,
        vx: (Math.random() - 0.5) * 1.6, vy: 1.6 + Math.random() * 2.2,
        life: 1, decay: 0.0028,
        rgb: [[251,191,36],[34,211,238],[240,171,252],[255,255,255]][Math.floor(Math.random() * 4)],
        size: 2.6, gravity: 0.01
      });
    }
    }
  }

  // ---------- sound ----------
  // All audio is synthesized with WebAudio: countdown beeps, the
  // midnight chime (both with selectable patterns) and a generative
  // ambient BGM. Everything routes through masterGain so the intro
  // video recorder can tap the real app audio.
  var audioCtx = null;
  var masterGain = null;
  var recordStreamDest = null;
  function ensureAudio() {
    if (!audioCtx) {
      try {
        audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        masterGain = audioCtx.createGain();
        masterGain.gain.value = 0.9;
        masterGain.connect(audioCtx.destination);
        if (window.MG_RECORD_HOOKS && audioCtx.createMediaStreamDestination) {
          recordStreamDest = audioCtx.createMediaStreamDestination();
          masterGain.connect(recordStreamDest);
        }
      } catch (e) { audioCtx = null; }
    }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume();
    return audioCtx;
  }
  function tone(freq, durMs, gainValue, type, delayMs, harmonics) {
    if (!ensureAudio()) return;
    try {
      var t0 = audioCtx.currentTime + (delayMs || 0) / 1000;
      var parts = harmonics || [[1, 1]];
      parts.forEach(function (part) {
        var osc = audioCtx.createOscillator();
        var gain = audioCtx.createGain();
        osc.type = type || 'sine';
        osc.frequency.value = freq * part[0];
        gain.gain.setValueAtTime((gainValue || 0.12) * part[1], t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + durMs / 1000);
        osc.connect(gain).connect(masterGain);
        osc.start(t0); osc.stop(t0 + durMs / 1000 + 0.05);
      });
    } catch (e) { /* audio unavailable */ }
  }
  function beep(freq, durMs, gainValue) {
    if (!settings.sound) return;
    tone(freq, durMs, gainValue, 'sine');
  }
  var BEEP_PATTERNS = {
    classic: { type: 'sine', low: 587.33, high: 880, dur: 180, gain: 0.10 },
    soft:    { type: 'sine', low: 523.25, high: 783.99, dur: 380, gain: 0.07 },
    bell:    { type: 'triangle', low: 880, high: 1318.5, dur: 520, gain: 0.09,
               harmonics: [[1, 1], [2.76, 0.35], [5.4, 0.12]] },
    digital: { type: 'square', low: 1046.5, high: 1568, dur: 90, gain: 0.045 }
  };
  function beepCount(shown) {
    if (!settings.sound) return;
    var p = BEEP_PATTERNS[settings.beepPattern] || BEEP_PATTERNS.classic;
    tone(shown <= 3 ? p.high : p.low, p.dur, p.gain, p.type, 0, p.harmonics);
  }
  var CHIME_PATTERNS = {
    classic: { type: 'sine', dur: 900, gain: 0.14, step: 160,
               normal: [659.25, 783.99, 1046.5],
               newYear: [523.25, 659.25, 783.99, 1046.5, 1318.5] },
    soft:    { type: 'sine', dur: 1400, gain: 0.09, step: 240,
               normal: [523.25, 659.25, 783.99],
               newYear: [392, 523.25, 659.25, 783.99, 1046.5] },
    bell:    { type: 'triangle', dur: 1500, gain: 0.11, step: 200,
               harmonics: [[1, 1], [2.76, 0.35], [5.4, 0.12]],
               normal: [880, 1108.7, 1318.5],
               newYear: [659.25, 880, 1108.7, 1318.5, 1760] },
    digital: { type: 'square', dur: 220, gain: 0.05, step: 120,
               normal: [1046.5, 1318.5, 1568],
               newYear: [783.99, 1046.5, 1318.5, 1568, 2093] }
  };
  function chime(newYear) {
    if (!settings.sound) return;
    var p = CHIME_PATTERNS[settings.chimePattern] || CHIME_PATTERNS.classic;
    (newYear ? p.newYear : p.normal).forEach(function (f, i) {
      tone(f, p.dur, p.gain, p.type, i * p.step, p.harmonics);
    });
  }

  // Soft tick every second (the corrected clock's second boundary),
  // so time passing is audible outside the countdown too.
  var lastTickSecond = null;
  function tickSound(nowMs, inCountdown) {
    var sec = Math.floor(nowMs / 1000);
    if (sec === lastTickSecond) return;
    var first = lastTickSecond === null;
    lastTickSecond = sec;
    if (first || inCountdown || !settings.tickSound) return;
    if (!audioCtx || audioCtx.state !== 'running') return;
    // gentle clock tick; a slightly higher note on each 10-second mark
    if (sec % 10 === 0) tone(1567.98, 90, 0.030, 'sine');
    else tone(1046.5, 55, 0.018, 'sine');
  }

  // Generative ambient BGM: slow pad chords + soft arpeggio.
  var bgmTimer = null;
  var bgmStep = 0;
  var BGM_CHORDS = [
    [110.0, 164.81, 196.0, 261.63],   // Am7
    [87.31, 130.81, 174.61, 220.0],   // Fmaj7
    [130.81, 164.81, 196.0, 246.94],  // Cmaj7
    [98.0, 146.83, 196.0, 293.66]     // G
  ];
  var BGM_ARP = [440, 523.25, 659.25, 783.99, 659.25, 523.25];
  function bgmTick() {
    if (!audioCtx || audioCtx.state !== 'running') return;
    var chord = BGM_CHORDS[Math.floor(bgmStep / 8) % BGM_CHORDS.length];
    if (bgmStep % 8 === 0) {
      chord.forEach(function (f) {
        // pad: two detuned triangles through a slow swell
        [0, 4].forEach(function (detune) {
          try {
            var t0 = audioCtx.currentTime;
            var osc = audioCtx.createOscillator();
            var gain = audioCtx.createGain();
            var filter = audioCtx.createBiquadFilter();
            osc.type = 'triangle';
            osc.frequency.value = f;
            osc.detune.value = detune;
            filter.type = 'lowpass'; filter.frequency.value = 900;
            gain.gain.setValueAtTime(0.0001, t0);
            gain.gain.exponentialRampToValueAtTime(0.045, t0 + 1.6);
            gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.4);
            osc.connect(filter).connect(gain).connect(masterGain);
            osc.start(t0); osc.stop(t0 + 4.5);
          } catch (e) {}
        });
      });
    }
    if (bgmStep % 2 === 0) {
      var note = BGM_ARP[(bgmStep / 2) % BGM_ARP.length];
      tone(note, 900, 0.035, 'sine');
    }
    bgmStep++;
  }
  function updateBgm() {
    var want = settings.bgm;
    if (want && !bgmTimer) {
      ensureAudio();
      bgmTimer = setInterval(bgmTick, 500);
      bgmTick();
    } else if (!want && bgmTimer) {
      clearInterval(bgmTimer);
      bgmTimer = null;
    }
  }
  // Browsers block audio before a user gesture; start/resume on the
  // first interaction so the default-on BGM and beeps can sound.
  ['pointerdown', 'keydown', 'touchstart'].forEach(function (ev) {
    window.addEventListener(ev, function () {
      if (settings.bgm || settings.sound || settings.tickSound) { ensureAudio(); updateBgm(); }
    }, { passive: true });
  });

  // ---------- HUD rendering ----------
  function cityCardsHtml(group, nowMs) {
    return group.cities.map(function (city) {
      var parts = TC.zonedParts(city.tz, nowMs);
      return '<div class="city-card"><div class="city-name">' + esc(cityName(city)) + '</div>' +
        '<div class="city-time">' + TC.formatClock(parts, { seconds: settings.seconds, hour12: settings.hour12 }) + '</div>' +
        '<div class="city-sub">' + esc(city.tz) + '</div></div>';
    }).join('');
  }

  var lastListSecond = -1;
  function renderHud(nowMs, groups, focusGroup) {
    var next = groups[0];
    var utc = new Date(nowMs);
    els.utcClock.textContent =
      String(utc.getUTCHours()).padStart(2, '0') + ':' +
      String(utc.getUTCMinutes()).padStart(2, '0') + ':' +
      String(utc.getUTCSeconds()).padStart(2, '0');

    els.nextOffset.textContent = t(next.label + ' の0時まで',
      'Until midnight in ' + next.label);
    els.nextCountdown.textContent = TC.formatDuration(next.msUntil);
    els.nextCountdown.className = 'next-countdown' + (next.msUntil < 60000 ? ' urgent' : '');

    var local = new Date();
    els.localClock.textContent = t('PC時刻 ', 'PC time ') +
      local.toLocaleTimeString(t('ja-JP', 'en-US'), { hour12: false }) +
      (demoShiftMs ? t(' / デモ表示中', ' / DEMO') : '');
    els.focusStatus.textContent = focusGroup
      ? '◉ FOCUS ' + focusGroup.label + ' — ' + cityJoin(focusGroup.cities.map(cityName))
      : '';

    // timezone list refreshes once per second
    var sec = Math.floor(nowMs / 1000);
    if (sec !== lastListSecond) {
      lastListSecond = sec;
      var first = next.cities[0].parts;
      els.nextDate.innerHTML = esc(cityName(next.cities[0])) +
        t(' 現地 ', ' local ') +
        first.year + '/' + first.month + '/' + first.day +
        (next.isNewYearNext
          ? '<span class="new-year-badge">🎍 ' + t('新年', 'New Year') + '</span>' : '');
      els.nextCities.innerHTML = cityCardsHtml(next, nowMs);
      els.nextAfter.innerHTML = groups.slice(1, 4).map(function (g) {
        var names = cityJoin(g.cities.slice(0, 3).map(cityName).map(esc)) +
          (g.cities.length > 3 ? t(' 他', ' +' + (g.cities.length - 3)) : '');
        return '<div class="next-after-line">' +
          t('次は <b>' + esc(g.label) + '</b>（' + names + '）あと <b>' +
              TC.formatDuration(g.msUntil) + '</b>',
            'Then <b>' + esc(g.label) + '</b> (' + names + ') in <b>' +
              TC.formatDuration(g.msUntil) + '</b>') + '</div>';
      }).join('');
      var scrollTop = els.tzList.scrollTop;
      els.tzPanel.classList.toggle('ui-faded', !settings.showList);
      els.tzCount.textContent = groups.length + ' zones';
      var ordered = settings.listSort === 'offset'
        ? groups.slice().sort(function (a, b) { return b.offsetMin - a.offsetMin; })
        : groups;
      els.tzList.innerHTML = ordered.map(function (g) {
        var names = cityJoin(g.cities.slice(0, 3).map(cityName).map(esc));
        var more = g.cities.length > 3 ? ' <span class="more">+' + (g.cities.length - 3) + '</span>' : '';
        var cls = 'tz-row' + (g === next ? ' next' : '') + (g === focusGroup ? ' focused' : '');
        return '<div class="' + cls + '" role="listitem" data-offset="' + g.offsetMin + '" ' + 'title="' + t('クリックで地球を向ける', 'Click to turn the globe here') + '"' + '>' +
          '<div class="tz-offset">' + g.label.replace('UTC', '') + '</div>' +
          '<div class="tz-cities">' + names + more + (g.isNewYearNext ? ' 🎍' : '') + '</div>' +
          '<div class="tz-times"><div class="tz-now">' +
            TC.formatClock(g.cities[0].parts, { seconds: settings.seconds, hour12: settings.hour12 }) +
          '</div><div class="tz-until">' + t('0時まで ', 'in ') +
            TC.formatDuration(g.msUntil) + '</div></div></div>';
      }).join('');
      els.tzList.scrollTop = scrollTop;
    }
  }

  els.tzList.addEventListener('click', function (ev) {
    var row = ev.target.closest('.tz-row');
    if (!row) return;
    focusTimezone(Number(row.dataset.offset), null);
  });

  // ---------- focus / celebration state ----------
  var manualFocusOffset = null;
  var manualFocusUntil = 0;
  var manualFocusCenter = null; // {lon, lat} when focused from a city callout
  var prevNext = null; // {offsetMin, msUntil, key}
  var celebratedKeys = {};
  var lastCountdownShown = null;

  function groupCenter(group) {
    var sx = 0, sy = 0, latSum = 0;
    group.cities.forEach(function (c) {
      sx += Math.cos(c.lon * DEG); sy += Math.sin(c.lon * DEG); latSum += c.lat;
    });
    return {
      lon: Math.atan2(sy, sx) / DEG,
      lat: Math.max(-35, Math.min(45, latSum / group.cities.length * 0.65))
    };
  }
  function angleDelta(target, current) {
    var d = (target - current) % 360;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    return d;
  }

  function startCelebration(group, nowMs) {
    celebrationNewYear = group.isNewYearNext;
    celebrationGroup = group;
    celebrationCardSecond = -1;
    // Fireworks are for the new year only; an ordinary midnight just
    // shows the 00:00 title briefly.
    var durSec = celebrationNewYear ? 14 : 0;
    if (settings.effects === 'low') durSec *= 0.6;
    if (settings.effects === 'max') durSec *= 1.4;
    celebrationUntilPerf = perfNowMs() + durSec * 1000;
    celebrationShownUntilPerf = perfNowMs() +
      (celebrationNewYear ? 9000 : 4000);
    els.celebration.classList.remove('overlay-faded');
    els.celebration.className = celebrationNewYear ? 'new-year' : '';
    els.celebrationTitle.textContent = celebrationNewYear ? 'HAPPY NEW YEAR' : '00:00';
    var year = TC.zonedParts(group.cities[0].tz, nowMs).year; // fresh, cache may be Dec 31
    els.celebrationSub.textContent = celebrationNewYear
      ? t(year + '年 — ' + group.label + ' の地域が新年を迎えました',
          year + ' — ' + group.label + ' has entered the New Year')
      : t(group.label + ' の地域が0時を迎えました',
          group.label + ' has reached midnight');
    els.celebrationCities.innerHTML = cityCardsHtml(group, nowMs);
    if (celebrationNewYear) {
      els.flash.style.transition = 'none';
      els.flash.style.opacity = settings.effects === 'low' ? '0.25' : '0.55';
      requestAnimationFrame(function () {
        els.flash.style.transition = 'opacity 900ms ease-out';
        els.flash.style.opacity = '0';
      });
      var volley = settings.effects === 'max' ? 16 : 7;
      for (var i = 0; i < volley; i++) {
        pendingFireworks.push({
          at: perfNowMs() + i * (settings.effects === 'max' ? 130 : 220),
          big: true
        });
      }
    }
    chime(celebrationNewYear);
  }

  // ---------- main loop ----------
  var lastFrame = perfNowMs();
  var groupsCache = null;
  var groupsCacheAt = 0;
  function frame() {
    if (recordPerf == null) requestAnimationFrame(frame);
    var perfNow = perfNowMs();
    updateIntro(perfNow);
    var calloutTarget = settings.callouts ? 1 : 0;
    if (settings.uiFade) {
      var cdt = Math.min(0.1, Math.max(0, (perfNow - lastFrame) / 1000));
      calloutAlpha += Math.max(-cdt * 1.5,
        Math.min(cdt * 1.5, calloutTarget - calloutAlpha));
    } else {
      calloutAlpha = calloutTarget;
    }
    var dt = Math.min(0.1, (perfNow - lastFrame) / 1000);
    lastFrame = perfNow;
    var nowMs = displayNow();
    if (!groupsCache || Math.abs(nowMs - groupsCacheAt) > 200) {
      groupsCache = TC.groupCities(CITIES, nowMs);
      groupsCacheAt = nowMs;
    } else {
      groupsCache.forEach(function (g) {
        g.msUntil = TC.msUntilMidnight(g.offsetMin, nowMs);
      });
      groupsCache.sort(function (a, b) { return a.msUntil - b.msUntil; });
    }
    var groups = groupsCache;
    var next = groups[0];

    // Midnight crossing detection by instant, not by the previous
    // frame's msUntil: frames can stop across 00:00 (hidden tab,
    // sleeping device) and a clock re-sync can jump over it, and the
    // old "<1.5s to go on the previous frame" check then never fired,
    // so the celebration (New Year fireworks included) was skipped.
    // Celebrate up to 2 minutes late; after that it would be stale.
    // All groups are checked, not just the one that was next on the
    // last frame, so a gap spanning two midnights (e.g. sleeping
    // from 23:59 Tokyo to just after Beijing's 00:00 an hour later)
    // still celebrates the later group. prevNext gates the first
    // frame after load/demo jumps, preserving the old behaviour of
    // not celebrating a midnight that passed before the page opened.
    if (prevNext) {
      var recent = TC.recentMidnight(groups, nowMs, 120000);
      if (recent) {
        var key = recent.group.offsetMin + '@' + recent.targetMs;
        if (!celebratedKeys[key]) {
          celebratedKeys[key] = true;
          // groupCities at the crossing already shows the new date; the
          // new-year flag for the celebration is "today is Jan 1 locally".
          // Fresh parts: the cached ones can still show Dec 31 23:59:59
          // for up to 200ms after the crossing, which turned the New
          // Year celebration into an ordinary one (no fireworks).
          var p = TC.zonedParts(recent.group.cities[0].tz, nowMs);
          startCelebration(Object.assign({}, recent.group, {
            isNewYearNext: p.month === 1 && p.day === 1
          }), nowMs);
        }
      }
    }
    prevNext = {
      offsetMin: next.offsetMin, msUntil: next.msUntil,
      targetMs: nowMs + next.msUntil
    };

    // focus selection
    var focusGroup = null;
    if (manualFocusOffset != null && perfNow < manualFocusUntil) {
      focusGroup = groups.find(function (g) { return g.offsetMin === manualFocusOffset; }) || null;
    } else if (settings.autoFocus && next.msUntil <= settings.focusLeadSec * 1000) {
      focusGroup = next;
    }
    var focusStrength = 0;
    var manualActive = dragging || perfNow < manualUntilPerf ||
      Math.abs(spinVelLon) > 0.4 || Math.abs(spinVelLat) > 0.4;
    if (manualActive) {
      if (!dragging) {
        centerLon = ((centerLon + spinVelLon * dt + 540) % 360) - 180;
        centerLat = Math.max(-62, Math.min(62, centerLat + spinVelLat * dt));
        var decay = Math.pow(0.12, dt);
        spinVelLon *= decay; spinVelLat *= decay;
      }
      if (focusGroup) focusStrength = 0.8;
    } else if (focusGroup) {
      var lead = settings.focusLeadSec * 1000;
      focusStrength = focusGroup === next
        ? Math.max(0.35, Math.min(1, 1 - focusGroup.msUntil / lead))
        : 0.8;
      var center = (manualFocusCenter && focusGroup.offsetMin === manualFocusOffset)
        ? manualFocusCenter : groupCenter(focusGroup);
      var ease = 1 - Math.pow(0.0015, dt); // smooth approach
      centerLon += angleDelta(center.lon, centerLon) * ease;
      centerLat += (center.lat - centerLat) * ease;
      zoom += (1.14 - zoom) * ease;
    } else {
      centerLon = ((centerLon + settings.rotationSpeed * dt + 540) % 360) - 180;
      centerLat += (settings.tilt - centerLat) * (1 - Math.pow(0.01, dt));
      zoom += (1 - zoom) * (1 - Math.pow(0.01, dt));
    }

    // big countdown overlay
    if (next.msUntil <= settings.countdownSec * 1000 && next.msUntil > 0) {
      var shown = Math.ceil(next.msUntil / 1000);
      els.countdown.classList.remove('overlay-faded');
      if (shown !== lastCountdownShown) {
        lastCountdownShown = shown;
        els.countdownNumber.textContent = shown;
        els.countdownNumber.classList.remove('tick');
        void els.countdownNumber.offsetWidth;
        els.countdownNumber.classList.add('tick');
        beepCount(shown);
        els.countdownLabel.textContent = next.isNewYearNext
          ? t(next.label + ' の新年まで', 'New Year in ' + next.label)
          : t(next.label + ' の0時まで', 'Midnight in ' + next.label);
        els.countdownCities.innerHTML = cityCardsHtml(next, nowMs);
      }
    } else {
      els.countdown.classList.add('overlay-faded');
      lastCountdownShown = null;
    }
    tickSound(nowMs, next.msUntil <= settings.countdownSec * 1000 && next.msUntil > 0);

    // Celebration overlay: keep its city clocks ticking (they used to be
    // frozen at 00:00:00) and hide it on a performance.now() deadline.
    if (celebrationGroup) {
      if (perfNow >= celebrationShownUntilPerf) {
        els.celebration.classList.add('overlay-faded');
        celebrationGroup = null;
      } else {
        var csec = Math.floor(nowMs / 1000);
        if (csec !== celebrationCardSecond) {
          celebrationCardSecond = csec;
          els.celebrationCities.innerHTML = cityCardsHtml(celebrationGroup, nowMs);
        }
      }
    }

    drawGlobe(nowMs, focusGroup, focusStrength, groups);
    drawFx(nowMs, perfNow, dt);
    // adaptive FX quality from frame time (only while celebrating)
    if (celebrationGroup) {
      fxFrameEma = fxFrameEma * 0.92 + (dt * 1000) * 0.08;
      // Shed particles only: labels/graticule stay (hiding them made
      // the globe look bare). Drop faster when badly over budget.
      if (fxFrameEma > 34 && fxQuality > 0.18) fxQuality = Math.max(0.18, fxQuality - 0.09);
      else if (fxFrameEma > 26 && fxQuality > 0.18) fxQuality = Math.max(0.18, fxQuality - 0.05);
      else if (fxFrameEma < 17.5 && fxQuality < 1) fxQuality = Math.min(1, fxQuality + 0.01);
    }
    renderHud(nowMs, groups, focusGroup);
  }

  // ---------- settings UI ----------
  function applySettings() {
    document.body.dataset.ui = settings.uiMode;
    document.body.dataset.uiFade = settings.uiFade ? 'true' : 'false';
    updateBgm();
    document.body.dataset.accent = settings.accent;
    els.tzPanel.classList.toggle('ui-faded', !settings.showList);
    els.nextPanel.classList.toggle('ui-faded', !settings.showNext);
    // pre-paint hiding (reload flash prevention) hands over to classes
    delete document.documentElement.dataset.hideNext;
    delete document.documentElement.dataset.hideList;
    var listToggle = $('list-toggle');
    if (listToggle) {
      listToggle.setAttribute('aria-pressed', String(settings.showList));
      listToggle.classList.toggle('off', !settings.showList);
    }
    if (els.nextToggle) {
      els.nextToggle.setAttribute('aria-pressed', String(settings.showNext));
      els.nextToggle.classList.toggle('off', !settings.showNext);
    }
    applyLanguage();
    var vr = $('val-rotation'), vt = $('val-tilt');
    if (vr) vr.textContent = Number(settings.rotationSpeed).toFixed(1) + t('°/秒', '°/s');
    if (vt) vt.textContent = settings.tilt + '°';
    renderSyncStatus();
    if (typeof applyDeviceMode === 'function') applyDeviceMode();
    lastListSecond = -1;
    lastCountdownShown = null;
  }
  var settingsBound = false;
  function bindSettings() {
    var map = [
      ['set-ui-mode', 'uiMode'], ['set-accent', 'accent'], ['set-list-sort', 'listSort'],
      ['set-focus-lead', 'focusLeadSec', Number], ['set-countdown-sec', 'countdownSec', Number],
      ['set-effects', 'effects'], ['set-sync-interval', 'syncIntervalSec', Number],
      ['set-callout-density', 'calloutDensity'],
      ['set-callout-grouping', 'calloutGrouping'],
      ['set-callout-placement', 'calloutPlacement'],
      ['set-language', 'language'],
      ['set-beep-pattern', 'beepPattern'], ['set-chime-pattern', 'chimePattern'],
      ['set-resume-delay', 'resumeDelaySec', Number]
    ];
    map.forEach(function (entry) {
      var el = $(entry[0]);
      el.value = String(settings[entry[1]]);
      if (settingsBound) return;
      el.addEventListener('change', function () {
        settings[entry[1]] = entry[2] ? entry[2](el.value) : el.value;
        saveSettings(); applySettings();
        if (entry[1] === 'beepPattern') { beepCount(5); setTimeout(function () { beepCount(3); }, 350); }
        if (entry[1] === 'chimePattern') chime(false);
        if (entry[1] === 'syncIntervalSec') scheduleSync();
      });
    });
    var checks = [
      ['set-show-list', 'showList'], ['set-seconds', 'seconds'], ['set-hour12', 'hour12'],
      ['set-city-en', 'cityEn'], ['set-graticule', 'graticule'], ['set-terminator', 'terminator'],
      ['set-auto-focus', 'autoFocus'], ['set-sound', 'sound'], ['set-callouts', 'callouts'],
      ['set-bgm', 'bgm'], ['set-tick', 'tickSound'], ['set-intro', 'intro'], ['set-ui-fade', 'uiFade']
    ];
    checks.forEach(function (entry) {
      var el = $(entry[0]);
      el.checked = !!settings[entry[1]];
      if (settingsBound) return;
      el.addEventListener('change', function () {
        settings[entry[1]] = el.checked;
        saveSettings(); applySettings();
        if (entry[1] === 'sound' && el.checked) beepCount(3);
        if (entry[1] === 'bgm') updateBgm();
      });
    });
    var ranges = [
      ['set-rotation', 'rotationSpeed', 'val-rotation', function (v) { return v.toFixed(1) + t('°/秒', '°/s'); }],
      ['set-tilt', 'tilt', 'val-tilt', function (v) { return v + '°'; }]
    ];
    ranges.forEach(function (entry) {
      var el = $(entry[0]);
      el.value = settings[entry[1]];
      $(entry[2]).textContent = entry[3](Number(el.value));
      if (settingsBound) return;
      el.addEventListener('input', function () {
        settings[entry[1]] = Number(el.value);
        $(entry[2]).textContent = entry[3](Number(el.value));
        saveSettings();
      });
    });
    settingsBound = true;
  }

  function toggleSettings(force) {
    var show = force != null ? force
      : els.settings.classList.contains('ui-faded');
    els.settings.hidden = false;
    els.settings.classList.toggle('ui-faded', !show);
  }
  els.settingsButton.addEventListener('click', function () { toggleSettings(); });
  $('settings-close').addEventListener('click', function () { toggleSettings(false); });
  $('sync-now').addEventListener('click', function () { syncClock(); });
  $('settings-reset').addEventListener('click', function () {
    if (!window.confirm(t('設定をすべて初期化しますか？',
        'Reset all settings to defaults?'))) return;
    settings = Object.assign({}, DEFAULTS);
    saveSettings(); bindSettings(); applySettings(); scheduleSync();
    resetZoom();
    manualFocusOffset = null; manualFocusCenter = null;
  });

  // demo jumps
  function setDemo(targetDisplayMs) {
    demoShiftMs = targetDisplayMs - correctedNow();
    clearFx();
    groupsCache = null; lastListSecond = -1;
    els.demoBanner.hidden = false;
    prevNext = null;
    celebratedKeys = {};
  }
  $('demo-midnight').addEventListener('click', function () {
    var nowMs = displayNow();
    var next = TC.groupCities(CITIES, nowMs)[0];
    setDemo(nowMs + next.msUntil - 12000);
    toggleSettings(false);
  });
  $('demo-newyear').addEventListener('click', function () {
    // Jump to Dec 31 23:59:48 in the zone whose new year comes next:
    // the group with the largest offset that is still in the old year,
    // otherwise the next group overall.
    var nowMs = displayNow();
    var groups = TC.groupCities(CITIES, nowMs);
    var candidates = groups.filter(function (g) { return g.isNewYearNext; });
    var target;
    if (candidates.length) {
      target = nowMs + candidates[0].msUntil - 12000;
    } else {
      // No zone is on Dec 31 right now: synthesize next Jan 1 00:00 UTC+14.
      var d = new Date(nowMs);
      var jan1 = Date.UTC(d.getUTCFullYear() + 1, 0, 1) - 14 * 3600000;
      target = jan1 - 12000;
    }
    setDemo(target);
    toggleSettings(false);
  });
  $('demo-exit').addEventListener('click', function () {
    demoShiftMs = 0;
    clearFx();
    groupsCache = null; lastListSecond = -1;
    els.demoBanner.hidden = true;
    prevNext = null;
  });
  if (params.get('demo') === 'midnight') $('demo-midnight').click();
  if (params.get('demo') === 'newyear') $('demo-newyear').click();

  // hidden-UI reveal: pointer into the bottom-right corner
  document.addEventListener('pointermove', function (ev) {
    if (settings.uiMode !== 'hidden') return;
    var near = ev.clientX > window.innerWidth - 90 && ev.clientY > window.innerHeight - 90;
    els.settingsButton.classList.toggle('reveal', near);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.target.matches('input, select, textarea')) return;
    var key = ev.key.toLowerCase();
    if (key === 's') toggleSettings();
    else if (key === 'n') {
      settings.showNext = !settings.showNext;
      saveSettings(); applySettings();
    }
    else if (key === 'escape') toggleSettings(false);
    else if (key === 'h') {
      settings.uiMode = settings.uiMode === 'full' ? 'button'
        : settings.uiMode === 'button' ? 'hidden' : 'full';
      $('set-ui-mode').value = settings.uiMode;
      saveSettings(); applySettings();
    } else if (key === '+' || key === '=') {
      setManualZoom(manualZoom * 1.15);
    } else if (key === '-') {
      setManualZoom(manualZoom * 0.87);
    } else if (key === '0') {
      resetZoom();
    } else if (key === 'arrowleft') {
      stepTimezone(-1);
    } else if (key === 'arrowright') {
      stepTimezone(1);
    } else if (key === 'f') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
    }
  });

  // ---------- manual globe rotation / zoom ----------
  function resumeDeadline(fromPerf) {
    if (!settings.resumeDelaySec) return Infinity; // never auto-resume
    return (fromPerf != null ? fromPerf : perfNowMs()) +
      settings.resumeDelaySec * 1000;
  }
  var zoomSaveTimer = null;
  function setManualZoom(z) {
    manualZoom = Math.max(0.5, Math.min(2.6, z));
    if (els.zoomValue) els.zoomValue.textContent = Math.round(manualZoom * 100) + '%';
    var resetBtn = $('zoom-reset');
    if (resetBtn) resetBtn.disabled = Math.abs(manualZoom - 1) < 0.001;
    var slider = $('set-zoom');
    if (slider) slider.value = Math.round(manualZoom * 100);
    settings.zoomScale = manualZoom;
    if (zoomSaveTimer) clearTimeout(zoomSaveTimer);
    zoomSaveTimer = setTimeout(saveSettings, 250);
  }

  // Focus a timezone group (from buttons, list, or callout labels).
  var tzToastTimer = null;
  function focusTimezone(offsetMin, center) {
    manualFocusOffset = offsetMin;
    manualFocusCenter = center || null;
    manualFocusUntil = settings.resumeDelaySec === 0
      ? Infinity
      : perfNowMs() + Math.max(20000, settings.resumeDelaySec * 1000);
    manualUntilPerf = 0; // let the focus rotation run
    spinVelLon = 0; spinVelLat = 0;
    if (groupsCache && els.tzToast) {
      var g = groupsCache.find(function (x) { return x.offsetMin === offsetMin; });
      if (g) {
        var local = new Date(displayNow() + g.offsetMin * 60000);
        var time = TC.formatClock({
          hour: local.getUTCHours(), minute: local.getUTCMinutes(),
          second: local.getUTCSeconds()
        }, { seconds: settings.seconds, hour12: settings.hour12 });
        els.tzToast.textContent = g.label + '  ' + time + '  ' +
          cityJoin(g.cities.slice(0, 4).map(cityName)) +
          (g.cities.length > 4 ? ' +' + (g.cities.length - 4) : '');
        els.tzToast.hidden = false;
        if (tzToastTimer) clearTimeout(tzToastTimer);
        tzToastTimer = setTimeout(function () { els.tzToast.hidden = true; }, 2600);
      }
    }
  }
  // Step through timezones in midnight order (soonest first).
  function stepTimezone(dir) {
    if (!groupsCache || !groupsCache.length) return;
    var idx = 0;
    if (manualFocusOffset != null && perfNowMs() < manualFocusUntil) {
      var found = groupsCache.findIndex(function (g) {
        return g.offsetMin === manualFocusOffset;
      });
      if (found >= 0) idx = found;
    }
    var next = groupsCache[(idx + dir + groupsCache.length) % groupsCache.length];
    focusTimezone(next.offsetMin, null);
  }
  function resetZoom() {
    setManualZoom(1);
    spinVelLon = 0; spinVelLat = 0;
    manualUntilPerf = 0;
  }
  function focusCalloutAt(x, y) {
    for (var i = lastCalloutBoxes.length - 1; i >= 0; i--) {
      var b = lastCalloutBoxes[i];
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        focusTimezone(b.offsetMin, b.lon != null
          ? { lon: b.lon, lat: Math.max(-40, Math.min(50, b.lat * 0.8)) }
          : null);
        return true;
      }
    }
    return false;
  }

  els.globe.style.cursor = 'grab';
  els.globe.style.touchAction = 'none';
  var activePointers = new Map();
  var pinchStartDist = 0, pinchStartZoom = 1;
  var downX = 0, downY = 0, downT = 0, downMoved = false;
  var lastTapT = 0, lastTapX = 0, lastTapY = 0;

  els.globe.addEventListener('pointerdown', function (ev) {
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    els.globe.setPointerCapture(ev.pointerId);
    if (activePointers.size === 2) {
      var pts = Array.from(activePointers.values());
      pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      pinchStartZoom = manualZoom;
      dragging = false;
    } else if (activePointers.size === 1) {
      dragging = true;
      dragLastX = ev.clientX; dragLastY = ev.clientY;
      dragLastT = performance.now();
      downX = ev.clientX; downY = ev.clientY; downT = performance.now();
      downMoved = false;
      spinVelLon = 0; spinVelLat = 0;
      els.globe.style.cursor = 'grabbing';
    }
  });
  els.globe.addEventListener('pointermove', function (ev) {
    if (!activePointers.has(ev.pointerId)) return;
    activePointers.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    if (activePointers.size === 2) {
      var pts = Array.from(activePointers.values());
      var dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (pinchStartDist > 0) setManualZoom(pinchStartZoom * dist / pinchStartDist);
      manualUntilPerf = resumeDeadline();
      return;
    }
    if (!dragging) return;
    if (Math.hypot(ev.clientX - downX, ev.clientY - downY) > 6) downMoved = true;
    var now = performance.now();
    var dx = ev.clientX - dragLastX;
    var dy = ev.clientY - dragLastY;
    var k = 110 / Math.max(120, view.radius * zoom * manualZoom); // deg per px
    centerLon = ((centerLon - dx * k + 540) % 360) - 180;
    centerLat = Math.max(-62, Math.min(62, centerLat + dy * k));
    var dtSec = Math.max(1, now - dragLastT) / 1000;
    spinVelLon = -dx * k / dtSec;
    spinVelLat = dy * k / dtSec;
    dragLastX = ev.clientX; dragLastY = ev.clientY; dragLastT = now;
    manualUntilPerf = resumeDeadline(now);
  });
  function endPointer(ev) {
    var wasPinching = activePointers.size >= 2;
    activePointers.delete(ev.pointerId);
    if (activePointers.size === 1) {
      // Pinch -> single finger: resume dragging from the remaining point.
      var pt = Array.from(activePointers.values())[0];
      dragging = true;
      dragLastX = pt.x; dragLastY = pt.y; dragLastT = performance.now();
      downMoved = true;
      return;
    }
    if (activePointers.size > 0) return;
    var wasDragging = dragging;
    dragging = false;
    els.globe.style.cursor = 'grab';
    spinVelLon = Math.max(-90, Math.min(90, spinVelLon));
    spinVelLat = Math.max(-45, Math.min(45, spinVelLat));
    manualUntilPerf = resumeDeadline();
    // Double-tap (touch): focus a callout, or reset zoom elsewhere.
    if (ev.type === 'pointerup' && ev.pointerType === 'touch' &&
        wasDragging && !wasPinching && !downMoved &&
        performance.now() - downT < 350) {
      var now = performance.now();
      if (now - lastTapT < 380 &&
          Math.hypot(ev.clientX - lastTapX, ev.clientY - lastTapY) < 44) {
        if (!focusCalloutAt(ev.clientX, ev.clientY)) resetZoom();
        lastTapT = 0;
      } else {
        lastTapT = now; lastTapX = ev.clientX; lastTapY = ev.clientY;
      }
    }
  }
  els.globe.addEventListener('pointerup', endPointer);
  els.globe.addEventListener('pointercancel', endPointer);
  els.globe.addEventListener('wheel', function (ev) {
    ev.preventDefault();
    setManualZoom(manualZoom * (ev.deltaY < 0 ? 1.09 : 0.92));
    manualUntilPerf = resumeDeadline();
  }, { passive: false });
  els.globe.addEventListener('dblclick', function (ev) {
    // Double-click a callout label to focus it; elsewhere resets zoom.
    if (!focusCalloutAt(ev.clientX, ev.clientY)) resetZoom();
  });

  $('zoom-in').addEventListener('click', function () {
    setManualZoom(manualZoom * 1.25);
    manualUntilPerf = resumeDeadline();
  });
  $('zoom-out').addEventListener('click', function () {
    setManualZoom(manualZoom * 0.8);
    manualUntilPerf = resumeDeadline();
  });
  $('zoom-reset').addEventListener('click', resetZoom);
  $('fullscreen-toggle').addEventListener('click', function () {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(function () {});
  });
  document.addEventListener('fullscreenchange', function () {
    $('fullscreen-toggle').classList.toggle('off', !!document.fullscreenElement);
  });
  $('tz-prev').addEventListener('click', function () { stepTimezone(-1); });
  $('tz-next').addEventListener('click', function () { stepTimezone(1); });
  $('next-close').addEventListener('click', function () {
    settings.showNext = false;
    saveSettings(); applySettings(); bindSettings();
  });
  $('tz-close').addEventListener('click', function () {
    settings.showList = false;
    saveSettings(); applySettings(); bindSettings();
  });
  els.nextToggle.addEventListener('click', function () {
    settings.showNext = !settings.showNext;
    saveSettings(); applySettings();
  });
  $('list-toggle').addEventListener('click', function () {
    settings.showList = !settings.showList;
    saveSettings(); applySettings(); bindSettings();
  });
  $('set-zoom').addEventListener('input', function (ev) {
    setManualZoom(Number(ev.target.value) / 100);
    manualUntilPerf = resumeDeadline();
  });

  // Device-appropriate control hints; follow primary-pointer changes
  // (e.g. a mouse connected to a tablet) without a reload.
  function applyDeviceMode() {
    isTouchDevice = coarsePointer.matches;
    document.body.dataset.device = isTouchDevice ? 'touch' : 'mouse';
    if (els.hint) {
      els.hint.textContent = isTouchDevice
        ? t('スワイプ: 地球を回す / ピンチ: 拡大縮小 / ラベルをダブルタップ: フォーカス',
            'Swipe: rotate / Pinch: zoom / Double-tap a label: focus')
        : t('ドラッグ: 地球を回す / ホイール: 拡大縮小 / ラベルをダブルクリック: フォーカス / S: 設定 / H: UI切替 / F: 全画面',
            'Drag: rotate / Wheel: zoom / Double-click a label: focus / S: settings / H: UI / F: fullscreen');
    }
  }
  applyDeviceMode();
  if (coarsePointer.addEventListener) {
    coarsePointer.addEventListener('change', applyDeviceMode);
  }

  // ---------- boot ----------
  (function showVersion() {
    var v = window.APP_VERSION || 'dev';
    var el = $('version-line');
    if (el) el.textContent = 'MIDNIGHT GLOBE ' + v;
    var link = $('versions-link');
    if (link) {
      var dir = location.pathname.replace(/[^/]*$/, '');
      var base = /\/(canary|latest|v[0-9][^/]*)\/$/.test(dir) ? dir + '../' : dir;
      link.href = base + 'versions.html';
    }
  })();
  // Recording hooks for the intro video (tools/make-intro-video.mjs).
  // Only present in builds made with MG_RECORD=1; normal builds have
  // window.MG_RECORD_HOOKS === false and expose nothing.
  if (window.MG_RECORD_HOOKS) {
    window.__mgRecord = {
      // Jump the displayed time (the real corrected clock keeps running
      // underneath; this only shifts what is shown, like demo mode).
      setTime: function (ms) {
        recordShiftMs = ms - correctedNow() - demoShiftMs;
        prevNext = null;
        celebratedKeys = {};
        groupsCache = null;
      },
      setCenter: function (lon, lat) {
        centerLon = lon;
        if (lat != null) centerLat = lat;
      },
      setZoom: function (z) { setManualZoom(z); },
      // Merge settings without persisting them to localStorage.
      setSettings: function (partial) {
        Object.assign(settings, partial);
        applySettings();
      },
      focusOffset: function (offsetMin, seconds) {
        manualFocusOffset = offsetMin;
        manualFocusCenter = null;
        manualFocusUntil = perfNowMs() + (seconds || 30) * 1000;
      },
      clearCelebration: function () { clearFx(); },
      replayIntro: function () {
        introStartPerf = perfNowMs();
        document.body.style.setProperty('--intro-opacity', '0');
        updateIntro(introStartPerf);
      },
      // Deterministic frame stepping for smooth 30fps capture:
      // beginStepping() freezes the performance clock, each step()
      // advances it and renders exactly one frame.
      beginStepping: function () {
        var now = correctedNow();
        recordPerf = performance.now();
        clock.baseCorrected = now;
        clock.basePerf = recordPerf;
        lastFrame = recordPerf;
      },
      step: function (dtMs) {
        if (recordPerf == null) this.beginStepping();
        recordPerf += dtMs;
        frame();
      },
      endStepping: function () {
        var now = correctedNow();
        recordPerf = null;
        clock.baseCorrected = now;
        clock.basePerf = performance.now();
        lastFrame = clock.basePerf;
        requestAnimationFrame(frame);
      },
      startAudio: function () { ensureAudio(); updateBgm(); },
      audioStream: function () {
        ensureAudio();
        return recordStreamDest ? recordStreamDest.stream : null;
      },
      state: function () {
        return { centerLon: centerLon, centerLat: centerLat,
                 displayNow: displayNow(), particles: particles.length,
                 fxQuality: fxQuality,
                 labels: Object.keys(labelFades).map(function (k) {
                   var e = labelFades[k];
                   return { k: k, a: e.alpha, bx: e.snap && e.snap.bx,
                            by: e.snap && e.snap.by, w: e.snap && e.snap.w };
                 }) };
      }
    };
  }
  bindSettings();
  setManualZoom(settings.zoomScale || 1);
  applySettings();
  if (introWanted()) {
    introStartPerf = perfNowMs();
    document.body.style.setProperty('--intro-opacity', '0');
    updateIntro(introStartPerf);
  }
  renderSyncStatus();
  syncClock();
  scheduleSync();
  requestAnimationFrame(frame);
})();
