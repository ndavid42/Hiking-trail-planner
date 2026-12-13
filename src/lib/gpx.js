import { hav } from './geo.js';

/**
 * Parse a GPX file into a thinned, elevation-smoothed point list.
 * All <trk>/<trkseg> are concatenated in file order; falls back to <rte>.
 * Points are [lat, lon, ele].
 */
export function parseGpx(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) {
    throw new Error('This file is not valid GPX/XML.');
  }
  let nodes = [...doc.getElementsByTagName('trkpt')];
  if (nodes.length < 2) nodes = [...doc.getElementsByTagName('rtept')];
  if (nodes.length < 2) throw new Error('No track points found in this GPX file.');

  const raw = nodes
    .map((n) => {
      const ele = n.getElementsByTagName('ele')[0];
      return [
        parseFloat(n.getAttribute('lat')),
        parseFloat(n.getAttribute('lon')),
        ele ? parseFloat(ele.textContent) : NaN,
      ];
    })
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]));

  const trk = doc.getElementsByTagName('trk')[0] || doc.getElementsByTagName('rte')[0];
  const meta = doc.getElementsByTagName('metadata')[0];
  const name = (trk && childText(trk, 'name')) || (meta && childText(meta, 'name')) || 'Untitled trail';

  // <wpt> elements: stamping points, huts, viewpoints and so on
  const waypoints = [...doc.getElementsByTagName('wpt')]
    .map((n) => ({
      lat: Math.round(parseFloat(n.getAttribute('lat')) * 1e5) / 1e5,
      lon: Math.round(parseFloat(n.getAttribute('lon')) * 1e5) / 1e5,
      name: childText(n, 'name'),
      desc: childText(n, 'desc') || childText(n, 'cmt'),
      sym: childText(n, 'sym') || childText(n, 'type'),
    }))
    .filter((w) => Number.isFinite(w.lat) && Number.isFinite(w.lon))
    .map((w) => ({ ...w, desc: w.desc.slice(0, 400) }));

  return { name, waypoints, ...prepare(raw) };
}

function childText(el, tag) {
  for (const c of el.children) if (c.localName === tag) return c.textContent.trim();
  return '';
}

/** Thin to >= minSpacingKm, fill missing elevations, smooth elevation noise. */
export function prepare(raw, minSpacingKm = 0.025, smoothRadius = 2) {
  const out = [raw[0].slice()];
  let last = raw[0];
  for (let i = 1; i < raw.length; i++) {
    const p = raw[i];
    if (hav(last, p) >= minSpacingKm || i === raw.length - 1) {
      out.push(p.slice());
      last = p;
    }
  }

  const hasElevation = out.some((p) => Number.isFinite(p[2]));
  if (!hasElevation) {
    out.forEach((p) => (p[2] = 0));
  } else {
    let prev = NaN;
    for (const p of out) {
      if (Number.isFinite(p[2])) prev = p[2];
      else if (Number.isFinite(prev)) p[2] = prev;
    }
    let next = NaN;
    for (let i = out.length - 1; i >= 0; i--) {
      if (Number.isFinite(out[i][2])) next = out[i][2];
      else out[i][2] = next;
    }
    const ele = out.map((p) => p[2]);
    for (let i = 0; i < out.length; i++) {
      let sum = 0;
      let cnt = 0;
      for (let k = Math.max(0, i - smoothRadius); k <= Math.min(out.length - 1, i + smoothRadius); k++) {
        sum += ele[k];
        cnt++;
      }
      out[i][2] = sum / cnt;
    }
  }

  const pts = out.map((p) => [
    Math.round(p[0] * 1e5) / 1e5,
    Math.round(p[1] * 1e5) / 1e5,
    Math.round(p[2] * 10) / 10,
  ]);
  return { pts, hasElevation };
}
