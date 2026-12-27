import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const TC = require('../src/time-core.js');
require('../src/cities.js');
const CITIES = globalThis.CITIES;

test('offsetMinutesAt: Tokyo +540, Kathmandu +345, New York DST', () => {
  const winter = Date.UTC(2026, 0, 15, 0, 0, 0);
  const summer = Date.UTC(2026, 6, 15, 0, 0, 0);
  assert.equal(TC.offsetMinutesAt('Asia/Tokyo', winter), 540);
  assert.equal(TC.offsetMinutesAt('Asia/Kathmandu', winter), 345);
  assert.equal(TC.offsetMinutesAt('America/New_York', winter), -300);
  assert.equal(TC.offsetMinutesAt('America/New_York', summer), -240);
  assert.equal(TC.offsetMinutesAt('Australia/Adelaide', winter), 630); // DST in Jan
  assert.equal(TC.offsetMinutesAt('Australia/Adelaide', summer), 570);
});

test('msUntilMidnight wraps correctly', () => {
  // 2026-01-01T00:00:00Z exactly: UTC+9 is 09:00, so 15h to midnight.
  assert.equal(TC.msUntilMidnight(540, Date.UTC(2026, 0, 1)), 15 * 3600e3);
  // Exactly local midnight returns 0.
  assert.equal(TC.msUntilMidnight(540, Date.UTC(2025, 11, 31, 15, 0, 0)), 0);
  // 1ms before local midnight.
  assert.equal(TC.msUntilMidnight(540, Date.UTC(2025, 11, 31, 14, 59, 59, 999)), 1);
  // Negative offset.
  assert.equal(TC.msUntilMidnight(-300, Date.UTC(2026, 0, 1, 5, 0, 0)), 0);
});

test('formatOffset', () => {
  assert.equal(TC.formatOffset(540), 'UTC+9');
  assert.equal(TC.formatOffset(345), 'UTC+5:45');
  assert.equal(TC.formatOffset(-210), 'UTC-3:30');
  assert.equal(TC.formatOffset(0), 'UTC+0');
});

test('groupCities: sorted by msUntil, same offset grouped together', () => {
  // 2026-12-12T14:59:50Z -> Tokyo (UTC+9) is 23:59:50, 10s to midnight.
  const now = Date.UTC(2026, 11, 12, 14, 59, 50);
  const groups = TC.groupCities(CITIES, now);
  assert.equal(groups[0].offsetMin, 540);
  assert.equal(groups[0].msUntil, 10000);
  const names = groups[0].cities.map((c) => c.en);
  assert.ok(names.includes('Tokyo') && names.includes('Seoul'));
  for (let i = 1; i < groups.length; i++) {
    assert.ok(groups[i].msUntil >= groups[i - 1].msUntil);
  }
  // Every city appears exactly once.
  const total = groups.reduce((n, g) => n + g.cities.length, 0);
  assert.equal(total, CITIES.length);
});

test('groupCities: new year flag on Dec 31', () => {
  // 2026-12-31T14:00:00Z -> Tokyo 23:00 Dec 31, next midnight is Jan 1.
  const groups = TC.groupCities(CITIES, Date.UTC(2026, 11, 31, 14, 0, 0));
  const tokyo = groups.find((g) => g.offsetMin === 540);
  assert.equal(tokyo.isNewYearNext, true);
  const london = groups.find((g) => g.cities.some((c) => c.en === 'London'));
  assert.equal(london.isNewYearNext, true); // London is Dec 31 14:00 too
  // Mid-year: no group flags new year.
  const june = TC.groupCities(CITIES, Date.UTC(2026, 5, 15, 12, 0, 0));
  assert.ok(june.every((g) => !g.isNewYearNext));
});

test('correctionFromSample uses RTT midpoint', () => {
  // Sent at 1000, received at 1200, server said 5000 -> valid at 1100,
  // so correction = 5000 + 100 - 1200 = 3900.
  assert.equal(TC.correctionFromSample(5000, 1000, 1200), 3900);
  assert.equal(TC.correctionFromSample(1000, 1000, 1000), 0);
});

test('recentMidnight: frame gap / clock jump over midnight still counts', () => {
  const at = (ms) => TC.recentMidnight(TC.groupCities(CITIES, ms), ms, 120000);
  // 1s before Tokyo New Year: the last midnight anywhere was over
  // 2 minutes ago, so nothing to celebrate yet.
  assert.equal(at(Date.UTC(2026, 11, 31, 14, 59, 59)), null);
  // Exactly Tokyo 00:00 Jan 1.
  const exact = at(Date.UTC(2026, 11, 31, 15, 0, 0));
  assert.equal(exact.group.offsetMin, 540);
  assert.equal(exact.elapsedMs, 0);
  // Tab hidden from 23:59:50 to 00:00:30, or a re-sync jumping +40s:
  // the previous frame was not within 1.5s of midnight, yet it counts.
  const late = at(Date.UTC(2026, 11, 31, 15, 1, 30));
  assert.equal(late.group.offsetMin, 540);
  assert.equal(late.elapsedMs, 90000);
  assert.equal(late.targetMs, Date.UTC(2026, 11, 31, 15, 0, 0));
  // Returning 3 minutes after Tokyo midnight is stale: no celebration.
  assert.equal(at(Date.UTC(2026, 11, 31, 15, 3, 0)), null);
  // Gap spanning two midnights: asleep from before Tokyo 00:00 until
  // 1 minute after Beijing (UTC+8) 00:00. Tokyo is an hour stale, but
  // Beijing's midnight is fresh and must be the one celebrated.
  const spanned = at(Date.UTC(2026, 11, 31, 16, 1, 0));
  assert.equal(spanned.group.offsetMin, 480);
  assert.equal(spanned.elapsedMs, 60000);
  assert.equal(spanned.targetMs, Date.UTC(2026, 11, 31, 16, 0, 0));
});

test('formatDuration / formatClock', () => {
  assert.equal(TC.formatDuration(0), '00:00:00');
  assert.equal(TC.formatDuration(3661000), '01:01:01');
  assert.equal(TC.formatDuration(59999), '00:01:00'); // ceil to seconds
  assert.equal(TC.formatClock({ hour: 0, minute: 5, second: 9 }), '00:05:09');
  assert.equal(TC.formatClock({ hour: 13, minute: 5, second: 9 }, { hour12: true }), '01:05:09 PM');
  assert.equal(TC.formatClock({ hour: 13, minute: 5, second: 9 }, { seconds: false }), '13:05');
});
