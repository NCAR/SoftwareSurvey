import { useState } from "react";
import type { Org, Project } from "../types";
import { ago, fmt, href, languageColor } from "../util";

/** Thin segmented bar of the language shares in one repo. */
export function LanguageBar({ languages }: { languages: [string, number][] }) {
  if (!languages.length) return null;
  const top = languages.slice(0, 5);
  const rest = 1 - top.reduce((a, [, v]) => a + v, 0);
  const parts = rest > 0.005 ? [...top, ["Other", rest] as [string, number]] : top;
  return (
    <div className="lang-block">
      <div
        className="seg-bar"
        role="img"
        aria-label={parts.map(([l, v]) => `${l} ${Math.round(v * 100)}%`).join(", ")}
      >
        {parts.map(([l, v]) => (
          <span
            key={l}
            title={`${l} ${(v * 100).toFixed(1)}%`}
            style={{ flexGrow: v, background: l === "Other" ? "var(--series-other)" : languageColor(l) }}
          />
        ))}
      </div>
      <ul className="lang-legend">
        {top.slice(0, 3).map(([l, v]) => (
          <li key={l}>
            <span className="swatch" style={{ background: languageColor(l) }} />
            <a href={href(`languages/${encodeURIComponent(l)}`)}>{l}</a>
            <span className="muted"> {Math.round(v * 100)}%</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A rich link: social preview image, owner avatar, summary, languages and links. */
export function ProjectCard({ p, org }: { p: Project; org?: Org }) {
  const [imgOk, setImgOk] = useState(true);
  const preview = `https://opengraph.githubassets.com/survey/${p.id}`;
  return (
    <article className={`card project${p.active ? "" : " inactive"}`}>
      <a className="preview" href={p.url} target="_blank" rel="noreferrer" tabIndex={-1} aria-hidden>
        {imgOk ? (
          <img src={preview} alt="" loading="lazy" onError={() => setImgOk(false)} />
        ) : (
          <div className="preview-fallback">{p.name}</div>
        )}
      </a>
      <div className="card-body">
        <div className="card-owner">
          {org?.avatar && <img className="avatar" src={`${org.avatar}&s=40`} alt="" loading="lazy" />}
          <a href={href("projects", { org: p.org })}>{p.org}</a>
          {!p.active && <span className="badge">{p.archived ? "archived" : p.fork ? "fork" : "inactive"}</span>}
        </div>
        <h3>
          <a href={p.url} target="_blank" rel="noreferrer">
            {p.name}
          </a>
        </h3>
        {p.description && <p className="desc">{p.description}</p>}
        <LanguageBar languages={p.languages} />
        {p.topics.length > 0 && (
          <ul className="chips">
            {p.topics.slice(0, 6).map((t) => (
              <li key={t}>
                <a href={href("projects", { q: t })}>{t}</a>
              </li>
            ))}
          </ul>
        )}
        <div className="card-meta">
          <span title="Stars">★ {fmt(p.stars)}</span>
          <span title="Forks">⑂ {fmt(p.forks)}</span>
          <span title={`Last push ${p.pushed ?? ""}`}>pushed {ago(p.pushed)}</span>
          {p.license && <span>{p.license}</span>}
        </div>
        <div className="card-links">
          <a href={p.url} target="_blank" rel="noreferrer">
            GitHub ↗
          </a>
          {p.homepage && (
            <a href={p.homepage.startsWith("http") ? p.homepage : `https://${p.homepage}`} target="_blank" rel="noreferrer">
              {hostname(p.homepage)} ↗
            </a>
          )}
          <a href={href(`projects/${p.id}`)}>Details</a>
        </div>
      </div>
    </article>
  );
}

function hostname(url: string): string {
  try {
    return new URL(url.startsWith("http") ? url : `https://${url}`).hostname.replace(/^www\./, "");
  } catch {
    return "Website";
  }
}
