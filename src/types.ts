export interface Project {
  id: string;
  org: string;
  name: string;
  group: string | null;
  url: string;
  homepage: string | null;
  description: string | null;
  license: string | null;
  created: string | null;
  pushed: string | null;
  stars: number;
  forks: number;
  issues: number;
  archived: boolean;
  fork: boolean;
  active: boolean;
  detailed: boolean;
  language: string | null;
  /** [language, share 0..1], largest first */
  languages: [string, number][];
  topics: string[];
  tools: string[];
  /** ecosystem -> direct dependency names */
  deps: Record<string, string[]>;
  firstSeen: number;
}

export interface Language {
  name: string;
  repoCount: number;
  primary: number;
  bytes: number;
  repos: string[];
}

export interface Ecosystem {
  id: string;
  label: string;
  directDistinct: number;
  graphDistinct: number;
  direct: { name: string; count: number; repos: string[] }[];
  graph: { name: string; count: number }[];
}

export interface Tool {
  name: string;
  category: string;
  count: number;
  repos: string[];
}

export interface Trends {
  snapshots: { id: number; date: string; total: number; active: number; stars: number }[];
  languages: Record<string, number[]>;
  orgs: Record<string, number[]>;
}

export interface Org {
  login: string;
  name: string | null;
  description: string | null;
  url: string;
  avatar: string;
  blog: string | null;
  group: string;
  publicRepos: number;
  active: number;
  stars: number;
}

export interface Meta {
  exportedAt: string;
  snapshot: { id: number; date: string; activeSince: string };
  snapshotCount: number;
  languageShareThreshold: number;
  groups: string[];
  orgs: Org[];
  counts: { repos: number; active: number; detailed: number; languages: number; packages: number };
}

export interface Survey {
  meta: Meta;
  projects: Project[];
  languages: Language[];
  dependencies: Ecosystem[];
  tools: Tool[];
  trends: Trends;
  byId: Map<string, Project>;
  orgsByLogin: Map<string, Org>;
}
