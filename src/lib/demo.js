import { prepare } from './gpx.js';

/** A synthetic ~140 km winding trail with hills, only for trying the app out. */
export function demoTrail() {
  const raw = [];
  let lat = 47.88;
  let lon = 19.7;
  let heading = 0.35;
  const stepKm = 0.1;
  for (let i = 0; i < 1400; i++) {
    heading += 0.06 * Math.sin(i / 37) + 0.03 * Math.sin(i / 11);
    lat += (stepKm / 111.2) * Math.sin(heading) * 0.8;
    lon += (stepKm / (111.2 * Math.cos((lat * Math.PI) / 180))) * Math.cos(heading);
    const ele = 450 + 260 * Math.sin(i / 90) + 140 * Math.sin(i / 23 + 1) + 60 * Math.sin(i / 7);
    raw.push([lat, lon, ele]);
  }
  const trail = prepare(raw);
  const waypoints = [];
  for (let i = 80; i < trail.pts.length; i += 520) {
    waypoints.push({
      lat: trail.pts[i][0],
      lon: trail.pts[i][1] + 0.0004,
      name: `Stamping point ${waypoints.length + 1} (demo)`,
      desc: 'Example waypoint from the GPX file',
      sym: 'Flag',
    });
  }
  return { name: 'Demo trail (synthetic)', waypoints, ...trail };
}
