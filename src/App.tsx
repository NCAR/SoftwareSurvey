import { useEffect, useState } from "react";
import { loadSurvey } from "./data";
import type { Survey } from "./types";
import { fmtDate, href, useRoute } from "./util";
import { Dependencies } from "./views/Dependencies";
import { LanguageDetail, Languages } from "./views/Languages";
import { Orgs, Tools } from "./views/Orgs";
import { Overview } from "./views/Overview";
import { ProjectDetail, Projects } from "./views/Projects";

const NAV = [
  ["", "Overview"],
  ["projects", "Projects"],
  ["languages", "Languages"],
  ["dependencies", "Dependencies"],
  ["tools", "Tools"],
  ["orgs", "Organizations"],
] as const;

export function App() {
  const [survey, setSurvey] = useState<Survey | null>(null);
  const [error, setError] = useState<string | null>(null);
  const route = useRoute();

  useEffect(() => {
    loadSurvey().then(setSurvey, (e: Error) => setError(e.message));
  }, []);

  const [section = "", ...rest] = route.path;
  const sub = rest.join("/");

  let title: string = NAV.find(([k]) => k === section)?.[1] ?? "Overview";
  let body = null;
  if (survey) {
    if (section === "projects" && sub) {
      title = sub;
      body = <ProjectDetail s={survey} id={sub} />;
    } else if (section === "projects") body = <Projects s={survey} />;
    else if (section === "languages" && sub) {
      title = sub;
      body = <LanguageDetail s={survey} name={sub} />;
    } else if (section === "languages") body = <Languages s={survey} />;
    else if (section === "dependencies") body = <Dependencies s={survey} />;
    else if (section === "tools") body = <Tools s={survey} />;
    else if (section === "orgs") body = <Orgs s={survey} />;
    else body = <Overview s={survey} />;
  }

  return (
    <div className="viz-root">
      <header className="top">
        <a className="brand" href="#/">
          UCAR/NCAR Software Survey
        </a>
        <nav>
          {NAV.map(([k, label]) => (
            <a key={k} href={href(k)} className={section === k ? "on" : ""}>
              {label}
            </a>
          ))}
        </nav>
      </header>
      <main>
        <div className="page-head">
          <h1>{title}</h1>
          {survey && (
            <span className="muted">
              Snapshot {survey.meta.snapshot.id} · {fmtDate(survey.meta.snapshot.date)}
            </span>
          )}
        </div>
        {error && <p className="notice error">{error}</p>}
        {!survey && !error && <p className="muted">Loading…</p>}
        {body}
      </main>
      <footer>
        Data from the GitHub REST API. Collected with <code>collect/collect.py</code> and exported with{" "}
        <code>collect/export.py</code>.
      </footer>
    </div>
  );
}
