import { z } from "zod";
import type { Workspace, PublicPage } from "./db";
import {
  githubLogin,
  groupedLayout,
  initial,
  organize,
  type Repo,
  type SavedProfile,
  type Settings,
} from "./model";

const person = z.object({
  login: githubLogin,
  id: z.number().int().positive(),
  type: z.literal("User"),
});
export type Person = Pick<SavedProfile, "login" | "id">;
export const profileKey = (id: number) => "public-profile:" + id;
export const avatar = (id: number) =>
  "https://avatars.githubusercontent.com/u/" + id + "?s=80";

class PublicRateLimit extends Error {}

// Intentionally independent of the signed-in gateway and its token. Public
// profiles work in the demo and cannot use a collaborator's private access.
async function github(
  path: string,
  signal?: AbortSignal,
  etag?: string,
  raw = false,
) {
  const res = await fetch("https://api.github.com" + path, {
    credentials: "omit",
    referrerPolicy: "no-referrer",
    redirect: "error",
    cache: raw ? "default" : "no-store",
    headers: {
      Accept: raw
        ? "application/vnd.github.raw+json"
        : "application/vnd.github+json",
      ...(etag ? { "If-None-Match": etag } : {}),
    },
    signal: signal
      ? AbortSignal.any([signal, AbortSignal.timeout(25000)])
      : AbortSignal.timeout(25000),
  });
  if (res.status === 403 || res.status === 429) {
    const reset = Number(res.headers.get("x-ratelimit-reset"));
    throw new PublicRateLimit(
      "GitHub limited public requests. Try again " +
        (reset
          ? "after " + new Date(reset * 1000).toLocaleTimeString()
          : "in a few minutes") +
        ".",
    );
  }
  if (!res.ok && res.status !== 304 && res.status !== 404)
    throw Error("GitHub could not load public data. Please try again.");
  return res;
}

export async function findPeople(
  input: string,
  signal?: AbortSignal,
): Promise<Person[]> {
  const name = input.trim().replace(/^@/, "");
  if (!githubLogin.safeParse(name).success)
    throw Error("Enter a GitHub username or part of one.");
  const q = encodeURIComponent(name + " in:login type:user");
  // Search has a separate, smaller rate limit. Direct handle lookup may
  // still work when partial matches are temporarily unavailable.
  const res = await github(
    "/search/users?q=" + q + "&per_page=20",
    signal,
  ).catch((e) => {
    if (e instanceof PublicRateLimit) return e;
    throw e;
  });
  if (res instanceof PublicRateLimit) {
    const exact = await lookupPerson(name, signal);
    if (!exact) throw res;
    return [exact];
  }
  const results = z
    .object({ items: z.array(z.unknown()) })
    .parse(await res.json());
  const users = results.items.flatMap((item) => {
    const user = person.safeParse(item);
    return user.success ? [user.data] : [];
  });
  const exact = users.findIndex(
    (u) => u.login.toLowerCase() === name.toLowerCase(),
  );
  if (exact >= 0) users.unshift(...users.splice(exact, 1));
  else {
    // GitHub search can miss a new account or rank an exact handle off page one.
    const user = await lookupPerson(name, signal);
    if (user) users.unshift(user);
  }
  return users.slice(0, 20);
}

async function lookupPerson(name: string, signal?: AbortSignal) {
  const lookup = await github("/users/" + name, signal);
  if (lookup.ok) return person.safeParse(await lookup.json()).data;
}

const publicRepo = z.object({
  id: z.number().int().positive(),
  full_name: z.string(),
  owner: person,
  private: z.literal(false),
  visibility: z.literal("public"),
  description: z.string().nullable(),
  homepage: z.string().nullable(),
  language: z.string().nullable(),
  fork: z.boolean(),
  archived: z.boolean(),
  has_issues: z.boolean(),
  topics: z.array(z.string()).default([]),
  updated_at: z.string(),
  pushed_at: z.string().nullable(),
  stargazers_count: z.number(),
  forks_count: z.number(),
  default_branch: z.string(),
});
function normalize(item: unknown, who: Person): Repo[] {
  const checked = publicRepo.safeParse(item);
  if (!checked.success) return [];
  const r = checked.data;
  if (
    r.owner.id !== who.id ||
    r.owner.login.toLowerCase() !== who.login.toLowerCase() ||
    !r.full_name.toLowerCase().startsWith(who.login.toLowerCase() + "/")
  )
    return [];
  return [{ ...r, owner: { login: r.owner.login, type: "User" } }];
}

export async function publicRepos(db: Workspace, id: number) {
  const pages = await db.publicPages.where("profile").equals(id).toArray();
  return uniqueRepos(pages);
}
function uniqueRepos(pages: PublicPage[]) {
  const byId = new Map<number, Repo>();
  for (const page of pages)
    for (const r of page.repos) if (r.private === false) byId.set(r.id, r);
  return [...byId.values()];
}

export async function syncProfile(
  db: Workspace,
  who: Person,
  options: {
    create?: boolean;
    group?: string;
    signal?: AbortSignal;
    progress?: (count: number) => void;
  } = {},
) {
  const login = githubLogin.parse(who.login);
  const pages: PublicPage[] = [],
    changed: PublicPage[] = [];
  let count = 0;
  for (let page = 1; ; page++) {
    const prior = await db.publicPages.get([who.id, page]);
    const res = await github(
      "/users/" +
        login +
        "/repos?type=owner&sort=full_name&direction=asc&per_page=100&page=" +
        page,
      options.signal,
      prior?.etag,
    );
    let data: PublicPage;
    if (res.status === 304 && prior) data = prior;
    else {
      if (res.status === 404)
        throw Error("This GitHub profile is no longer available.");
      const items = z.array(z.unknown()).parse(await res.json());
      const next = res.headers.get("link");
      data = {
        profile: who.id,
        page,
        etag: res.headers.get("etag") || undefined,
        more: next ? next.includes('rel="next"') : items.length === 100,
        repos: items.flatMap((row) => normalize(row, who)),
      };
      changed.push(data);
    }
    pages.push(data);
    count += data.repos.length;
    options.progress?.(count);
    if (!data.more) break;
  }
  const repos = uniqueRepos(pages);
  // Commit pages, folder assignments and the saved link together. Failed or
  // cancelled pagination leaves the last complete snapshot intact.
  await db.transaction("rw", db.publicPages, db.prefs, db.stamps, async () => {
    options.signal?.throwIfAborted();
    const s = (await db.prefs.get("settings")) || initial;
    const old = s.profiles.find((p) => p.id === who.id);
    if (!old && !options.create) return;
    const profile: SavedProfile = old || {
      id: who.id,
      login,
      count: 0,
      folders: [],
      places: {},
      favorites: [],
      collapsed: [],
    };
    if (!old && options.group)
      Object.assign(
        profile,
        groupedLayout(profile, organize(repos, options.group)),
      );
    const ids = new Set(repos.map((r) => r.id));
    const next = {
      ...profile,
      login,
      count: repos.length,
      places: Object.fromEntries(
        Object.entries(profile.places).filter(([key]) => ids.has(Number(key))),
      ),
      favorites: profile.favorites.filter((id) => ids.has(id)),
    };
    if (!old || JSON.stringify(old) !== JSON.stringify(next))
      await db.prefs.put(
        {
          ...s,
          profiles: old
            ? s.profiles.map((p) => (p.id === who.id ? next : p))
            : [...s.profiles, next],
        },
        "settings",
      );
    if (changed.length) await db.publicPages.bulkPut(changed);
    await db.publicPages
      .where("[profile+page]")
      .between([who.id, pages.length + 1], [who.id, Infinity], true, true)
      .delete();
    await db.stamps.put({ key: profileKey(who.id), time: Date.now() });
  });
  return repos.length;
}

export async function replaceSettings(db: Workspace, settings: Settings) {
  await db.transaction("rw", db.prefs, db.publicPages, db.stamps, async () => {
    const old = await db.prefs.get("settings");
    for (const profile of old?.profiles || []) {
      if (!settings.profiles.some((p) => p.id === profile.id)) {
        await db.publicPages.where("profile").equals(profile.id).delete();
        await db.stamps.delete(profileKey(profile.id));
      }
    }
    await db.prefs.put(settings, "settings");
  });
}

export async function publicReadme(r: Repo, signal: AbortSignal) {
  const [owner, name] = r.full_name.split("/");
  if (
    r.private ||
    !githubLogin.safeParse(owner).success ||
    !name ||
    !/^[-.\w]+$/.test(name) ||
    /^\.{1,2}$/.test(name)
  )
    throw Error("Invalid public repository");
  const res = await github(
    "/repos/" + owner + "/" + name + "/readme",
    signal,
    undefined,
    true,
  );
  return res.status === 404 ? null : res.text();
}
