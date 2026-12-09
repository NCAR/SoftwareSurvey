import type { Ecosystem, Language, Meta, Project, Survey, Tool, Trends } from "./types";

async function load<T>(name: string): Promise<T> {
  const res = await fetch(`${import.meta.env.BASE_URL}data/${name}.json`);
  if (!res.ok) throw new Error(`Cannot load data/${name}.json (${res.status}). Run "npm run export".`);
  return res.json() as Promise<T>;
}

export async function loadSurvey(): Promise<Survey> {
  const [meta, projects, languages, dependencies, tools, trends] = await Promise.all([
    load<Meta>("meta"),
    load<Project[]>("projects"),
    load<Language[]>("languages"),
    load<Ecosystem[]>("dependencies"),
    load<Tool[]>("tools"),
    load<Trends>("trends"),
  ]);
  return {
    meta,
    projects,
    languages,
    dependencies,
    tools,
    trends,
    byId: new Map(projects.map((p) => [p.id, p])),
    orgsByLogin: new Map(meta.orgs.map((o) => [o.login, o])),
  };
}
