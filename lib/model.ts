import { z } from "zod";

export interface Repo {
  id: number;
  full_name: string;
  description: string | null;
  homepage: string | null;
  language: string | null;
  private: boolean;
  visibility?: "public" | "private" | "internal";
  fork: boolean;
  archived: boolean;
  has_issues: boolean;
  topics: string[];
  updated_at: string;
  pushed_at: string | null;
  stargazers_count: number;
  forks_count: number;
  default_branch: string;
  owner: { login: string; avatar_url?: string; type?: string };
}
export type Installation = {
  id: number;
  login: string;
  organization: boolean;
  slug?: string;
  suspended: boolean;
};
export type AccountScope = "all" | "personal" | "organizations" | string[];
export function inScope(repo: Repo, scope: AccountScope) {
  if (scope === "all") return true;
  const org = repo.owner.type === "Organization";
  if (scope === "personal") return repo.owner.type === "User";
  if (scope === "organizations") return org;
  return org && scope.includes(repo.owner.login.toLowerCase());
}
export function organizationCounts(
  repos: Repo[],
  installations: Installation[],
) {
  const counts = new Map<string, { login: string; count: number }>();
  for (const item of installations) {
    if (item.organization && !item.suspended)
      counts.set(item.login.toLowerCase(), { login: item.login, count: 0 });
  }
  for (const r of repos) {
    if (r.owner.type !== "Organization") continue;
    const key = r.owner.login.toLowerCase();
    const entry = counts.get(key) ?? { login: r.owner.login, count: 0 };
    entry.count++;
    counts.set(key, entry);
  }
  return [...counts.values()].sort((a, b) => a.login.localeCompare(b.login));
}
export type Ticket = {
  id: number;
  repo: number;
  number: number;
  title: string;
  body: string;
  labels: string[];
  state: "open" | "closed";
  updated_at: string;
  author: string;
  comments: number;
};
export type Reply = {
  id: number;
  body: string;
  user: { login: string };
  created_at: string;
};
export type RawIssue = Omit<Ticket, "repo" | "author" | "labels"> & {
  labels: { name: string }[];
  user: { login: string };
  pull_request?: unknown;
};
export function ticket(raw: RawIssue, repo: number): Ticket {
  const { id, number, title, body, labels, state, updated_at, user, comments } =
    raw;
  return {
    id,
    repo,
    number,
    title,
    body: body || "",
    labels: labels.map((l) => l.name),
    state,
    updated_at,
    author: user.login,
    comments,
  };
}
export const stages = ["Open", "In progress", "In review", "Closed"];
export const statusLabels = ["", "status:in-progress", "status:review", ""];
export const regular = (labels: string[]) =>
  labels.filter((l) => !statusLabels.includes(l.toLowerCase()));
export function stage(t: Ticket) {
  return t.state === "closed"
    ? 3
    : Math.max(
        0,
        statusLabels.findIndex(
          (s) => s && t.labels.some((l) => l.toLowerCase() === s),
        ),
      );
}
export function move(t: Ticket, index: number) {
  return {
    state: index === 3 ? ("closed" as const) : ("open" as const),
    labels: [
      ...regular(t.labels),
      ...(statusLabels[index] ? [statusLabels[index]] : []),
    ],
  };
}
export const colors = [
  "#9b8aff",
  "#60a5fa",
  "#48d5aa",
  "#ffbd65",
  "#f380af",
  "#f68b64",
  "#a3adbf",
];
const folder = z.object({
  id: z.uuid(),
  parent: z.uuid().nullable(),
  name: z.string().trim().min(1).max(64),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
});
export type Folder = z.infer<typeof folder>;
const layout = z.object({
  folders: z.array(folder),
  places: z.record(z.string().regex(/^\d+$/), z.uuid()),
  favorites: z.array(z.number().int().positive()),

  collapsed: z.array(z.uuid()),
});
export type Layout = z.infer<typeof layout>;
export const githubLogin = z
  .string()
  .regex(/^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i);
const savedProfile = layout.extend({
  id: z.number().int().positive(),
  login: githubLogin,
  count: z.number().int().nonnegative(),
});
export type SavedProfile = z.infer<typeof savedProfile>;
const settings = layout.extend({
  version: z.literal(1),
  light: z.boolean(),
  list: z.boolean(),
  board: z.boolean(),
  profiles: z.array(savedProfile).default([]),
});
export type Settings = z.infer<typeof settings>;
export const initial: Settings = {
  version: 1,
  profiles: [],
  folders: [],
  places: {},
  favorites: [],
  light: false,
  list: false,
  board: true,
  collapsed: [],
};
export function parseSettings(input: unknown) {
  const s = settings.parse(input);
  validateLayout(s);
  const ids = new Set<number>();
  for (const profile of s.profiles) {
    if (ids.has(profile.id)) throw Error("Duplicate profile");
    ids.add(profile.id);
    validateLayout(profile);
  }
  return s;
}
function validateLayout(s: Layout) {
  const index = new Map(s.folders.map((f) => [f.id, f]));
  if (
    index.size !== s.folders.length ||
    Object.values(s.places).some((id) => !index.has(id))
  )
    throw Error("Invalid folder references");
  const checked = new Set<string>();
  for (const f of s.folders) {
    let id: string | null = f.id;
    const path = new Set<string>();
    while (id && !checked.has(id)) {
      if (path.has(id) || !index.has(id)) throw Error("Invalid folder tree");
      path.add(id);
      id = index.get(id)!.parent;
    }
    path.forEach((i) => checked.add(i));
  }
}
export function descendants(folders: Folder[], id: string) {
  const ids = new Set([id]);
  const children = new Map<string, string[]>();
  for (const f of folders)
    if (f.parent) {
      if (!children.has(f.parent)) children.set(f.parent, []);
      children.get(f.parent)!.push(f.id);
    }
  for (const parent of ids)
    children.get(parent)?.forEach((child) => ids.add(child));
  return ids;
}
export function organize(repos: Repo[], rule: string) {
  const groups = new Map<string, Repo[]>();
  for (const r of repos) {
    const group =
      rule === "Organization"
        ? r.owner.type === "Organization"
          ? r.owner.login
          : "Personal accounts"
        : rule === "Language"
          ? r.language || "Other"
          : rule === "Owner"
            ? r.owner.login
            : rule === "Topic"
              ? r.topics[0] || "No topics"
              : rule === "Prefix"
                ? r.full_name.split("/")[1].split(/[-_.]/)[0] || "Other"
                : r.fork
                  ? "Forks"
                  : "Originals";
    if (!groups.has(group)) groups.set(group, []);
    groups.get(group)!.push(r);
  }
  return [...groups].sort((a, b) => b[1].length - a[1].length);
}

// The caller supplies the layout for one workspace or saved profile. No folder
// in another layout can receive these assignments, even for the same repo ID.
export function groupedLayout(layout: Layout, groups: [string, Repo[]][]) {
  const folders = [...layout.folders],
    places = { ...layout.places };
  for (const [group, list] of groups) {
    const name = group.trim().slice(0, 64) || "Other";
    let folder = folders.find((f) => !f.parent && f.name === name);
    if (!folder) {
      folder = {
        id: crypto.randomUUID(),
        name,
        parent: null,
        color: colors[folders.length % colors.length],
      };
      folders.push(folder);
    }
    for (const repo of list) places[repo.id] = folder.id;
  }
  return { folders, places };
}
