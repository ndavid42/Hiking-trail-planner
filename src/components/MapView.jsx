import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { indexAtKm, nearestIndex } from '../lib/plan.js';
import { POI_TYPES } from '../lib/overpass.js';

const ll = (p) => [p[0], p[1]];
const BASE_KEY = 'trail-planner-base-layer';
export const WPT_STYLE = { radius: 5.5, weight: 1.5, color: '#222222', fillColor: '#ffd400', fillOpacity: 1 };

function pinIcon(label, color, cls = '') {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<div class="pin ${cls}" style="background:${color}">${label}</div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
  });
}

function gripIcon(color) {
  return L.divIcon({
    className: 'pin-wrap',
    html: `<div class="grip" style="border-color:${color};color:${color}">↔</div>`,
    iconSize: [34, 22],
    iconAnchor: [17, 11],
  });
}

export default function MapView({
  trail, // full original trail points
  trailId,
  pts, // planned route points (start -> end in chosen direction)
  profile,
  routeId,
  ends,
  colors,
  pickMode,
  onPick,
  onMoveEnd,
  onSlideStart,
  onSlide,
  focus,
  pois,
  visibleTypes,
  waypoints,
}) {
  const elRef = useRef(null);
  const mapRef = useRef(null);
  const g = useRef({ lines: [], markers: [], grips: [], start: null });
  const cb = useRef({});
  cb.current = { trail, pts, ends, pickMode, onPick, onMoveEnd, onSlideStart, onSlide };

  // one-time map setup
  useEffect(() => {
    const map = L.map(elRef.current, { preferCanvas: true }).setView([47.1, 19.5], 7);
    map.createPane('wpts').style.zIndex = 450;

    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      attribution:
        'Map data © <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM | Style © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA)',
    });
    const osm = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '© <a href="https://openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    });
    const gsat = L.tileLayer('https://mt{s}.google.com/vt/lyrs=s&x={x}&y={y}&z={z}', {
      subdomains: '0123',
      maxZoom: 20,
      attribution: 'Imagery © Google',
    });
    const ghyb = L.tileLayer('https://mt{s}.google.com/vt/lyrs=y&x={x}&y={y}&z={z}', {
      subdomains: '0123',
      maxZoom: 20,
      attribution: 'Imagery and labels © Google',
    });
    const esri = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 19,
      attribution: 'Imagery © Esri, Maxar, Earthstar Geographics',
    });
    const marked = L.tileLayer('https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png', {
      maxZoom: 18,
      opacity: 0.85,
      attribution: 'Hiking routes © <a href="https://hiking.waymarkedtrails.org">Waymarked Trails</a>',
    });

    const bases = {
      'OpenTopoMap (contours + hiking)': topo,
      OpenStreetMap: osm,
      'Google Satellite': gsat,
      'Google Hybrid (satellite + labels)': ghyb,
      'Esri World Imagery (satellite)': esri,
    };
    let saved = null;
    try {
      saved = localStorage.getItem(BASE_KEY);
    } catch {
      /* storage blocked */
    }
    (bases[saved] || topo).addTo(map);
    map.on('baselayerchange', (e) => {
      try {
        localStorage.setItem(BASE_KEY, e.name);
      } catch {
        /* storage blocked */
      }
    });

    g.current.trail = L.layerGroup().addTo(map);
    g.current.stages = L.layerGroup().addTo(map);
    g.current.marks = L.layerGroup().addTo(map);
    g.current.pois = L.layerGroup().addTo(map);
    g.current.wpts = L.layerGroup().addTo(map);

    L.control
      .layers(
        bases,
        { 'Marked hiking routes (overlay)': marked, 'GPX waypoints': g.current.wpts },
        { collapsed: true },
      )
      .addTo(map);

    map.on('click', (e) => {
      const c = cb.current;
      if (!c.pickMode || !c.trail?.length) return;
      c.onPick(nearestIndex(c.trail, e.latlng.lat, e.latlng.lng));
    });
    mapRef.current = map;
    return () => {
      map.remove();
      g.current = { lines: [], markers: [], grips: [], start: null };
    };
  }, []);

  // full trail in grey + fit on new trail
  useEffect(() => {
    const lg = g.current.trail;
    lg.clearLayers();
    if (!trail?.length) return;
    const latlngs = trail.map(ll);
    L.polyline(latlngs, { color: '#7d8b99', weight: 3, opacity: 0.65, smoothFactor: 2 }).addTo(lg);
    mapRef.current.fitBounds(L.latLngBounds(latlngs), { padding: [30, 30] });
  }, [trailId]); // eslint-disable-line react-hooks/exhaustive-deps

  // coloured day stages
  useEffect(() => {
    const { stages, lines } = g.current;
    while (lines.length > ends.length) stages.removeLayer(lines.pop().line);
    ends.forEach((e, i) => {
      const a = i === 0 ? 0 : ends[i - 1];
      const key = `${routeId}|${a}|${e}`;
      if (!lines[i]) {
        lines[i] = { line: L.polyline([], { weight: 5, opacity: 0.95, smoothFactor: 1.5 }).addTo(stages), key: '' };
      }
      if (lines[i].key !== key) {
        lines[i].line.setLatLngs(pts.slice(a, e + 1).map(ll));
        lines[i].key = key;
      }
      lines[i].line.setStyle({ color: colors[i % colors.length] });
    });
  }, [pts, ends, routeId, colors]);

  // start flag + draggable day-end markers
  useEffect(() => {
    const { marks, markers } = g.current;
    if (!g.current.start) {
      g.current.start = L.marker([0, 0], { icon: pinIcon('S', '#2f7d4f', 'pin-start'), interactive: false, zIndexOffset: -100 }).addTo(marks);
    }
    if (pts.length) g.current.start.setLatLng(ll(pts[0]));
    g.current.start.getElement()?.style.setProperty('display', pts.length ? '' : 'none');

    while (markers.length > ends.length) marks.removeLayer(markers.pop());
    ends.forEach((e, i) => {
      let m = markers[i];
      if (!m) {
        m = L.marker([0, 0], {
          draggable: true,
          icon: pinIcon(i + 1, colors[i % colors.length]),
          title: `End of day ${i + 1}: drag along the trail`,
        }).addTo(marks);
        m.on('drag', (ev) => {
          const c = cb.current;
          const n = c.pts.length;
          const lo = (i > 0 ? c.ends[i - 1] : 0) + 1;
          const hi = i < c.ends.length - 1 ? c.ends[i + 1] - 1 : n - 1;
          const pos = ev.target.getLatLng();
          const idx = nearestIndex(c.pts, pos.lat, pos.lng, lo, Math.max(lo, hi));
          ev.target.setLatLng(ll(c.pts[idx]));
          if (idx !== c.ends[i]) c.onMoveEnd(i, idx);
        });
        markers[i] = m;
      }
      m.setLatLng(ll(pts[e]));
    });
  }, [pts, ends, routeId, colors]);

  // grips: drag one to slide a whole day (day 2 and later) along the route
  useEffect(() => {
    const { marks, grips } = g.current;
    const want = Math.max(0, ends.length - 1);
    while (grips.length > want) marks.removeLayer(grips.pop());
    for (let k = 0; k < want; k++) {
      const i = k + 1;
      const a = ends[i - 1];
      const b = ends[i];
      const mid = indexAtKm(profile, (profile.dist[a] + profile.dist[b]) / 2, a, b);
      let m = grips[k];
      if (!m) {
        m = L.marker([0, 0], {
          draggable: true,
          icon: gripIcon(colors[i % colors.length]),
          title: `Slide day ${i + 1} along the trail`,
          zIndexOffset: 200,
        }).addTo(marks);
        m.on('dragstart', () => cb.current.onSlideStart(i));
        m.on('drag', (ev) => {
          const pos = ev.target.getLatLng();
          const p = cb.current.onSlide(i, pos.lat, pos.lng);
          if (p) ev.target.setLatLng(ll(p));
        });
        grips[k] = m;
      }
      m.setLatLng(ll(pts[mid]));
    }
  }, [pts, ends, routeId, colors, profile]);

  // click-to-pick-start cursor
  useEffect(() => {
    elRef.current.classList.toggle('picking', !!pickMode);
  }, [pickMode]);

  // zoom to a stage when asked
  useEffect(() => {
    if (!focus || !pts.length) return;
    const { ends: en, pts: p } = cb.current;
    const a = focus.i === 0 ? 0 : en[focus.i - 1];
    const b = en[focus.i];
    if (b == null) return;
    mapRef.current.fitBounds(L.latLngBounds(p.slice(a, b + 1).map(ll)), { padding: [50, 50] });
  }, [focus]); // eslint-disable-line react-hooks/exhaustive-deps

  // POIs found with Overpass
  useEffect(() => {
    const lg = g.current.pois;
    lg.clearLayers();
    for (const p of pois) {
      if (!visibleTypes[p.type]) continue;
      const m = L.circleMarker([p.lat, p.lon], {
        radius: 6,
        weight: 2,
        color: '#ffffff',
        fillColor: POI_TYPES[p.type].color,
        fillOpacity: 1,
      });
      const box = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = p.name;
      const sub = document.createElement('div');
      sub.textContent = `${POI_TYPES[p.type].label}${p.kind ? ` (${p.kind.replace(/_/g, ' ')})` : ''}`;
      box.append(title, sub);
      if (p.phone) {
        const ph = document.createElement('div');
        ph.textContent = p.phone;
        box.append(ph);
      }
      m.bindPopup(box);
      m.addTo(lg);
    }
  }, [pois, visibleTypes]);

  // waypoints from the GPX file (stamping points etc.). Text goes in as text, never as HTML.
  useEffect(() => {
    const lg = g.current.wpts;
    lg.clearLayers();
    for (const w of waypoints || []) {
      const label = w.name || 'Waypoint';
      const m = L.circleMarker([w.lat, w.lon], { ...WPT_STYLE, pane: 'wpts' });
      const tip = document.createElement('span');
      tip.textContent = label;
      m.bindTooltip(tip);
      const box = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = label;
      box.append(title);
      if (w.sym) {
        const s = document.createElement('div');
        s.textContent = w.sym;
        box.append(s);
      }
      if (w.desc) {
        const d = document.createElement('div');
        d.textContent = w.desc;
        box.append(d);
      }
      m.bindPopup(box);
      m.addTo(lg);
    }
  }, [waypoints]);

  return <div ref={elRef} className="map" />;
}
