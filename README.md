# Trail Planner

Plan a long-distance hike (for example the Országos Kéktúra) as daily stages on an open hiking map.

![Trail planner](docs/images/example.png)

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # checks the walking-time model and the stage splitting
npm run build      # static site in dist/
```

## How to use

1. **Upload GPX** of the whole trail (or press *Try demo trail*). Multiple tracks/segments are joined in file order.
2. Choose where to start (*Start at beginning*, *Start at end*, or *Pick start on map*) and the direction.
3. Enter days, distance and ascent per day, then press *Plan from start*. A day ends when its walking time equals what that distance plus ascent would take.
4. Adjust by dragging the numbered pins on the map, dragging the handles on the elevation profile, or using the −1 / +1 km buttons. Days before and after stay put. Only the two neighbouring days change.
5. *Fit whole route in N days* instead splits everything left into N days of equal walking time.
6. *Find lodging, water, shelters* queries OpenStreetMap (Overpass API) within 2 km of every day end. Select a day to list places near its end.

Walking time = distance / 4 km/h + 10 min per 100 m of ascent. Both numbers can be changed under *Walking speed*.

## Sliding a whole day

Drag the **↔ grip** on a day (map) or the **coloured band** (elevation profile) to slide that day along the trail. Its length stays the same. The day before and the day after absorb the change, and all other days stay put. Day 1 is anchored to the start point, so use *Pick start on map* to move it. Because the climb differs along the trail, a slid day's walking time can change even though its km do not.

## GPX waypoints (stamping points, huts, viewpoints)

Every `<wpt>` in the GPX is shown as a yellow dot on the map (hover for the name, click for details) and as a yellow tick on the elevation profile. Select a day to list the waypoints within 300 m of its route, with the km from the start of that day. Toggle them in the layer control (top right of the map). Plans saved before this feature have no waypoints, so upload the GPX again to get them.

## Saving

The plan autosaves to IndexedDB in your browser (the full trail is stored, so it works offline for planning). *Export* writes a `.trailplan.json` file you can back up or move to another browser, *Import* loads it again.

## Maps

- OpenTopoMap: contour lines and hiking-friendly style (default).
- OpenStreetMap standard tiles.
- Google Satellite and Google Hybrid (satellite with labels).
- Esri World Imagery (satellite).
- Overlay: Waymarked Trails hiking routes (shows the marked Kéktúra and other routes).

Your last chosen base layer is remembered. The OSM-based servers are free community services, so fine for personal planning but do not hammer them. The Google tiles are fetched directly from Google's tile servers without an API key. Google's terms only license its tiles through its own APIs, so this suits private use, can stop working at any time, and should not be used in a public app. Esri is the alternative if Google stops working.

## Getting the Kéktúra track

Export the route as GPX from [hiking.waymarkedtrails.org](https://hiking.waymarkedtrails.org) (open the route, then its GPX download), or use an official GPX if you have one. Route exports can contain several segments. If the stages look odd, check that the segments are in walking order.

## Code map

- `src/lib/plan.js` stage splitting, walking-time model, snapping
- `src/lib/gpx.js` GPX parsing, thinning to 25 m spacing, elevation smoothing
- `src/lib/overpass.js` POI queries
- `src/components/` map (Leaflet), elevation profile (SVG), stage table

---

*Built with the help of Claude (Anthropic)*
