import { fmtDuration, segStats } from '../lib/plan.js';

export default function StageTable({ profile, ends, settings, colors, selected, onSelect, onNudge, onAddDay, onRemoveDay }) {
  const bounds = [0, ...ends];
  const rows = ends.map((e, i) => ({ i, a: bounds[i], b: e, ...segStats(profile, bounds[i], e, settings) }));
  const total = ends.length ? segStats(profile, 0, ends[ends.length - 1], settings) : null;
  const remaining = profile.dist[profile.n - 1] - (ends.length ? profile.dist[ends[ends.length - 1]] : 0);

  return (
    <div className="table-wrap">
      <table className="stages">
        <thead>
          <tr>
            <th>Day</th>
            <th className="num">km</th>
            <th className="num">Dist</th>
            <th className="num">Up</th>
            <th className="num">Down</th>
            <th className="num">Time</th>
            <th aria-label="Adjust end" />
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.i} className={selected === r.i ? 'sel' : ''} onClick={() => onSelect(r.i)}>
              <td>
                <span className="dot" style={{ background: colors[r.i % colors.length] }} />
                {r.i + 1}
              </td>
              <td className="num muted">
                {profile.dist[r.a].toFixed(1)}–{profile.dist[r.b].toFixed(1)}
              </td>
              <td className="num">{r.km.toFixed(1)}</td>
              <td className="num">+{Math.round(r.asc)}</td>
              <td className="num">−{Math.round(r.desc)}</td>
              <td className="num">{fmtDuration(r.min)}</td>
              <td className="nudge" onClick={(e) => e.stopPropagation()}>
                <button title="End of day 1 km earlier" onClick={() => onNudge(r.i, -1)}>−1</button>
                <button title="End of day 1 km later" onClick={() => onNudge(r.i, 1)}>+1</button>
              </td>
            </tr>
          ))}
        </tbody>
        {total && (
          <tfoot>
            <tr>
              <td>All</td>
              <td />
              <td className="num">{total.km.toFixed(1)}</td>
              <td className="num">+{Math.round(total.asc)}</td>
              <td className="num">−{Math.round(total.desc)}</td>
              <td className="num">{fmtDuration(total.min)}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
      <div className="row between">
        <span className="muted small">
          {remaining > 0.05 ? `${remaining.toFixed(1)} km of the route remain unplanned` : 'Route fully planned'}
        </span>
        <span className="row">
          <button className="ghost" onClick={onRemoveDay} disabled={!ends.length}>− day</button>
          <button className="ghost" onClick={onAddDay} disabled={remaining <= 0.05}>+ day</button>
        </span>
      </div>
    </div>
  );
}
