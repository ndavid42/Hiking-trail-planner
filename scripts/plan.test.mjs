import assert from 'node:assert/strict';
import { prepare } from '../src/lib/gpx.js';
import { DEFAULTS, autoPlan, buildProfile, fitAll, indexAtKm, minutesFor, orient, segStats, slideDay } from '../src/lib/plan.js';

// Walking model from the brief: 4 km/h flat, +10 min per 100 m ascent.
assert.equal(minutesFor(20, 0, DEFAULTS), 300);
assert.equal(minutesFor(0, 500, DEFAULTS), 50);
assert.equal(minutesFor(12, 300, DEFAULTS), 210);

// Straight 100 km line heading north with a 1000 m climb in the middle.
const raw = [];
for (let i = 0; i <= 1000; i++) {
  const ele = i < 400 ? 200 : i < 600 ? 200 + (i - 400) * 5 : 1200 - (i - 600) * 2;
  raw.push([47 + (i * 0.1) / 111.195, 20, ele]);
}
const { pts } = prepare(raw, 0.025, 0);
const p = buildProfile(pts);
assert.ok(Math.abs(p.dist[p.n - 1] - 100) < 0.2, 'length ~100 km');
assert.ok(Math.abs(p.asc[p.n - 1] - 1000) < 1, 'ascent ~1000 m');

const s = { ...DEFAULTS, days: 4, kmPerDay: 25, ascPerDay: 0 };
const ends = autoPlan(p, s);
assert.equal(ends.length, 4);
ends.forEach((e, i) => {
  const a = i === 0 ? 0 : ends[i - 1];
  const st = segStats(p, a, e, s);
  assert.ok(st.min >= 25 / 4 * 60 - 1, `day ${i + 1} reaches target time`);
});
// the climbing day must be shorter in km than the flat ones
const km = ends.map((e, i) => p.dist[e] - p.dist[i === 0 ? 0 : ends[i - 1]]);
assert.ok(km[1] < km[0], 'climb day is shorter');

// fitAll splits into equal walking time and ends at the route end
const fit = fitAll(p, s, 5);
assert.equal(fit.length, 5);
assert.equal(fit[4], p.n - 1);
const times = fit.map((e, i) => segStats(p, i === 0 ? 0 : fit[i - 1], e, s).min);
assert.ok(Math.max(...times) - Math.min(...times) < 15, 'equal-ish days');

// reverse direction from a start point
const r = orient(pts, 100, 'reverse');
assert.equal(r.length, 101);
assert.deepEqual(r[0], pts[100]);
assert.equal(indexAtKm(p, 50, 0, p.n - 1) > 0, true);

// sliding a day keeps its length, moves both ends, and leaves the other days alone
const slid = slideDay(p, fit, 2, 3);
assert.equal(slid[0], fit[0]);
assert.equal(slid[3], fit[3]);
assert.equal(slid[4], fit[4]);
const len0 = p.dist[fit[2]] - p.dist[fit[1]];
const len1 = p.dist[slid[2]] - p.dist[slid[1]];
assert.ok(Math.abs(len1 - len0) < 0.1, 'length kept');
assert.ok(Math.abs(p.dist[slid[1]] - p.dist[fit[1]] - 3) < 0.1, 'moved 3 km');
assert.equal(slideDay(p, fit, 2, 1000)[2], fit[3] - 1, 'clamped at the next day');
assert.equal(slideDay(p, fit, 2, -1000)[1], fit[0] + 1, 'clamped at the previous day');
assert.deepEqual(slideDay(p, fit, 0, 5), fit, 'day 1 cannot slide');

console.log('plan tests passed');
