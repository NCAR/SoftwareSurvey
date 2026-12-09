import { useMemo, useRef, useState, type ReactNode } from "react";
import { fmt, fmtDate, fmtFull } from "../util";

/* ---------------- tooltip ---------------- */

interface Tip {
  x: number;
  y: number;
  content: ReactNode;
}

function Tooltip({ tip }: { tip: Tip | null }) {
  if (!tip) return null;
  return (
    <div className="tooltip" style={{ left: tip.x, top: tip.y }} role="status">
      {tip.content}
    </div>
  );
}

/* ---------------- horizontal bar list (one series) ---------------- */

export interface BarItem {
  label: string;
  value: number;
  href?: string;
  detail?: ReactNode;
}

export function BarList({
  title,
  subtitle,
  items,
  limit = 15,
  unit = "repos",
  format = fmt,
}: {
  title: string;
  subtitle?: string;
  items: BarItem[];
  limit?: number;
  unit?: string;
  format?: (n: number) => string;
}) {
  const [showTable, setShowTable] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [tip, setTip] = useState<Tip | null>(null);
  const shown = expanded ? items : items.slice(0, limit);
  const max = Math.max(1, ...items.map((i) => i.value));

  return (
    <figure className="chart">
      <figcaption>
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        <button className="ghost" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable}>
          {showTable ? "Chart" : "Table"}
        </button>
      </figcaption>
      {showTable ? (
        <table className="data">
          <thead>
            <tr>
              <th>Name</th>
              <th className="num">{unit}</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.label}>
                <td>{i.href ? <a href={i.href}>{i.label}</a> : i.label}</td>
                <td className="num">{fmtFull(i.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="bars" onMouseLeave={() => setTip(null)}>
          {shown.map((i) => {
            const row = (
              <>
                <span className="bar-label" title={i.label}>
                  {i.label}
                </span>
                <span className="bar-track">
                  <span className="bar" style={{ width: `${(i.value / max) * 100}%` }} />
                  <span className="bar-value">{format(i.value)}</span>
                </span>
              </>
            );
            const onMove = (e: React.MouseEvent) =>
              setTip({
                x: e.clientX,
                y: e.clientY,
                content: (
                  <>
                    <strong>{i.label}</strong>
                    <div>
                      {fmtFull(i.value)} {unit}
                    </div>
                    {i.detail}
                  </>
                ),
              });
            return i.href ? (
              <a key={i.label} className="bar-row" href={i.href} onMouseMove={onMove}>
                {row}
              </a>
            ) : (
              <div key={i.label} className="bar-row" onMouseMove={onMove}>
                {row}
              </div>
            );
          })}
          {items.length > limit && (
            <button className="ghost more" onClick={() => setExpanded((e) => !e)}>
              {expanded ? "Show fewer" : `Show all ${items.length}`}
            </button>
          )}
        </div>
      )}
      <Tooltip tip={tip} />
    </figure>
  );
}

/* ---------------- line chart (change over snapshots) ---------------- */

export interface LineSeries {
  name: string;
  color: string;
  values: number[];
}

export function LineChart({
  title,
  subtitle,
  dates,
  series,
  height = 240,
}: {
  title: string;
  subtitle?: string;
  dates: string[];
  series: LineSeries[];
  height?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [showTable, setShowTable] = useState(false);
  const ref = useRef<SVGSVGElement>(null);
  const W = 720;
  const pad = { l: 44, r: 120, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;

  const { yMax, ticks } = useMemo(() => {
    const m = Math.max(1, ...series.flatMap((s) => s.values));
    const step = niceStep(m / 4);
    const top = Math.ceil(m / step) * step;
    return { yMax: top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
  }, [series]);

  const n = dates.length;
  const x = (i: number) => pad.l + (n === 1 ? iw / 2 : (i / (n - 1)) * iw);
  const y = (v: number) => pad.t + ih - (v / yMax) * ih;

  const onMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const box = ref.current!.getBoundingClientRect();
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = n === 1 ? 0 : Math.round(((px - pad.l) / iw) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  // End labels: spread them apart so they never overlap; a leader line ties each to its line end.
  const ends = useMemo(() => {
    const items = series.map((s) => ({ s, y0: y(s.values[n - 1] ?? 0), y: y(s.values[n - 1] ?? 0) }));
    items.sort((a, b) => a.y0 - b.y0);
    for (let i = 1; i < items.length; i++) items[i].y = Math.max(items[i].y, items[i - 1].y + 14);
    return items;
  }, [series, yMax, n]);

  return (
    <figure className="chart">
      <figcaption>
        <div>
          <h3>{title}</h3>
          {subtitle && <p className="muted">{subtitle}</p>}
        </div>
        <button className="ghost" onClick={() => setShowTable((s) => !s)} aria-pressed={showTable}>
          {showTable ? "Chart" : "Table"}
        </button>
      </figcaption>
      {series.length > 1 && (
        <ul className="legend">
          {series.map((s) => (
            <li key={s.name}>
              <span className="swatch line" style={{ background: s.color }} />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      {showTable ? (
        <div className="table-scroll">
          <table className="data">
            <thead>
              <tr>
                <th>Snapshot</th>
                {series.map((s) => (
                  <th key={s.name} className="num">
                    {s.name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {dates.map((d, i) => (
                <tr key={d}>
                  <td>{fmtDate(d)}</td>
                  {series.map((s) => (
                    <td key={s.name} className="num">
                      {fmtFull(s.values[i])}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="line-wrap">
          <svg
            ref={ref}
            viewBox={`0 0 ${W} ${height}`}
            className="line-chart"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            role="img"
            aria-label={title}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line className="grid" x1={pad.l} x2={pad.l + iw} y1={y(t)} y2={y(t)} />
                <text className="tick" x={pad.l - 8} y={y(t)} dy="0.32em" textAnchor="end">
                  {fmt(t)}
                </text>
              </g>
            ))}
            <line className="axis" x1={pad.l} x2={pad.l + iw} y1={y(0)} y2={y(0)} />
            {dates.map((d, i) =>
              n <= 8 || i === 0 || i === n - 1 || i % Math.ceil(n / 6) === 0 ? (
                <text key={d} className="tick" x={x(i)} y={height - 8} textAnchor="middle">
                  {new Date(d).toLocaleDateString("en-US", { month: "short", year: "2-digit" })}
                </text>
              ) : null,
            )}
            {hover !== null && <line className="crosshair" x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} />}
            {series.map((s) => (
              <g key={s.name}>
                <polyline
                  fill="none"
                  stroke={s.color}
                  strokeWidth={2}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  points={s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ")}
                />
                <circle className="dot" cx={x(n - 1)} cy={y(s.values[n - 1] ?? 0)} r={4} fill={s.color} />
                {hover !== null && hover !== n - 1 && (
                  <circle className="dot" cx={x(hover)} cy={y(s.values[hover])} r={4} fill={s.color} />
                )}
              </g>
            ))}
            {ends.map(({ s, y0, y: ly }) => (
              <g key={s.name}>
                {Math.abs(ly - y0) > 2 && (
                  <line className="leader" x1={x(n - 1) + 6} y1={y0} x2={x(n - 1) + 14} y2={ly} />
                )}
                <text className="end-label" x={x(n - 1) + 16} y={ly} dy="0.32em">
                  {s.name} {fmt(s.values[n - 1] ?? 0)}
                </text>
              </g>
            ))}
          </svg>
          {hover !== null && (
            <div
              className="tooltip fixed-tip"
              style={{ left: `${(x(hover) / W) * 100}%`, top: 0 }}
              role="status"
            >
              <strong>{fmtDate(dates[hover])}</strong>
              {series.map((s) => (
                <div key={s.name} className="tip-row">
                  <span className="swatch" style={{ background: s.color }} />
                  {s.name}
                  <span className="num">{fmtFull(s.values[hover])}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </figure>
  );
}

function niceStep(raw: number): number {
  const p = Math.pow(10, Math.floor(Math.log10(Math.max(raw, 1))));
  const f = raw / p;
  return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p;
}

/* ---------------- stat tile ---------------- */

export function StatTile({ label, value, note, href }: { label: string; value: string; note?: string; href?: string }) {
  const body = (
    <>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
      {note && <span className="stat-note">{note}</span>}
    </>
  );
  return href ? (
    <a className="stat" href={href}>
      {body}
    </a>
  ) : (
    <div className="stat">{body}</div>
  );
}
