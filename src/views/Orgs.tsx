import { BarList } from "../components/Charts";
import type { Survey } from "../types";
import { fmt, href } from "../util";

export function Orgs({ s }: { s: Survey }) {
  return (
    <>
      {s.meta.groups.map((g) => {
        const orgs = s.meta.orgs.filter((o) => o.group === g);
        if (!orgs.length) return null;
        return (
          <section key={g}>
            <h2 className="group-title">{g}</h2>
            <div className="cards orgs">
              {orgs.map((o) => (
                <article key={o.login} className="card org">
                  <img className="org-avatar" src={`${o.avatar}${o.avatar.includes("?") ? "&" : "?"}s=96`} alt="" loading="lazy" />
                  <div className="card-body">
                    <h3>
                      <a href={o.url} target="_blank" rel="noreferrer">
                        {o.name || o.login}
                      </a>
                    </h3>
                    <div className="muted">{o.login}</div>
                    {o.description && <p className="desc">{o.description}</p>}
                    <div className="card-meta">
                      <a href={href("projects", { org: o.login })}>{fmt(o.active)} active</a>
                      <a href={href("projects", { org: o.login, all: "1" })}>{fmt(o.publicRepos)} public</a>
                      <span>★ {fmt(o.stars)}</span>
                    </div>
                    {o.blog && (
                      <div className="card-links">
                        <a href={o.blog.startsWith("http") ? o.blog : `https://${o.blog}`} target="_blank" rel="noreferrer">
                          Website ↗
                        </a>
                      </div>
                    )}
                  </div>
                </article>
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function Tools({ s }: { s: Survey }) {
  const cats = [...new Set(s.tools.map((t) => t.category))];
  return (
    <>
      <p className="muted">
        The collector detects tools from file names. Docker, Compose and Helm files count in any folder. The other tools count
        only at the root of the repository.
      </p>
      <section className="grid-2">
        {cats.map((c) => (
          <BarList
            key={c}
            title={c}
            items={s.tools
              .filter((t) => t.category === c)
              .sort((a, b) => b.count - a.count)
              .map((t) => ({ label: t.name, value: t.count, href: href("projects", { tool: t.name }) }))}
          />
        ))}
      </section>
    </>
  );
}
