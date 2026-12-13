import { hav } from './geo.js';

/** Walking model: `speed` km/h on the flat, plus `minPer100` minutes per 100 m of ascent. */
export const DEFAULTS = { days: 7, kmPerDay: 25, ascPerDay: 800, speed: 4, minPer100: 10 };

/** The route actually planned: from the start point, in the chosen direction, to the trail end. */
export function orient(pts, startIdx, direction) {
  if (!pts.length) return [];
  const i = Math.min(Math.max(startIdx | 0, 0), pts.length - 1);
  return direction === 'reverse' ? pts.slice(0, i + 1).reverse() : pts.slice(i);
}

/** Cumulative distance (km), ascent (m) and descent (m) along the route. */
export function buildProfile(pts) {
  const n = pts.length;
  const dist = new Float64Array(n);
  const asc = new Float64Array(n);
  const desc = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    dist[i] = dist[i - 1] + hav(pts[i - 1], pts[i]);
    const de = pts[i][2] - pts[i - 1][2];
    asc[i] = asc[i - 1] + (de > 0 ? de : 0);
    desc[i] = desc[i - 1] + (de < 0 ? -de : 0);
  }
  return { dist, asc, desc, n };
}

export function minutesFor(km, asc, s) {
  return (km / s.speed) * 60 + (asc / 100) * s.minPer100;
}

export function segStats(p, a, b, s) {
  const km = p.dist[b] - p.dist[a];
  const asc = p.asc[b] - p.asc[a];
  const desc = p.desc[b] - p.desc[a];
  return { km, asc, desc, min: minutesFor(km, asc, s) };
}

const effortAt = (p, i, s) => minutesFor(p.dist[i], p.asc[i], s);

/** Smallest index >= lo whose cumulative walking time reaches `target` (or the last index). */
function firstAtOrAbove(p, s, target, lo) {
  let l = Math.min(lo, p.n - 1);
  let h = p.n - 1;
  if (effortAt(p, h, s) < target) return h;
  while (l < h) {
    const m = (l + h) >> 1;
    if (effortAt(p, m, s) >= target) h = m;
    else l = m + 1;
  }
  return l;
}

/** End index of one more day starting at `prev`, sized like kmPerDay + ascPerDay would take. */
export function nextEnd(p, s, prev) {
  const per = minutesFor(s.kmPerDay, s.ascPerDay, s);
  return Math.min(p.n - 1, Math.max(prev + 1, firstAtOrAbove(p, s, effortAt(p, prev, s) + per, prev + 1)));
}

/** Day-end indices: each day is about as long, in walking time, as kmPerDay + ascPerDay would take. */
export function autoPlan(p, s) {
  if (p.n < 2) return [];
  const ends = [];
  let prev = 0;
  for (let d = 0; d < s.days && prev < p.n - 1; d++) {
    const idx = nextEnd(p, s, prev);
    ends.push(idx);
    prev = idx;
  }
  return ends;
}

/** Split the whole remaining route into `days` stages of equal walking time. */
export function fitAll(p, s, days) {
  if (p.n < 2) return [];
  const total = effortAt(p, p.n - 1, s);
  const ends = [];
  let prev = 0;
  for (let d = 1; d <= days && prev < p.n - 1; d++) {
    let idx = d === days ? p.n - 1 : firstAtOrAbove(p, s, (total * d) / days, prev + 1);
    idx = Math.min(Math.max(idx, prev + 1), p.n - 1);
    ends.push(idx);
    prev = idx;
  }
  return ends;
}

/** Index in [lo, hi] closest to the given distance along the route. */
export function indexAtKm(p, km, lo = 0, hi = p.n - 1) {
  let l = lo;
  let h = hi;
  while (l < h) {
    const m = (l + h) >> 1;
    if (p.dist[m] >= km) h = m;
    else l = m + 1;
  }
  if (l > lo && Math.abs(p.dist[l - 1] - km) < Math.abs(p.dist[l] - km)) l -= 1;
  return l;
}

/** Allowed km shift for sliding day i (i >= 1): the neighbours must keep at least one point. */
export function slideRange(p, ends, i) {
  if (i < 1 || i >= ends.length) return null;
  const a = ends[i - 1];
  const b = ends[i];
  const loIdx = (i >= 2 ? ends[i - 2] : 0) + 1;
  const hiIdx = i < ends.length - 1 ? ends[i + 1] - 1 : p.n - 1;
  return { min: p.dist[loIdx] - p.dist[a], max: p.dist[hiIdx] - p.dist[b], loIdx, hiIdx };
}

/**
 * Slide day i (>= 1) along the route by deltaKm, keeping its length.
 * The day before it gets longer or shorter and so does the day after it. All other days stay put.
 * `ends` is the plan as it was when the drag started.
 */
export function slideDay(p, ends, i, deltaKm) {
  const r = slideRange(p, ends, i);
  if (!r) return ends;
  const d = Math.min(Math.max(deltaKm, r.min), r.max);
  const a0 = ends[i - 1];
  const b0 = ends[i];
  const len = p.dist[b0] - p.dist[a0];
  let a = indexAtKm(p, p.dist[a0] + d, r.loIdx, r.hiIdx);
  a = Math.min(a, r.hiIdx - 1);
  let b = indexAtKm(p, p.dist[a] + len, a + 1, r.hiIdx);
  if (p.dist[a] + len > p.dist[r.hiIdx]) {
    b = r.hiIdx;
    a = Math.max(r.loIdx, Math.min(indexAtKm(p, p.dist[b] - len, r.loIdx, b - 1), b - 1));
  }
  const out = ends.slice();
  out[i - 1] = a;
  out[i] = b;
  return out;
}

/** Index of the point nearest to lat/lon, optionally restricted to [lo, hi]. */
export function nearestIndex(pts, lat, lon, lo = 0, hi = pts.length - 1) {
  const k = Math.cos((lat * Math.PI) / 180);
  let best = lo;
  let bd = Infinity;
  for (let i = lo; i <= hi; i++) {
    const dy = pts[i][0] - lat;
    const dx = (pts[i][1] - lon) * k;
    const d = dx * dx + dy * dy;
    if (d < bd) {
      bd = d;
      best = i;
    }
  }
  return best;
}

export function fmtDuration(min) {
  if (!Number.isFinite(min)) return '–';
  const t = Math.round(min);
  return `${Math.floor(t / 60)}h ${String(t % 60).padStart(2, '0')}m`;
}
