import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import MapView from './components/MapView.jsx';
import ElevationProfile from './components/ElevationProfile.jsx';
import StageTable from './components/StageTable.jsx';
import { parseGpx } from './lib/gpx.js';
import { demoTrail } from './lib/demo.js';
import { hav } from './lib/geo.js';
import {
  DEFAULTS,
  autoPlan,
  buildProfile,
  fitAll,
  fmtDuration,
  indexAtKm,
  nearestIndex,
  nextEnd,
  orient,
  slideDay,
  slideRange,
} from './lib/plan.js';
import { downloadJson, loadKey, saveKey } from './lib/storage.js';
import { POI_TYPES, fetchPois, poisNear } from './lib/overpass.js';

const COLORS = ['#e4572e', '#2e86ab', '#7b9e2f', '#a24bb8', '#e0a100', '#139a8a', '#c2417a', '#6a6fd1'];
const KEY = 'current-plan';

const emptyState = () => ({
  name: 'My long-distance hike',
  trail: null, // { name, pts, hasElevation }
  settings: { ...DEFAULTS, startIdx: 0, direction: 'forward' },
  ends: [],
  pois: [],
});

export default function App() {
  const [st, setSt] = useState(emptyState);
  const [loaded, setLoaded] = useState(false);
  const [savedAt, setSavedAt] = useState(null);
  const [selected, setSelected] = useState(null);
  const [focus, setFocus] = useState(null);
  const [pickMode, setPickMode] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [visibleTypes, setVisibleTypes] = useState({ lodging: true, shelter: true, water: true, food: false, shop: false });
  const fileRef = useRef(null);
  const importRef = useRef(null);

  // restore the autosaved plan
  useEffect(() => {
    loadKey(KEY)
      .then((saved) => {
        if (saved?.trail) setSt({ ...emptyState(), ...saved, settings: { ...emptyState().settings, ...saved.settings } });
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  // debounced autosave
  useEffect(() => {
    if (!loaded) return undefined;
    const t = setTimeout(() => {
      saveKey(KEY, st)
        .then(() => setSavedAt(new Date()))
        .catch(() => setMessage('Autosave failed (is browser storage blocked?). Use Export to keep your plan.'));
    }, 700);
    return () => clearTimeout(t);
  }, [st, loaded]);

  const { settings } = st;
  const trailPts = st.trail?.pts;
  const trailId = st.trail ? `${st.trail.name}|${st.trail.pts.length}` : '';
  const routeId = `${trailId}|${settings.startIdx}|${settings.direction}`;
  const route = useMemo(
    () => (trailPts ? orient(trailPts, settings.startIdx, settings.direction) : []),
    [trailPts, settings.startIdx, settings.direction],
  );
  const profile = useMemo(() => buildProfile(route), [route]);
  const trailProfile = useMemo(() => (trailPts ? buildProfile(trailPts) : null), [trailPts]);
  const waypoints = st.trail?.waypoints;

  // GPX waypoints that lie within 300 m of the planned route, with their position along it
  const wptInfo = useMemo(() => {
    if (!waypoints?.length || route.length < 2) return [];
    const out = [];
    for (const q of waypoints) {
      const i = nearestIndex(route, q.lat, q.lon);
      if (hav([q.lat, q.lon], route[i]) <= 0.3) out.push({ ...q, idx: i, km: profile.dist[i] });
    }
    return out.sort((a, b) => a.km - b.km);
  }, [waypoints, route, profile]);
  const wpKm = useMemo(() => wptInfo.map((w) => w.km), [wptInfo]);

  const patch = (p) => setSt((s) => ({ ...s, ...p }));
  const patchSettings = (p) => setSt((s) => ({ ...s, settings: { ...s.settings, ...p } }));

  const planFor = (nextSettings, nextTrail = st.trail) => {
    const r = orient(nextTrail.pts, nextSettings.startIdx, nextSettings.direction);
    return autoPlan(buildProfile(r), nextSettings);
  };

  const loadTrail = (trail) => {
    const s = { ...settings, startIdx: 0, direction: 'forward' };
    setSt((cur) => ({ ...cur, trail, settings: s, ends: planFor(s, trail), pois: [] }));
    setSelected(null);
    setMessage(
      trail.hasElevation ? '' : 'This GPX has no elevation data, so ascent counts as 0. Times use distance only.',
    );
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const trail = parseGpx(await file.text());
      loadTrail(trail);
      if (st.name === emptyState().name) patch({ name: trail.name });
    } catch (err) {
      setMessage(err.message);
    }
  };

  const changeStart = (startIdx, direction = settings.direction) => {
    const s = { ...settings, startIdx, direction };
    setSt((cur) => ({ ...cur, settings: s, ends: planFor(s), pois: [] }));
    setSelected(null);
  };

  const replan = () => {
    setSt((cur) => ({ ...cur, ends: planFor(cur.settings) }));
    setSelected(null);
  };

  const fitWhole = () => {
    setSt((cur) => ({ ...cur, ends: fitAll(profile, cur.settings, cur.settings.days) }));
    setSelected(null);
  };

  const moveEnd = useCallback((i, idx) => {
    setSt((cur) => {
      if (cur.ends[i] === idx) return cur;
      const ends = cur.ends.slice();
      ends[i] = idx;
      return { ...cur, ends };
    });
    setSelected(i);
  }, []);

  const nudge = (i, km) => {
    const lo = (i > 0 ? st.ends[i - 1] : 0) + 1;
    const hi = i < st.ends.length - 1 ? st.ends[i + 1] - 1 : profile.n - 1;
    const idx = indexAtKm(profile, profile.dist[st.ends[i]] + km, lo, Math.max(lo, hi));
    moveEnd(i, idx);
  };

  // Sliding a whole day (day 2 and later). Both ends move together; the neighbours absorb the change.
  const slideRef = useRef(null);
  const slideStart = (i) => {
    slideRef.current = { i, ends: st.ends.slice() };
    setSelected(i);
  };
  const slideBy = (i, snapEnds, deltaKm) => {
    setSt((cur) => ({ ...cur, ends: slideDay(profile, snapEnds, i, deltaKm) }));
    setSelected(i);
  };
  // map version: the grip follows the pointer; returns the route point it snaps to
  const slideOnMap = (i, lat, lng) => {
    const snap = slideRef.current;
    if (!snap || snap.i !== i) return null;
    const r = slideRange(profile, snap.ends, i);
    if (!r) return null;
    const midKm = (profile.dist[snap.ends[i - 1]] + profile.dist[snap.ends[i]]) / 2;
    const lo = indexAtKm(profile, midKm + r.min);
    const hi = indexAtKm(profile, midKm + r.max);
    const idx = nearestIndex(route, lat, lng, lo, Math.max(lo, hi));
    slideBy(i, snap.ends, profile.dist[idx] - midKm);
    return route[idx];
  };

  const addDay = () => {
    const prev = st.ends.length ? st.ends[st.ends.length - 1] : 0;
    if (prev >= profile.n - 1) return;
    setSt((cur) => ({ ...cur, ends: [...cur.ends, nextEnd(profile, cur.settings, prev)], settings: { ...cur.settings, days: cur.ends.length + 1 } }));
  };
  const removeDay = () =>
    setSt((cur) => ({ ...cur, ends: cur.ends.slice(0, -1), settings: { ...cur.settings, days: Math.max(1, cur.ends.length - 1) } }));

  const findPois = async () => {
    setBusy(true);
    setMessage('Searching OpenStreetMap near each day end…');
    try {
      const points = st.ends.map((e) => route[e]);
      const pois = await fetchPois(points, 2000);
      patch({ pois });
      setMessage(`Found ${pois.length} places within 2 km of the day ends.`);
    } catch (err) {
      setMessage(err.message || 'Could not reach the Overpass API.');
    } finally {
      setBusy(false);
    }
  };

  const exportPlan = () => downloadJson(st, `${st.name.replace(/[^\w-]+/g, '_') || 'plan'}.trailplan.json`);
  const importPlan = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (!data.trail?.pts?.length) throw new Error('This is not a trail planner file.');
      setSt({ ...emptyState(), ...data, settings: { ...emptyState().settings, ...data.settings } });
      setSelected(null);
      setMessage('Plan imported.');
    } catch (err) {
      setMessage(err.message);
    }
  };

  const newPlan = () => {
    setSt(emptyState());
    setSelected(null);
    setMessage('');
  };

  const dayWpts = (() => {
    if (selected == null || st.ends[selected] == null) return [];
    const a = selected === 0 ? -1 : st.ends[selected - 1];
    return wptInfo.filter((w) => w.idx > a && w.idx <= st.ends[selected]);
  })();
  const dayStartKm = selected == null || selected === 0 ? 0 : profile.dist[st.ends[selected - 1]] || 0;

  const stageEndPoint = selected != null && st.ends[selected] != null ? route[st.ends[selected]] : null;
  const nearby = stageEndPoint ? poisNear(st.pois, stageEndPoint, 2).filter((p) => visibleTypes[p.type]) : [];
  const trailLen = trailProfile ? trailProfile.dist[trailProfile.n - 1] : 0;
  const trailAsc = trailProfile ? trailProfile.asc[trailProfile.n - 1] : 0;

  const numField = (key, label, unit, step = 1, min = 0) => (
    <label className="field" htmlFor={`f-${key}`}>
      <span>{label}</span>
      <span className="input-unit">
        <input
          id={`f-${key}`}
          type="number"
          min={min}
          step={step}
          value={settings[key]}
          onChange={(e) => patchSettings({ [key]: e.target.value === '' ? '' : Number(e.target.value) })}
          onBlur={(e) => e.target.value === '' && patchSettings({ [key]: DEFAULTS[key] })}
        />
        <em>{unit}</em>
      </span>
    </label>
  );

  return (
    <div className="app">
      <aside className="side">
        <header className="head">
          <h1>Trail Planner</h1>
          <input
            className="name"
            aria-label="Plan name"
            value={st.name}
            onChange={(e) => patch({ name: e.target.value })}
          />
          <div className="row between small muted">
            <span>{savedAt ? `Autosaved ${savedAt.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : 'Autosaves in this browser'}</span>
            <span className="row">
              <button className="ghost" onClick={exportPlan} disabled={!st.trail}>Export</button>
              <button className="ghost" onClick={() => importRef.current.click()}>Import</button>
              <button className="ghost" onClick={newPlan}>New</button>
            </span>
          </div>
          <input ref={importRef} type="file" accept=".json,application/json" hidden onChange={importPlan} />
        </header>

        {message && <p className="notice" role="status">{message}</p>}

        <section>
          <h2>Trail</h2>
          <div className="row">
            <button className="primary" onClick={() => fileRef.current.click()}>Upload GPX</button>
            <button className="ghost" onClick={() => loadTrail(demoTrail())}>Try demo trail</button>
          </div>
          <input ref={fileRef} type="file" accept=".gpx,application/gpx+xml,text/xml" hidden onChange={onFile} />
          {st.trail ? (
            <p className="small muted">
              {st.trail.name}: {trailLen.toFixed(0)} km, +{Math.round(trailAsc)} m total ascent
              {waypoints?.length ? `, ${waypoints.length} waypoints` : ''}
            </p>
          ) : (
            <p className="small muted">Upload a GPX of the whole trail, for example the Országos Kéktúra.</p>
          )}
        </section>

        {st.trail && (
          <>
            <section>
              <h2>Start and direction</h2>
              <div className="row wrap">
                <button className="ghost" onClick={() => changeStart(0, 'forward')}>Start at beginning</button>
                <button className="ghost" onClick={() => changeStart(st.trail.pts.length - 1, 'reverse')}>Start at end</button>
                <button className={pickMode ? 'primary' : 'ghost'} onClick={() => setPickMode((v) => !v)}>
                  {pickMode ? 'Click the map…' : 'Pick start on map'}
                </button>
              </div>
              <label className="field" htmlFor="f-dir">
                <span>Direction</span>
                <select
                  id="f-dir"
                  value={settings.direction}
                  onChange={(e) => changeStart(settings.startIdx, e.target.value)}
                >
                  <option value="forward">Along the file (towards its end)</option>
                  <option value="reverse">Against the file (towards its beginning)</option>
                </select>
              </label>
              <p className="small muted">
                Route from the start: {profile.dist[profile.n - 1]?.toFixed(1) ?? 0} km, +{Math.round(profile.asc[profile.n - 1] || 0)} m
              </p>
            </section>

            <section>
              <h2>Daily target</h2>
              <div className="grid2">
                {numField('days', 'Days', 'days', 1, 1)}
                {numField('kmPerDay', 'Distance', 'km', 1, 1)}
                {numField('ascPerDay', 'Ascent', 'm', 50, 0)}
              </div>
              <details>
                <summary>Walking speed</summary>
                <div className="grid2">
                  {numField('speed', 'Flat speed', 'km/h', 0.5, 1)}
                  {numField('minPer100', 'Per 100 m up', 'min', 1, 0)}
                </div>
              </details>
              <p className="small muted">
                One day ≈ {fmtDuration((settings.kmPerDay / settings.speed) * 60 + (settings.ascPerDay / 100) * settings.minPer100)} of walking.
              </p>
              <div className="row wrap">
                <button className="primary" onClick={replan}>Plan from start</button>
                <button className="ghost" onClick={fitWhole} title="Split the whole remaining route into the chosen number of equal days">
                  Fit whole route in {settings.days} days
                </button>
              </div>
            </section>

            <section>
              <h2>Stages</h2>
              <StageTable
                profile={profile}
                ends={st.ends}
                settings={settings}
                colors={COLORS}
                selected={selected}
                onSelect={(i) => {
                  setSelected(i);
                  setFocus({ i, t: Date.now() });
                }}
                onNudge={nudge}
                onAddDay={addDay}
                onRemoveDay={removeDay}
              />
              <p className="small muted">
                Drag a numbered pin to move where a day ends. Drag the ↔ grip on the map, or the coloured band on the
                profile, to slide a whole day along the trail. Day 1 always starts at your start point.
              </p>
              {selected != null && wptInfo.length > 0 && (
                <div>
                  <h3>
                    <span className="dot wpt-dot" />
                    Day {selected + 1} waypoints ({dayWpts.length})
                  </h3>
                  {dayWpts.length === 0 ? (
                    <p className="small muted">None within 300 m of this day's route.</p>
                  ) : (
                    <ul className="poi-list">
                      {dayWpts.slice(0, 40).map((w, k) => (
                        <li key={`${w.idx}-${k}`}>
                          <span className="dot wpt-dot" />
                          <span>{w.name || 'Waypoint'}</span>
                          <span className="muted num">{(w.km - dayStartKm).toFixed(1)} km</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {dayWpts.length > 40 && <p className="small muted">+{dayWpts.length - 40} more</p>}
                </div>
              )}
            </section>

            <section>
              <h2>Places near day ends</h2>
              <button className="ghost" onClick={findPois} disabled={busy || !st.ends.length}>
                {busy ? 'Searching…' : st.pois.length ? 'Refresh places' : 'Find lodging, water, shelters'}
              </button>
              <div className="chips">
                {Object.entries(POI_TYPES).map(([k, v]) => (
                  <label key={k} className="chip">
                    <input
                      type="checkbox"
                      checked={!!visibleTypes[k]}
                      onChange={(e) => setVisibleTypes((t) => ({ ...t, [k]: e.target.checked }))}
                    />
                    <span className="dot" style={{ background: v.color }} />
                    {v.label}
                  </label>
                ))}
              </div>
              {selected == null ? (
                <p className="small muted">Select a day to list places within 2 km of where it ends.</p>
              ) : (
                <div>
                  <h3>Day {selected + 1} end</h3>
                  {nearby.length === 0 ? (
                    <p className="small muted">{st.pois.length ? 'Nothing found within 2 km for the selected types.' : 'Search first.'}</p>
                  ) : (
                    <ul className="poi-list">
                      {nearby.slice(0, 12).map((p) => (
                        <li key={p.id}>
                          <span className="dot" style={{ background: POI_TYPES[p.type].color }} />
                          <span>
                            {p.name}
                            <small className="muted"> {p.kind?.replace(/_/g, ' ')}</small>
                          </span>
                          <span className="muted num">{p.km.toFixed(1)} km</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </section>
          </>
        )}
      </aside>

      <main className="main">
        <MapView
          trail={trailPts}
          trailId={trailId}
          pts={route}
          profile={profile}
          routeId={routeId}
          ends={st.ends}
          colors={COLORS}
          waypoints={waypoints}
          onSlideStart={slideStart}
          onSlide={slideOnMap}
          pickMode={pickMode}
          onPick={(idx) => {
            setPickMode(false);
            changeStart(idx);
          }}
          onMoveEnd={moveEnd}
          focus={focus}
          pois={st.pois}
          visibleTypes={visibleTypes}
        />
        {route.length > 1 && st.ends.length > 0 && (
          <ElevationProfile
            pts={route}
            profile={profile}
            ends={st.ends}
            colors={COLORS}
            onMoveEnd={moveEnd}
            onSlide={slideBy}
            wpKm={wpKm}
            selected={selected}
            onSelect={setSelected}
          />
        )}
      </main>
    </div>
  );
}
