// MIDNIGHT GLOBE main app: corrected clock, rotating dotted globe,
// per-timezone midnight countdown, focus + celebration effects, settings.
(function () {
  'use strict';
  var TC = window.TimeCore;
  var CITIES = window.CITIES;

  // ---------- settings ----------
  var DEFAULTS = {
    uiMode: 'full', accent: 'cyan', showList: true, listSort: 'soon',
    seconds: true, hour12: false, cityEn: false,
    rotationSpeed: 1.6, tilt: 16, graticule: true, terminator: true,
    autoFocus: true, focusLeadSec: 120,
    callouts: true, calloutDensity: 'all', calloutGrouping: 'group',
    countdownSec: 10, effects: 'normal', sound: false,
    syncIntervalSec: 60
  };
  var settings = Object.assign({}, DEFAULTS);
  try {
    var saved = JSON.parse(localStorage.getItem('midnight-globe-settings-v1') || '{}');
    Object.keys(DEFAULTS).forEach(function (k) { if (k in saved) settings[k] = saved[k]; });
  } catch (e) { /* private mode etc. */ }
  var params = new URLSearchParams(location.search);
  if (['full', 'button', 'hidden'].indexOf(params.get('ui')) >= 0) settings.uiMode = params.get('ui');

  function saveSettings() {
    try { localStorage.setItem('midnight-globe-settings-v1', JSON.stringify(settings)); } catch (e) {}
  }

  // ---------- corrected clock ----------
  // correctionMs is added to Date.now(). Between syncs we ride on
  // performance.now() so system clock jumps do not disturb the countdown.
  var clock = {
    correctionMs: 0, synced: false, source: null, rttMs: null,
    lastSyncAt: null, basePerf: performance.now(), baseCorrected: Date.now(),
    syncing: false
  };
  function correctedNow() {
    return clock.baseCorrected + (performance.now() - clock.basePerf);
  }
  var demoShiftMs = 0;
  function displayNow() { return correctedNow() + demoShiftMs; }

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
      clock.basePerf = performance.now();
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
    zoomValue: $('zoom-value'), hint: $('control-hint')
  };

  function cityName(city) { return settings.cityEn ? city.en : city.name; }
  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function renderSyncStatus() {
    if (clock.synced) {
      var sign = clock.correctionMs >= 0 ? '+' : '';
      els.syncStatus.textContent = '✓ ' + clock.source + ' 同期済み（補正 ' + sign +
        Math.round(clock.correctionMs) + 'ms）';
      els.syncStatus.className = 'sync-status ok';
      els.syncDetail.textContent =
        'ソース: ' + clock.source + ' / RTT ' + clock.rttMs + 'ms（誤差目安 ±' +
        Math.round(clock.rttMs / 2) + 'ms）\n補正量: ' + sign + Math.round(clock.correctionMs) +
        'ms / 最終同期 ' + clock.lastSyncAt.toLocaleTimeString('ja-JP');
    } else {
      els.syncStatus.textContent = '⚠ 外部API未接続 — PC時刻を使用中';
      els.syncStatus.className = 'sync-status warn';
      els.syncDetail.textContent = '外部APIに接続できていないため、PCの時刻をそのまま使っています。';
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
          landDots.push({ lat: lat, lon: -180 + c * g.step });
        }
      }
    });
  })();

  // ---------- globe rendering ----------
  var gtx = els.globe.getContext('2d');
  var ftx = els.fx.getContext('2d');
  var view = { w: 0, h: 0, cx: 0, cy: 0, radius: 0, dpr: 1 };
  var centerLon = 139.7; // start looking at Japan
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
      view.cx = view.w / 2; view.cy = view.h * 0.40;
      view.radius = Math.min(view.w * 0.40, view.h * 0.29);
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
    var phi = lat * DEG, lam = (lon - centerLon) * DEG;
    var phi0 = centerLat * DEG;
    var cosc = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam);
    if (cosc < 0.02) return null;
    var r = view.radius * zoom * manualZoom;
    return {
      x: view.cx + r * Math.cos(phi) * Math.sin(lam),
      y: view.cy - r * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam)),
      depth: cosc
    };
  }

  function drawGlobe(nowMs, focusGroup, focusStrength, groups) {
    var rgb = ACCENT_RGB[settings.accent] || ACCENT_RGB.cyan;
    var r = view.radius * zoom * manualZoom;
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

    // atmosphere + ocean disc
    var glow = gtx.createRadialGradient(view.cx, view.cy, r * 0.92, view.cx, view.cy, r * 1.22);
    glow.addColorStop(0, rgba(rgb, 0.20));
    glow.addColorStop(0.55, rgba(rgb, 0.07));
    glow.addColorStop(1, rgba(rgb, 0));
    gtx.fillStyle = glow;
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r * 1.22, 0, Math.PI * 2); gtx.fill();

    var ocean = gtx.createRadialGradient(
      view.cx - r * 0.35, view.cy - r * 0.4, r * 0.1, view.cx, view.cy, r);
    ocean.addColorStop(0, 'rgba(14,52,96,0.92)');
    ocean.addColorStop(0.7, 'rgba(6,28,58,0.94)');
    ocean.addColorStop(1, 'rgba(2,12,30,0.97)');
    gtx.fillStyle = ocean;
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r, 0, Math.PI * 2); gtx.fill();

    gtx.save();
    gtx.beginPath(); gtx.arc(view.cx, view.cy, r, 0, Math.PI * 2); gtx.clip();

    // graticule
    if (settings.graticule) {
      gtx.strokeStyle = rgba(rgb, 0.13);
      gtx.lineWidth = 1;
      var lat, lon, p, started;
      for (lat = -60; lat <= 75; lat += 15) {
        gtx.beginPath(); started = false;
        for (lon = -180; lon <= 180; lon += 3) {
          p = project(lat, lon);
          if (p) { if (!started) { gtx.moveTo(p.x, p.y); started = true; } else gtx.lineTo(p.x, p.y); }
          else started = false;
        }
        gtx.stroke();
      }
      for (lon = -180; lon < 180; lon += 15) {
        gtx.beginPath(); started = false;
        for (lat = -85; lat <= 85; lat += 3) {
          p = project(lat, lon);
          if (p) { if (!started) { gtx.moveTo(p.x, p.y); started = true; } else gtx.lineTo(p.x, p.y); }
          else started = false;
        }
        gtx.stroke();
      }
    }

    // focus timezone band: the longitude wedge that is about to hit 00:00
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

    // land dots, shaded by depth and by day/night
    var utcDate = new Date(nowMs);
    var sunLon = 180 - (utcDate.getUTCHours() + utcDate.getUTCMinutes() / 60) * 15;
    var dotR = Math.max(1.1, r / 330);
    for (var d = 0; d < landDots.length; d++) {
      var dot = landDots[d];
      p = project(dot.lat, dot.lon);
      if (!p) continue;
      var alpha = 0.25 + 0.75 * p.depth;
      if (settings.terminator) {
        var cosSun = Math.cos((dot.lon - sunLon) * DEG) * Math.cos(dot.lat * DEG);
        alpha *= 0.35 + 0.65 * Math.max(0, Math.min(1, (cosSun + 0.25) / 0.9));
      }
      gtx.fillStyle = rgba(rgb, alpha * 0.9);
      gtx.beginPath();
      gtx.arc(p.x, p.y, dotR * (0.6 + 0.6 * p.depth), 0, Math.PI * 2);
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
  function drawCallouts(groups, focusGroup, nowMs, rgb, r) {
    lastCalloutBoxes = [];
    if (!settings.callouts) return;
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
    var minGap = separate ? 34 : 40;

    if (separate) {
      // Too many labels to show all: keep the important / front-facing
      // ones, skip labels that would overlap on the same side. Zooming
      // in or rotating brings the skipped ones into view. Skipped cities
      // still get a small anchor dot.
      var accepted = [];
      items.sort(function (a, b) {
        return (b.hot - a.hot) || (b.anchor.depth - a.anchor.depth);
      }).forEach(function (it) {
        it.y = Math.max(topLimit, Math.min(bottomLimit, it.y));
        var side = it.x < view.cx ? -1 : 1;
        var clash = accepted.some(function (a) {
          return (a.x < view.cx ? -1 : 1) === side &&
            Math.abs(a.y - it.y) < minGap;
        });
        if (clash && !it.hot) { it.skipped = true; return; }
        accepted.push(it);
      });
      items.forEach(function (it) {
        if (!it.skipped) return;
        gtx.beginPath();
        gtx.arc(it.anchor.x, it.anchor.y, 2, 0, Math.PI * 2);
        gtx.fillStyle = rgba(rgb, 0.55);
        gtx.fill();
      });
      items = accepted;
    } else {
      // Resolve vertical overlaps separately on each side.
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
    }

    gtx.font = '600 12.5px ui-monospace, Consolas, monospace';
    items.forEach(function (it) {
      var g = it.group;
      var local = new Date(nowMs + g.offsetMin * 60000);
      var time = TC.formatClock({
        hour: local.getUTCHours(), minute: local.getUTCMinutes(),
        second: local.getUTCSeconds()
      }, { seconds: settings.seconds, hour12: settings.hour12 });
      var line1, line2;
      if (it.city) {
        line1 = cityName(it.city) + '  ' + time;
        line2 = g.label + ' / ' + it.city.tz;
      } else {
        line1 = g.label + '  ' + time;
        line2 = g.cities.slice(0, 3).map(cityName).join('・') +
          (g.cities.length > 3 ? ' +' + (g.cities.length - 3) : '');
      }
      var w = Math.max(gtx.measureText(line1).width, gtx.measureText(line2).width) + 20;
      var h = separate ? 34 : 38;
      var bx = Math.max(8, Math.min(view.w - w - 8, it.x - w / 2));
      var by = it.y - h / 2;
      lastCalloutBoxes.push({
        x: bx, y: by, w: w, h: h, offsetMin: g.offsetMin,
        lon: it.city ? it.city.lon : null,
        lat: it.city ? it.city.lat : null
      });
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
      gtx.beginPath();
      gtx.arc(it.anchor.x, it.anchor.y, it.hot ? 3.6 : 2.4, 0, Math.PI * 2);
      gtx.fillStyle = it.hot ? '#ffffff' : rgba(rgb, 0.8);
      gtx.fill();

      gtx.beginPath();
      if (gtx.roundRect) gtx.roundRect(bx, by, w, h, 8); else gtx.rect(bx, by, w, h);
      gtx.fillStyle = it.hot ? 'rgba(4,26,48,0.92)' : 'rgba(2,12,27,0.78)';
      gtx.fill();
      gtx.strokeStyle = rgba(rgb, it.hot ? 0.95 : 0.35);
      gtx.lineWidth = it.hot ? 1.5 : 1;
      gtx.stroke();
      gtx.fillStyle = it.hot ? '#ffffff' : 'rgba(226,243,255,0.92)';
      gtx.fillText(line1, bx + 10, by + h / 2 - 2);
      gtx.font = '11px sans-serif';
      gtx.fillStyle = 'rgba(150,185,210,0.95)';
      gtx.fillText(line2, bx + 10, by + h / 2 + 12);
      gtx.font = '600 12.5px ui-monospace, Consolas, monospace';
    });
  }

  // ---------- fireworks ----------
  var particles = [];
  var rockets = [];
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
    els.celebration.hidden = true;
  }

  function launchFirework(big) {
    var rgb = celebrationNewYear && Math.random() < 0.6
      ? [251, 191, 36]
      : (ACCENT_RGB[settings.accent] || ACCENT_RGB.cyan);
    if (Math.random() < 0.3) rgb = [255, 255, 255];
    rockets.push({
      x: view.w * (0.15 + Math.random() * 0.7),
      y: view.h + 10,
      vy: -(view.h * (0.011 + Math.random() * 0.005)),
      targetY: view.h * (0.12 + Math.random() * 0.38),
      rgb: rgb, big: big
    });
  }
  function explode(rocket) {
    var count = (rocket.big ? 150 : 85) * (settings.effects === 'max' ? 1.5 : settings.effects === 'low' ? 0.55 : 1);
    for (var i = 0; i < count; i++) {
      var angle = Math.random() * Math.PI * 2;
      var speed = Math.pow(Math.random(), 0.5) * (rocket.big ? 7.5 : 5.2);
      particles.push({
        x: rocket.x, y: rocket.y,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        life: 1, decay: 0.006 + Math.random() * 0.011,
        rgb: rocket.rgb, size: 1.4 + Math.random() * 2.2
      });
    }
  }
  function drawFx(nowMs, perfNow) {
    ftx.clearRect(0, 0, view.w, view.h);
    if (celebrationNewYear && perfNow < celebrationUntilPerf) {
      var rate = celebrationNewYear ? 0.30 : 0.16;
      if (settings.effects === 'max') rate *= 1.8;
      if (settings.effects === 'low') rate *= 0.45;
      if (Math.random() < rate) launchFirework(celebrationNewYear);
    }
    rockets = rockets.filter(function (rk) {
      rk.y += rk.vy; rk.vy += 0.06;
      ftx.fillStyle = rgba(rk.rgb, 0.95);
      ftx.beginPath(); ftx.arc(rk.x, rk.y, 2.4, 0, Math.PI * 2); ftx.fill();
      if (rk.y <= rk.targetY || rk.vy >= -1) { explode(rk); return false; }
      return true;
    });
    particles = particles.filter(function (pt) {
      pt.x += pt.vx; pt.y += pt.vy;
      pt.vx *= 0.985; pt.vy = pt.vy * 0.985 + 0.045;
      pt.life -= pt.decay;
      if (pt.life <= 0) return false;
      ftx.fillStyle = rgba(pt.rgb, Math.max(0, pt.life));
      ftx.shadowColor = rgba(pt.rgb, 0.9); ftx.shadowBlur = 8;
      ftx.beginPath(); ftx.arc(pt.x, pt.y, pt.size * pt.life + 0.4, 0, Math.PI * 2); ftx.fill();
      ftx.shadowBlur = 0;
      return true;
    });
    // confetti for new year
    if (celebrationNewYear && perfNow < celebrationUntilPerf && Math.random() < 0.5) {
      particles.push({
        x: Math.random() * view.w, y: -8,
        vx: (Math.random() - 0.5) * 1.6, vy: 1.6 + Math.random() * 2.2,
        life: 1, decay: 0.0028,
        rgb: [[251,191,36],[34,211,238],[240,171,252],[255,255,255]][Math.floor(Math.random() * 4)],
        size: 2.6
      });
    }
  }

  // ---------- sound ----------
  var audioCtx = null;
  function beep(freq, durMs, gainValue) {
    if (!settings.sound) return;
    try {
      if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === 'suspended') audioCtx.resume();
      var osc = audioCtx.createOscillator();
      var gain = audioCtx.createGain();
      osc.type = 'sine'; osc.frequency.value = freq;
      gain.gain.setValueAtTime(gainValue || 0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + durMs / 1000);
      osc.connect(gain).connect(audioCtx.destination);
      osc.start(); osc.stop(audioCtx.currentTime + durMs / 1000);
    } catch (e) { /* audio unavailable */ }
  }
  function chime(newYear) {
    if (!settings.sound) return;
    var notes = newYear ? [523.25, 659.25, 783.99, 1046.5, 1318.5] : [659.25, 783.99, 1046.5];
    notes.forEach(function (f, i) { setTimeout(function () { beep(f, 900, 0.14); }, i * 160); });
  }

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

    els.nextOffset.textContent = next.label + ' の0時まで';
    els.nextCountdown.textContent = TC.formatDuration(next.msUntil);
    els.nextCountdown.className = 'next-countdown' + (next.msUntil < 60000 ? ' urgent' : '');

    var local = new Date();
    els.localClock.textContent = 'PC時刻 ' + local.toLocaleTimeString('ja-JP', { hour12: false }) +
      (demoShiftMs ? ' / デモ表示中' : '');
    els.focusStatus.textContent = focusGroup
      ? '◉ FOCUS ' + focusGroup.label + ' — ' + focusGroup.cities.map(cityName).join('・')
      : '';

    // timezone list refreshes once per second
    var sec = Math.floor(nowMs / 1000);
    if (sec !== lastListSecond) {
      lastListSecond = sec;
      var first = next.cities[0].parts;
      els.nextDate.innerHTML = esc(cityName(next.cities[0])) + ' 現地 ' +
        first.year + '/' + first.month + '/' + first.day +
        (next.isNewYearNext ? '<span class="new-year-badge">🎍 新年</span>' : '');
      els.nextCities.innerHTML = cityCardsHtml(next, nowMs);
      els.nextAfter.innerHTML = groups.slice(1, 4).map(function (g) {
        return '次は <b>' + esc(g.label) + '</b>（' +
          g.cities.slice(0, 3).map(cityName).map(esc).join('・') +
          (g.cities.length > 3 ? ' 他' : '') + '）あと <b>' + TC.formatDuration(g.msUntil) + '</b>';
      }).join('<br>');
      var scrollTop = els.tzList.scrollTop;
      els.tzPanel.hidden = !settings.showList;
      els.tzCount.textContent = groups.length + ' zones';
      var ordered = settings.listSort === 'offset'
        ? groups.slice().sort(function (a, b) { return b.offsetMin - a.offsetMin; })
        : groups;
      els.tzList.innerHTML = ordered.map(function (g) {
        var names = g.cities.slice(0, 3).map(cityName).map(esc).join('・');
        var more = g.cities.length > 3 ? ' <span class="more">+' + (g.cities.length - 3) + '</span>' : '';
        var cls = 'tz-row' + (g === next ? ' next' : '') + (g === focusGroup ? ' focused' : '');
        return '<div class="' + cls + '" role="listitem" data-offset="' + g.offsetMin + '" title="クリックで地球を向ける">' +
          '<div class="tz-offset">' + g.label.replace('UTC', '') + '</div>' +
          '<div class="tz-cities">' + names + more + (g.isNewYearNext ? ' 🎍' : '') + '</div>' +
          '<div class="tz-times"><div class="tz-now">' +
            TC.formatClock(g.cities[0].parts, { seconds: settings.seconds, hour12: settings.hour12 }) +
          '</div><div class="tz-until">0時まで ' + TC.formatDuration(g.msUntil) + '</div></div></div>';
      }).join('');
      els.tzList.scrollTop = scrollTop;
    }
  }

  els.tzList.addEventListener('click', function (ev) {
    var row = ev.target.closest('.tz-row');
    if (!row) return;
    manualFocusOffset = Number(row.dataset.offset);
    manualFocusCenter = null;
    manualFocusUntil = performance.now() + 15000;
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
    celebrationUntilPerf = performance.now() + durSec * 1000;
    celebrationShownUntilPerf = performance.now() +
      (celebrationNewYear ? 9000 : 4000);
    els.celebration.hidden = false;
    els.celebration.className = celebrationNewYear ? 'new-year' : '';
    els.celebrationTitle.textContent = celebrationNewYear ? 'HAPPY NEW YEAR' : '00:00';
    var year = group.cities[0].parts.year;
    els.celebrationSub.textContent = celebrationNewYear
      ? year + '年 — ' + group.label + ' の地域が新年を迎えました'
      : group.label + ' の地域が0時を迎えました';
    els.celebrationCities.innerHTML = cityCardsHtml(group, nowMs);
    if (celebrationNewYear) {
      els.flash.style.transition = 'none';
      els.flash.style.opacity = settings.effects === 'low' ? '0.25' : '0.55';
      requestAnimationFrame(function () {
        els.flash.style.transition = 'opacity 900ms ease-out';
        els.flash.style.opacity = '0';
      });
      for (var i = 0; i < 7; i++) {
        setTimeout(function () { launchFirework(true); }, i * 220);
      }
    }
    chime(celebrationNewYear);
  }

  // ---------- main loop ----------
  var lastFrame = performance.now();
  var groupsCache = null;
  var groupsCacheAt = 0;
  function frame() {
    requestAnimationFrame(frame);
    var perfNow = performance.now();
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

    // midnight crossing detection: previous next group was about to hit 0
    // and its msUntil has now wrapped to almost a full day.
    if (prevNext && prevNext.msUntil < 1500) {
      var same = groups.find(function (g) { return g.offsetMin === prevNext.offsetMin; });
      if (same && same.msUntil > TC.DAY_MS - 5000) {
        var key = same.offsetMin + '@' + Math.floor(nowMs / TC.DAY_MS);
        if (!celebratedKeys[key]) {
          celebratedKeys[key] = true;
          // groupCities at the crossing already shows the new date; the
          // new-year flag for the celebration is "today is Jan 1 locally".
          var p = same.cities[0].parts;
          startCelebration(Object.assign({}, same, {
            isNewYearNext: p.month === 1 && p.day === 1
          }), nowMs);
        }
      }
    }
    prevNext = { offsetMin: next.offsetMin, msUntil: next.msUntil };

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
      els.countdown.hidden = false;
      if (shown !== lastCountdownShown) {
        lastCountdownShown = shown;
        els.countdownNumber.textContent = shown;
        els.countdownNumber.classList.remove('tick');
        void els.countdownNumber.offsetWidth;
        els.countdownNumber.classList.add('tick');
        beep(shown <= 3 ? 880 : 587.33, 180, 0.10);
        els.countdownLabel.textContent = next.label + ' の0時まで' +
          (next.isNewYearNext ? ' — 新年まで' : '');
        els.countdownCities.innerHTML = cityCardsHtml(next, nowMs);
      }
    } else {
      els.countdown.hidden = true;
      lastCountdownShown = null;
    }

    // Celebration overlay: keep its city clocks ticking (they used to be
    // frozen at 00:00:00) and hide it on a performance.now() deadline.
    if (celebrationGroup) {
      if (perfNow >= celebrationShownUntilPerf) {
        els.celebration.hidden = true;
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
    drawFx(nowMs, perfNow);
    renderHud(nowMs, groups, focusGroup);
  }

  // ---------- settings UI ----------
  function applySettings() {
    document.body.dataset.ui = settings.uiMode;
    document.body.dataset.accent = settings.accent;
    els.tzPanel.hidden = !settings.showList;
    lastListSecond = -1;
  }
  var settingsBound = false;
  function bindSettings() {
    var map = [
      ['set-ui-mode', 'uiMode'], ['set-accent', 'accent'], ['set-list-sort', 'listSort'],
      ['set-focus-lead', 'focusLeadSec', Number], ['set-countdown-sec', 'countdownSec', Number],
      ['set-effects', 'effects'], ['set-sync-interval', 'syncIntervalSec', Number],
      ['set-callout-density', 'calloutDensity'],
      ['set-callout-grouping', 'calloutGrouping']
    ];
    map.forEach(function (entry) {
      var el = $(entry[0]);
      el.value = String(settings[entry[1]]);
      if (settingsBound) return;
      el.addEventListener('change', function () {
        settings[entry[1]] = entry[2] ? entry[2](el.value) : el.value;
        saveSettings(); applySettings();
        if (entry[1] === 'syncIntervalSec') scheduleSync();
      });
    });
    var checks = [
      ['set-show-list', 'showList'], ['set-seconds', 'seconds'], ['set-hour12', 'hour12'],
      ['set-city-en', 'cityEn'], ['set-graticule', 'graticule'], ['set-terminator', 'terminator'],
      ['set-auto-focus', 'autoFocus'], ['set-sound', 'sound'], ['set-callouts', 'callouts']
    ];
    checks.forEach(function (entry) {
      var el = $(entry[0]);
      el.checked = !!settings[entry[1]];
      if (settingsBound) return;
      el.addEventListener('change', function () {
        settings[entry[1]] = el.checked;
        saveSettings(); applySettings();
        if (entry[1] === 'sound' && el.checked) beep(880, 150, 0.1);
      });
    });
    var ranges = [
      ['set-rotation', 'rotationSpeed', 'val-rotation', function (v) { return v.toFixed(1) + '°/秒'; }],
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
    els.settings.hidden = force != null ? !force : !els.settings.hidden;
  }
  els.settingsButton.addEventListener('click', function () { toggleSettings(); });
  $('settings-close').addEventListener('click', function () { toggleSettings(false); });
  $('sync-now').addEventListener('click', function () { syncClock(); });
  $('settings-reset').addEventListener('click', function () {
    settings = Object.assign({}, DEFAULTS);
    saveSettings(); bindSettings(); applySettings(); scheduleSync();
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
    } else if (key === 'f') {
      if (document.fullscreenElement) document.exitFullscreen();
      else document.documentElement.requestFullscreen().catch(function () {});
    }
  });

  // ---------- manual globe rotation / zoom ----------
  function setManualZoom(z) {
    manualZoom = Math.max(0.5, Math.min(2.6, z));
    if (els.zoomValue) els.zoomValue.textContent = Math.round(manualZoom * 100) + '%';
    var slider = $('set-zoom');
    if (slider) slider.value = Math.round(manualZoom * 100);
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
        manualFocusOffset = b.offsetMin;
        manualFocusCenter = b.lon != null
          ? { lon: b.lon, lat: Math.max(-40, Math.min(50, b.lat * 0.8)) }
          : null;
        manualFocusUntil = performance.now() + 20000;
        manualUntilPerf = 0; // let the focus rotation run
        spinVelLon = 0; spinVelLat = 0;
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
      manualUntilPerf = performance.now() + 8000;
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
    manualUntilPerf = now + 8000;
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
    manualUntilPerf = performance.now() + 8000;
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
    manualUntilPerf = performance.now() + 8000;
  }, { passive: false });
  els.globe.addEventListener('dblclick', function (ev) {
    // Double-click a callout label to focus it; elsewhere resets zoom.
    if (!focusCalloutAt(ev.clientX, ev.clientY)) resetZoom();
  });

  $('zoom-in').addEventListener('click', function () {
    setManualZoom(manualZoom * 1.25);
    manualUntilPerf = performance.now() + 8000;
  });
  $('zoom-out').addEventListener('click', function () {
    setManualZoom(manualZoom * 0.8);
    manualUntilPerf = performance.now() + 8000;
  });
  $('zoom-reset').addEventListener('click', resetZoom);
  $('set-zoom').addEventListener('input', function (ev) {
    setManualZoom(Number(ev.target.value) / 100);
    manualUntilPerf = performance.now() + 8000;
  });

  // Device-appropriate control hints; follow primary-pointer changes
  // (e.g. a mouse connected to a tablet) without a reload.
  function applyDeviceMode() {
    isTouchDevice = coarsePointer.matches;
    document.body.dataset.device = isTouchDevice ? 'touch' : 'mouse';
    if (els.hint) {
      els.hint.textContent = isTouchDevice
        ? 'スワイプ: 地球を回す / ピンチ: 拡大縮小 / ラベルをダブルタップ: フォーカス'
        : 'ドラッグ: 地球を回す / ホイール: 拡大縮小 / ラベルをダブルクリック: フォーカス / S: 設定 / H: UI切替 / F: 全画面';
    }
  }
  applyDeviceMode();
  if (coarsePointer.addEventListener) {
    coarsePointer.addEventListener('change', applyDeviceMode);
  }

  // ---------- boot ----------
  bindSettings();
  applySettings();
  renderSyncStatus();
  syncClock();
  scheduleSync();
  requestAnimationFrame(frame);
})();
