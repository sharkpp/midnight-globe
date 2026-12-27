// Pure time logic shared by the browser app and the Node tests.
// Loaded as a classic script in the browser (window.TimeCore) and via
// require() in tests.
(function (global) {
  'use strict';

  var DAY_MS = 86400000;

  var formatters = {};
  function formatter(tz) {
    if (!formatters[tz]) {
      formatters[tz] = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
        hourCycle: 'h23'
      });
    }
    return formatters[tz];
  }

  // Wall-clock parts of utcMs in the given IANA zone.
  function zonedParts(tz, utcMs) {
    var parts = formatter(tz).formatToParts(new Date(utcMs));
    var out = {};
    for (var i = 0; i < parts.length; i++) {
      if (parts[i].type !== 'literal') out[parts[i].type] = Number(parts[i].value);
    }
    if (out.hour === 24) out.hour = 0; // some engines emit 24 at midnight
    return out; // {year, month, day, hour, minute, second}
  }

  // UTC offset of the zone at utcMs, in minutes (e.g. Tokyo -> 540).
  function offsetMinutesAt(tz, utcMs) {
    var p = zonedParts(tz, utcMs);
    var asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUtc - Math.floor(utcMs / 1000) * 1000) / 60000);
  }

  // Milliseconds from utcMs until the next local 00:00 for a fixed offset.
  // Returns a value in [0, DAY_MS). Exactly midnight returns 0.
  function msUntilMidnight(offsetMin, utcMs) {
    var local = utcMs + offsetMin * 60000;
    var intoDay = ((local % DAY_MS) + DAY_MS) % DAY_MS;
    return (DAY_MS - intoDay) % DAY_MS;
  }

  function formatOffset(offsetMin) {
    var sign = offsetMin < 0 ? '-' : '+';
    var abs = Math.abs(offsetMin);
    var h = Math.floor(abs / 60);
    var m = abs % 60;
    return 'UTC' + sign + h + (m ? ':' + String(m).padStart(2, '0') : '');
  }

  // Group cities by their current UTC offset (DST-aware, evaluated at utcMs).
  // Each group: {offsetMin, cities:[{...city, parts}], msUntil, isNewYearNext}
  // isNewYearNext is true when the coming midnight starts Jan 1 locally.
  function groupCities(cities, utcMs) {
    var byOffset = new Map();
    cities.forEach(function (city) {
      var offsetMin = offsetMinutesAt(city.tz, utcMs);
      if (!byOffset.has(offsetMin)) byOffset.set(offsetMin, []);
      byOffset.get(offsetMin).push(Object.assign({}, city, {
        offsetMin: offsetMin,
        parts: zonedParts(city.tz, utcMs)
      }));
    });
    var groups = [];
    byOffset.forEach(function (members, offsetMin) {
      var msUntil = msUntilMidnight(offsetMin, utcMs);
      // The date just after the coming midnight, in local terms.
      var after = new Date(utcMs + msUntil + 1000 + offsetMin * 60000);
      groups.push({
        offsetMin: offsetMin,
        label: formatOffset(offsetMin),
        cities: members,
        msUntil: msUntil,
        isNewYearNext: after.getUTCMonth() === 0 && after.getUTCDate() === 1
      });
    });
    groups.sort(function (a, b) { return a.msUntil - b.msUntil; });
    return groups;
  }

  // Estimate the server clock from one API sample, assuming symmetric RTT:
  // the server timestamp is taken to be valid at the midpoint of the trip.
  // Returns the correction to add to the local clock, in ms.
  function correctionFromSample(serverMs, sentAtMs, receivedAtMs) {
    return serverMs + (receivedAtMs - sentAtMs) / 2 - receivedAtMs;
  }

  // The most recent midnight across all groups, if it was within
  // windowMs. Comparing instants, rather than the previous frame's
  // msUntil, keeps the celebration working when frames stop across
  // midnight (hidden tab, sleeping device) or a clock re-sync jumps
  // over 00:00. Checking every group (not just the one that was next
  // on the last frame) also covers a gap long enough to span two
  // midnights: returning just after the second one still celebrates
  // that group, even though the first is long past the window.
  // Returns {group, targetMs, elapsedMs} or null.
  function recentMidnight(groups, nowMs, windowMs) {
    var best = null;
    groups.forEach(function (g) {
      var elapsedMs = (DAY_MS - g.msUntil) % DAY_MS;
      if (elapsedMs <= windowMs && (!best || elapsedMs < best.elapsedMs)) {
        best = { group: g, targetMs: nowMs - elapsedMs, elapsedMs: elapsedMs };
      }
    });
    return best;
  }

  function pad2(n) { return String(n).padStart(2, '0'); }

  function formatClock(parts, opts) {
    opts = opts || {};
    var h = parts.hour;
    var suffix = '';
    if (opts.hour12) {
      suffix = h < 12 ? ' AM' : ' PM';
      h = h % 12 || 12;
    }
    var s = pad2(h) + ':' + pad2(parts.minute);
    if (opts.seconds !== false) s += ':' + pad2(parts.second);
    return s + suffix;
  }

  function formatDuration(ms) {
    var totalSec = Math.max(0, Math.ceil(ms / 1000));
    var h = Math.floor(totalSec / 3600);
    var m = Math.floor((totalSec % 3600) / 60);
    var s = totalSec % 60;
    return pad2(h) + ':' + pad2(m) + ':' + pad2(s);
  }

  var api = {
    DAY_MS: DAY_MS,
    zonedParts: zonedParts,
    offsetMinutesAt: offsetMinutesAt,
    msUntilMidnight: msUntilMidnight,
    formatOffset: formatOffset,
    groupCities: groupCities,
    correctionFromSample: correctionFromSample,
    recentMidnight: recentMidnight,
    formatClock: formatClock,
    formatDuration: formatDuration
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.TimeCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
