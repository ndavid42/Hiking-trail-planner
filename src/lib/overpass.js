import { hav } from './geo.js';

export const POI_TYPES = {
  lodging: { label: 'Lodging', color: '#d1495b' },
  shelter: { label: 'Shelter / hut', color: '#8a5a2b' },
  water: { label: 'Water', color: '#2f80ed' },
  food: { label: 'Food', color: '#e09f1f' },
  shop: { label: 'Shop', color: '#6c8e3b' },
};

const FILTERS = [
  '[tourism~"^(hotel|hostel|guest_house|motel|apartment|chalet|camp_site|alpine_hut|wilderness_hut)$"]',
  '[amenity~"^(drinking_water|shelter|restaurant|pub|cafe)$"]',
  '[natural=spring]',
  '[shop~"^(convenience|supermarket|bakery)$"]',
];

function classify(t) {
  if (/^(hotel|hostel|guest_house|motel|apartment|chalet|camp_site)$/.test(t.tourism || '')) return 'lodging';
  if (/^(alpine_hut|wilderness_hut)$/.test(t.tourism || '') || t.amenity === 'shelter') return 'shelter';
  if (t.amenity === 'drinking_water' || t.natural === 'spring') return 'water';
  if (/^(restaurant|pub|cafe)$/.test(t.amenity || '')) return 'food';
  if (t.shop) return 'shop';
  return null;
}

/** Fetch POIs within radiusM of each [lat, lon] from the public Overpass API. */
export async function fetchPois(points, radiusM = 2000) {
  if (!points.length) return [];
  const parts = points.flatMap(([lat, lon]) =>
    FILTERS.map((f) => `nwr(around:${radiusM},${lat.toFixed(5)},${lon.toFixed(5)})${f};`),
  );
  const query = `[out:json][timeout:60];(${parts.join('')});out center tags;`;
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    body: new URLSearchParams({ data: query }),
  });
  if (!res.ok) throw new Error(`Overpass API error ${res.status}. Try again in a minute.`);
  const json = await res.json();
  const seen = new Set();
  const pois = [];
  for (const el of json.elements || []) {
    const id = `${el.type}/${el.id}`;
    if (seen.has(id)) continue;
    seen.add(id);
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    const tags = el.tags || {};
    const type = classify(tags);
    if (lat == null || lon == null || !type) continue;
    pois.push({
      id,
      type,
      lat,
      lon,
      name: tags.name || tags['name:hu'] || POI_TYPES[type].label,
      kind: tags.tourism || tags.amenity || tags.natural || tags.shop,
      phone: tags.phone || tags['contact:phone'] || '',
      web: tags.website || tags['contact:website'] || '',
    });
  }
  return pois;
}

export function poisNear(pois, point, maxKm = 2) {
  return pois
    .map((p) => ({ ...p, km: hav([p.lat, p.lon], point) }))
    .filter((p) => p.km <= maxKm)
    .sort((a, b) => a.km - b.km);
}
