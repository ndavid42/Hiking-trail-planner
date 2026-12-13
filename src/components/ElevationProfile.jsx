import { useEffect, useMemo, useRef, useState } from 'react';
import { indexAtKm } from '../lib/plan.js';

const H = 170;
const M = { l: 46, r: 14, t: 12, b: 26 };

export default function ElevationProfile({ pts, profile, ends, colors, onMoveEnd, onSlide, selected, onSelect, wpKm }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [w, setW] = useState(800);

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(280, e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);

  const total = profile.dist[profile.n - 1] || 1;
  const sample = useMemo(() => {
    const step = Math.max(1, Math.floor(profile.n / 800));
    const a = [];
    for (let i = 0; i < profile.n; i += step) a.push(i);
    if (a[a.length - 1] !== profile.n - 1) a.push(profile.n - 1);
    return a;
  }, [profile]);

  const [eMin, eMax] = useMemo(() => {
    let lo = Infinity;
    let hi = -Infinity;
    for (const i of sample) {
      lo = Math.min(lo, pts[i][2]);
      hi = Math.max(hi, pts[i][2]);
    }
    const pad = Math.max(20, (hi - lo) * 0.08);
    return [Math.floor((lo - pad) / 10) * 10, Math.ceil((hi + pad) / 10) * 10];
  }, [pts, sample]);

  const plotW = w - M.l - M.r;
  const x = (km) => M.l + (km / total) * plotW;
  const y = (e) => M.t + (1 - (e - eMin) / (eMax - eMin || 1)) * (H - M.t - M.b);
  const kmAt = (clientX) => {
    const rect = ref.current.getBoundingClientRect();
    return ((clientX - rect.left - M.l) / plotW) * total;
  };
  const line = sample.map((i, k) => `${k ? 'L' : 'M'}${x(profile.dist[i]).toFixed(1)},${y(pts[i][2]).toFixed(1)}`).join('');
  const area = `${line}L${x(total).toFixed(1)},${H - M.b}L${M.l},${H - M.b}Z`;

  const kmStep = total > 400 ? 100 : total > 150 ? 50 : total > 60 ? 20 : 10;
  const xTicks = [];
  for (let k = 0; k <= total; k += kmStep) xTicks.push(k);
  const yTicks = [eMin, Math.round((eMin + eMax) / 20) * 10, eMax];

  const bounds = [0, ...ends];

  const move = (ev) => {
    const d = drag.current;
    if (!d) return;
    const km = kmAt(ev.clientX);
    if (d.kind === 'slide') {
      onSlide(d.i, d.snap, km - d.startKm);
      return;
    }
    const i = d.i;
    const lo = (i > 0 ? ends[i - 1] : 0) + 1;
    const hi = i < ends.length - 1 ? ends[i + 1] - 1 : profile.n - 1;
    const idx = indexAtKm(profile, km, lo, Math.max(lo, hi));
    if (idx !== ends[i]) onMoveEnd(i, idx);
  };

  return (
    <div ref={ref} className="profile">
      <svg
        width={w}
        height={H}
        onPointerMove={move}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        role="img"
        aria-label="Elevation profile. Drag a day's coloured band to slide the day, or its numbered handle to change where it ends."
      >
        {ends.map((e, i) => (
          <rect
            key={`bg${i}`}
            className={i >= 1 ? 'band slidable' : 'band'}
            x={x(profile.dist[bounds[i]])}
            y={M.t}
            width={Math.max(0, x(profile.dist[e]) - x(profile.dist[bounds[i]]))}
            height={H - M.t - M.b}
            fill={colors[i % colors.length]}
            opacity={selected === i ? 0.3 : 0.13}
            onPointerDown={(ev) => {
              onSelect(i);
              if (i < 1) return;
              ev.currentTarget.setPointerCapture(ev.pointerId);
              drag.current = { kind: 'slide', i, startKm: kmAt(ev.clientX), snap: ends.slice() };
            }}
          >
            <title>{i >= 1 ? `Day ${i + 1}: drag to slide along the trail` : 'Day 1 starts at the chosen start point'}</title>
          </rect>
        ))}
        <path d={area} className="prof-area" />
        <path d={line} className="prof-line" />
        {yTicks.map((t) => (
          <g key={`y${t}`} className="no-pointer">
            <line x1={M.l} x2={w - M.r} y1={y(t)} y2={y(t)} className="grid" />
            <text x={M.l - 6} y={y(t) + 4} textAnchor="end" className="axis">{t} m</text>
          </g>
        ))}
        {xTicks.map((k) => (
          <text key={`x${k}`} x={x(k)} y={H - 8} textAnchor="middle" className="axis no-pointer">{k} km</text>
        ))}
        {(wpKm || []).slice(0, 600).map((k, j) => (
          <line key={`w${j}`} x1={x(k)} x2={x(k)} y1={H - M.b - 7} y2={H - M.b} className="wp-tick" />
        ))}
        {ends.map((e, i) => (
          <g
            key={`h${i}`}
            className="handle"
            transform={`translate(${x(profile.dist[e])},0)`}
            onPointerDown={(ev) => {
              ev.currentTarget.setPointerCapture(ev.pointerId);
              drag.current = { kind: 'end', i };
              onSelect(i);
            }}
          >
            <line y1={M.t} y2={H - M.b} stroke={colors[i % colors.length]} strokeWidth="2" />
            <rect x="-9" y={M.t - 2} width="18" height="18" rx="9" fill={colors[i % colors.length]} />
            <text y={M.t + 11} textAnchor="middle" className="handle-n">{i + 1}</text>
            <rect x="-12" y={M.t} width="24" height={H - M.t - M.b} fill="transparent" />
          </g>
        ))}
      </svg>
    </div>
  );
}
