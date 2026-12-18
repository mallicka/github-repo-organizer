import type { Workspace, Stamp } from "./db";
import {
  ticket,
  type Repo,
  type Reply,
  type RawIssue,
  type Ticket,
} from "./model";
import { endpoint, type Operation, type Changes } from "./github";

type Result<T> = { data: T; etag?: string; more?: boolean };
async function call<T>(
  db: Workspace,
  query: Operation,
  etag?: string,
): Promise<Result<T> | null> {
  const response = await fetch("/api/github", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ query, user: db.account, etag }),
  });
  if (response.status === 304) return null;
  const result = await response.json().catch(() => null);
  if (!response.ok || !result)
    throw Error(result?.message || "Unable to reach GitHub.");
  return result;
}
const minute = 60000;
const week = 7 * 24 * 60 * minute;
// Keep page membership alongside each validator so unchanged pages need no payload.
async function pages<T extends { id: number }>(
  db: Workspace,
  build: (page: number) => Operation,
  full: boolean,
) {
  const keys: string[] = [];
  const changed: T[] = [],
    stamps: Stamp[] = [],
    ids = new Set<number>();
  for (let page = 1; ; page++) {
    const query = build(page),
      key = endpoint(query);
    keys.push(key);
    const old = await db.stamps.get(key);
    const result = await call<T[]>(db, query, full ? undefined : old?.etag);
    const stamp = result
      ? {
          key,
          more: result.more,
          ids: result.data.map((item) => item.id),
          etag: result.etag,
        }
      : old!;
    if (result) {
      changed.push(...result.data);
      stamps.push(stamp);
    }
    stamp.ids?.forEach((id) => ids.add(id));
    if (!stamp.more) break;
  }
  return { ids, changed, stamps, keys };
}
async function syncRepos(db: Workspace, force: boolean) {
  const { ids, changed, stamps, keys } = await pages<Repo>(
    db,
    (page) => ({ op: "repos", page }),
    force,
  );
  if (!changed.length && !stamps.length) return db.repos.toArray();
  const expired = (
    await db.stamps.where("key").startsWith("/user/repos?").primaryKeys()
  ).filter((key) => !keys.includes(key));
  const previous = await db.repos.toArray();
  const removed = previous.filter((r) => !ids.has(r.id));
  const previousById = new Map(previous.map((r) => [r.id, r]));
  const updates = changed
    .map(
      ({
        id,
        full_name,
        description,
        homepage,
        language,
        private: isPrivate,
        fork,
        archived,
        has_issues,
        topics,
        updated_at,
        pushed_at,
        stargazers_count,
        forks_count,
        default_branch,
        owner,
      }) => ({
        id,
        full_name,
        description,
        homepage,
        language,
        private: isPrivate,
        fork,
        archived,
        has_issues,
        topics,
        updated_at,
        pushed_at,
        stargazers_count,
        forks_count,
        default_branch,
        owner: { login: owner.login, avatar_url: owner.avatar_url },
      }),
    )
    .filter((r) => {
      const prior = previousById.get(r.id);
      return !prior || JSON.stringify(prior) !== JSON.stringify(r);
    });
  await db.transaction(
    "rw",
    db.repos,
    db.stamps,
    db.issues,
    db.documents,
    async () => {
      if (updates.length) await db.repos.bulkPut(updates);
      if (expired.length) await db.stamps.bulkDelete(expired);
      if (stamps.length) await db.stamps.bulkPut(stamps);
      for (const r of removed) {
        await db.repos.delete(r.id);
        await db.issues.where("repo").equals(r.id).delete();
        await db.documents.where("repo").equals(r.id).delete();
        await db.stamps.delete("issues:" + r.id);
        await db.stamps
          .where("key")
          .startsWith("/repos/" + r.full_name + "/")
          .delete();
      }
    },
  );
  return db.repos.toArray();
}
async function syncIssues(db: Workspace, r: Repo, force: boolean) {
  const key = "issues:" + r.id,
    old = await db.stamps.get(key);
  const time = Date.now();
  const full = force || !old?.full || time - old.full > week;
  if (!full && time - (old.time || 0) < 5 * minute) return;
  const since = full ? undefined : old?.since;
  const { ids, changed, stamps } = await pages<RawIssue>(
    db,
    (page) => ({ op: "issues", repo: r.full_name, page, since }),
    full,
  );
  const issues = changed
    .filter((i) => !i.pull_request)
    .map((i) => ticket(i, r.id));
  const latest = changed.reduce(
    (ms, i) => Math.max(ms, Date.parse(i.updated_at)),
    0,
  );
  const cursor = latest ? new Date(latest - 1000).toISOString() : since;
  if (!full && !stamps.length) {
    await db.stamps.update(key, { time });
    return;
  }
  await db.transaction("rw", db.issues, db.stamps, async () => {
    if (full) {
      const prior = await db.issues.where("repo").equals(r.id).primaryKeys();
      await db.issues.bulkDelete(prior.filter((id) => !ids.has(id)));
    }
    const prior = await db.issues.bulkGet(issues.map((i) => i.id));
    const updates = issues.filter(
      (i, index) =>
        !prior[index] || prior[index]!.updated_at < i.updated_at || full,
    );
    if (updates.length) await db.issues.bulkPut(updates);
    // A changed cursor makes the previous page validators obsolete.
    if (cursor !== since)
      await db.stamps
        .where("key")
        .startsWith("/repos/" + r.full_name + "/issues?")
        .delete();
    else if (stamps.length) await db.stamps.bulkPut(stamps);
    await db.stamps.put({
      key,
      time,
      since: cursor,
      full: full ? time : old.full,
    });
  });
}
export async function sync(
  db: Workspace,
  force: boolean,
  progress: (s: string) => void,
) {
  if (db.account !== "demo") {
    progress("Syncing repositories");
    const repos = (await syncRepos(db, force))
      .filter((r) => r.has_issues)
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    let index = 0,
      done = 0,
      fatal = false;
    const errors: string[] = [];
    await Promise.all(
      Array.from({ length: 3 }, async () => {
        while (index < repos.length && !fatal) {
          const r = repos[index++];
          try {
            await serialize(db, r.id, () => syncIssues(db, r, force));
          } catch (e) {
            const message = (e as Error).message;
            errors.push(r.full_name + " · " + message);
            fatal ||= /rate limit|session|reconnect|unreachable/i.test(message);
          }
          progress("Syncing issues " + ++done + "/" + repos.length);
        }
      }),
    );
    if (errors.length)
      throw Error(
        errors[0] +
          (errors.length > 1 ? " (+" + (errors.length - 1) + " more)" : ""),
      );
  }
  await db.stamps.put({ key: "synced", time: Date.now() });
}
// Serialize writes and sync per repo. A slow response must not roll back a newer edit.
const queues = new Map<string, Promise<unknown>>();
export function serialize<T>(
  db: Workspace,
  id: number,
  fn: () => Promise<T>,
): Promise<T> {
  const key = db.name + ":" + id;
  const next = (queues.get(key) || Promise.resolve()).then(fn, fn);
  queues.set(key, next);
  function clear() {
    if (queues.get(key) === next) queues.delete(key);
  }
  next.then(clear, clear);
  return next;
}
export async function readme(db: Workspace, r: Repo, force = false) {
  const query = { op: "readme" as const, repo: r.full_name },
    key = endpoint(query);
  const [old, doc] = await Promise.all([
    db.stamps.get(key),
    db.documents.get(key),
  ]);
  if (db.account === "demo") {
    if (!doc)
      await db.documents.put({
        key,
        repo: r.id,
        text:
          "# " +
          r.full_name.split("/")[1] +
          "\n\n" +
          r.description +
          "\n\n## Getting started\n\nSee the [project website](" +
          r.homepage +
          ") for installation instructions, examples and API documentation.\n\n## Contributing\n\nBrowse open issues or create a new one to propose a change.\n\n> Demo preview · Connect GitHub for the actual README.",
      });
    return;
  }
  if (
    !force &&
    doc &&
    old?.since === r.pushed_at &&
    Date.now() - (old?.time || 0) < 60 * minute
  )
    return;
  const result = await call<string | null>(
    db,
    query,
    doc ? old?.etag : undefined,
  );
  await db.transaction("rw", db.documents, db.stamps, async () => {
    if (result) await db.documents.put({ key, repo: r.id, text: result.data });
    await db.stamps.put({
      key,
      time: Date.now(),
      etag: result ? result.etag : old?.etag,
      since: r.pushed_at || undefined,
    });
  });
}
export const commentsKey = (i: Ticket) => "comments:" + i.id;
export async function comments(db: Workspace, r: Repo, i: Ticket) {
  if (db.account === "demo") return;
  const key = commentsKey(i),
    doc = await db.documents.get(key),
    cached = doc?.comments || [];
  const old = await db.stamps.get(key);
  if (
    old?.since === i.updated_at &&
    cached.length === i.comments &&
    Date.now() - (old.time || 0) < minute
  )
    return;
  const all: Reply[] = [];
  const stamps: Stamp[] = [];
  for (let page = 1; ; page++) {
    const query = {
      op: "comments" as const,
      repo: r.full_name,
      number: i.number,
      page,
    };
    const pageKey = endpoint(query),
      prior = await db.stamps.get(pageKey);
    const result = await call<Reply[]>(
      db,
      query,
      doc ? prior?.etag : undefined,
    );
    const more = result ? result.more : prior?.more;
    all.push(
      ...(result ? result.data : cached.slice((page - 1) * 100, page * 100)),
    );
    if (result) stamps.push({ key: pageKey, etag: result.etag, more });
    if (!more) break;
  }
  await db.transaction("rw", db.documents, db.stamps, async () => {
    await db.documents.put({ key, repo: r.id, comments: all });
    await db.stamps.bulkPut([
      ...stamps,
      { key, since: i.updated_at, time: Date.now() },
    ]);
  });
}
export function change(db: Workspace, r: Repo, id: number, data: Changes) {
  return serialize(db, r.id, async () => {
    const prior = await db.issues.get(id);
    if (!prior) throw Error("Issue no longer available");
    await db.issues.put({
      ...prior,
      ...data,
      updated_at: new Date().toISOString(),
    });
    if (db.account === "demo") return;
    let saved: Ticket;
    try {
      const result = await call<RawIssue>(db, {
        op: "update",
        repo: r.full_name,
        number: prior.number,
        data,
      });
      saved = ticket(result!.data, r.id);
      await db.issues.put(saved);
    } catch (e) {
      await db.issues.put(prior);
      throw e;
    }
    if (
      data.labels &&
      data.labels.some((label) => !saved.labels.includes(label))
    )
      throw new Error(
        "GitHub did not save all labels. Check your repository permissions.",
      );
  });
}
export function create(
  db: Workspace,
  r: Repo,
  data: { title: string; body: string; labels: string[] },
) {
  return serialize(db, r.id, async () => {
    const saved: Ticket =
      db.account === "demo"
        ? {
            ...data,
            id: Date.now(),
            repo: r.id,
            number:
              (await db.issues.where("repo").equals(r.id).toArray()).reduce(
                (m, i) => Math.max(m, i.number),
                0,
              ) + 1,
            state: "open",
            updated_at: new Date().toISOString(),
            author: "alex",
            comments: 0,
          }
        : ticket(
            (await call<RawIssue>(db, {
              op: "create",
              repo: r.full_name,
              data,
            }))!.data,
            r.id,
          );
    await db.issues.put(saved);
    return saved;
  });
}
export function reply(db: Workspace, r: Repo, i: Ticket, body: string) {
  return serialize(db, r.id, async () => {
    const saved: Reply =
      db.account === "demo"
        ? {
            id: Date.now(),
            user: { login: "alex" },
            created_at: new Date().toISOString(),
            body,
          }
        : (await call<Reply>(db, {
            op: "comment",
            repo: r.full_name,
            number: i.number,
            data: { body },
          }))!.data;
    const key = commentsKey(i);
    await db.transaction("rw", db.documents, db.issues, async () => {
      const old = await db.documents.get(key);
      await db.documents.put({
        key,
        repo: r.id,
        comments: [...(old?.comments || []), saved],
      });
      await db.issues.update(i.id, {
        comments: i.comments + 1,
        updated_at: saved.created_at,
      });
    });
  });
}
