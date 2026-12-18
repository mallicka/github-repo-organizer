import "fake-indexeddb/auto";
import test from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../lib/db";
import { seed } from "../lib/demo";
import { sync, change, readme } from "../lib/sync";
import {
  parseSettings,
  move,
  stage,
  descendants,
  organize,
  inScope,
  organizationCounts,
  type Installation,
} from "../lib/model";
import { endpoint, operations } from "../lib/github";

test("folder backups round-trip and reject broken trees", async () => {
  const db = new Workspace(crypto.randomUUID());
  await seed(db);
  const settings = (await db.prefs.get("settings"))!;
  assert.deepEqual(
    parseSettings(JSON.parse(JSON.stringify(settings))),
    settings,
  );
  const [frontend, frameworks] = settings.folders;
  assert.equal(descendants(settings.folders, frontend.id).size, 3);
  assert.throws(() =>
    parseSettings({ ...settings, folders: settings.folders.slice(1) }),
  );
  assert.throws(() =>
    parseSettings({ ...settings, places: { 1: crypto.randomUUID() } }),
  );
  frontend.parent = frameworks.id;
  assert.throws(() => parseSettings(settings));
  const repos = await db.repos.toArray();
  assert.equal(
    organize(
      repos.filter((r) => !settings.places[r.id]),
      "Language",
    ).length,
    2,
  );
  await db.delete();
});
test("board changes preserve unrelated labels and map closed status", async () => {
  const db = new Workspace(crypto.randomUUID());
  await seed(db);
  const i = (await db.issues.get(1))!;
  const review = { ...i, ...move(i, 2) };
  assert.equal(stage(review), 2);
  const closed = { ...review, ...move(review, 3) };
  assert.equal(stage(closed), 3);
  assert.deepEqual(closed.labels, i.labels);
  assert.equal(stage({ ...closed, ...move(closed, 0) }), 0);
  await db.delete();
});
test("request allowlist only accepts issue and comment writes", () => {
  assert.equal(
    endpoint({
      op: "update",
      repo: "a/b",
      number: 2,
      data: { state: "closed" },
    }),
    "/repos/a/b/issues/2",
  );
  assert.equal(
    endpoint({ op: "comment", repo: "a/b", number: 2, data: { body: "ok" } }),
    "/repos/a/b/issues/2/comments",
  );
  for (const repo of ["a/..", "a/b/c", "a/b?x", "a/%2e%2e"])
    assert.equal(operations.safeParse({ op: "readme", repo }).success, false);
  assert.equal(
    operations.safeParse({
      op: "update",
      repo: "a/b",
      number: 1,
      data: { content: "no" },
    }).success,
    false,
  );
  assert.equal(
    operations.safeParse({ op: "push", repo: "a/b" }).success,
    false,
  );
});
test("paginated validators, incremental issues, README reuse, rollback and access removal", async (t) => {
  const db = new Workspace(crypto.randomUUID());
  await seed(db);
  const [r, other] = await db.repos.limit(2).toArray();
  other.has_issues = false;
  await db.issues.clear();
  await db.repos.clear();
  const raw = {
    id: 55,
    number: 10,
    title: "A",
    user: { login: "dev" },
    body: "text",
    labels: [{ name: "bug" }],
    state: "open",
    comments: 0,
    updated_at: "2026-01-01T00:00:00Z",
  };
  let round = 1,
    readmes = 0,
    updates = 0;
  const calls: {
    query: { op: string; page: number; since?: string };
    etag?: string;
  }[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_url: string, options: RequestInit) => {
      const call = JSON.parse(options.body as string);
      calls.push(call);
      const { query, etag } = call;
      if (query.op === "installations") return Response.json({ data: [] });
      if (query.op === "repos") {
        if (round === 4) return Response.json({ data: [other] });
        if (etag) return new Response(null, { status: 304 });
        return Response.json({
          data: [query.page === 1 ? r : other],
          etag: "p" + query.page,
          more: query.page === 1,
        });
      }
      if (query.op === "issues") {
        if (round === 1)
          return Response.json({
            data: [raw, { ...raw, id: 56, pull_request: {} }],
          });
        if (etag) return new Response(null, { status: 304 });
        return Response.json({ data: [raw], etag: "issue" });
      }
      if (query.op === "readme") {
        readmes++;
        return Response.json({ data: "# Read me", etag: "doc" });
      }
      if (query.op === "update") {
        updates++;
        if (updates === 1)
          return Response.json({ message: "No access" }, { status: 403 });
        return Response.json({ data: { ...raw, state: "closed" } });
      }
      throw Error("Unexpected request");
    },
  );
  await sync(db, false, () => {});
  assert.equal(await db.repos.count(), 2);
  assert.equal(await db.issues.count(), 1);
  await readme(db, r);
  await readme(db, r);
  assert.equal(readmes, 1);
  for (round = 2; round <= 3; round++) {
    await db.stamps.update("issues:" + r.id, { time: 0 });
    await sync(db, false, () => {});
    assert.equal(await db.repos.count(), 2);
    assert.equal(calls.at(-1)?.query.since, "2025-12-31T23:59:59.000Z");
    assert.deepEqual(
      calls.slice(-3, -1).map((c) => c.etag),
      ["p1", "p2"],
    );
  }
  assert.equal(calls.at(-1)?.etag, "issue");
  await assert.rejects(change(db, r, 55, { state: "closed" }), /No access/);
  assert.equal((await db.issues.get(55))?.state, "open");
  await change(db, r, 55, { state: "closed" });
  assert.equal((await db.issues.get(55))?.state, "closed");
  await sync(db, false, () => {});
  assert.equal(await db.repos.count(), 1);
  assert.equal(await db.issues.count(), 0);
  assert.equal(await db.documents.count(), 0);
  await db.delete();
});

test("multiple installations merge by repository ID, cache independently, and prune revoked access", async (t) => {
  const db = new Workspace(crypto.randomUUID());
  await seed(db);
  const base = (await db.repos.get(1))!;
  await db.repos.clear();
  await db.issues.clear();
  const repo = (id: number, login: string, type = "Organization") => ({
    ...base,
    id,
    owner: { login, type },
    full_name: login + "/api",
  });
  const personal = repo(11, "alex", "User"),
    alpha = repo(12, "Alpha"),
    beta = repo(13, "Beta"),
    gamma = repo(14, "Beta");
  gamma.full_name = "Beta/web";
  const installs: Installation[] = ["alex", "Alpha", "Beta", "Paused"].map(
    (login, index) => ({
      id: index + 1,
      login,
      organization: index !== 0,
      suspended: index === 3,
    }),
  );
  let round = 0;
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (_: string, options: RequestInit) => {
      const { query, etag } = JSON.parse(options.body as string);
      const key = endpoint(query);
      calls.push(key);
      const page = (data: unknown[], more = false) =>
        Response.json({ data, etag: key, more });
      if (query.op === "installations" && round === 3)
        return page(installs.slice(0, 2));
      if (
        query.op === "installationRepos" &&
        query.installation === 3 &&
        round === 2
      )
        return Response.json({ message: "temporary failure" }, { status: 503 });
      if (etag) {
        assert.equal(etag, key);
        return new Response(null, { status: 304 });
      }
      switch (query.op) {
        case "installations":
          return query.page === 1
            ? page(installs.slice(0, 2), true)
            : page(installs.slice(2));
        case "repos":
          return page([personal, alpha]);
        case "installationRepos":
          if (query.installation === 2) return page([alpha]);
          assert.equal(query.installation, 3);
          return query.page === 1 ? page([beta], true) : page([gamma]);
        case "issues":
          return page([]);
        default:
          throw Error("Unexpected operation");
      }
    },
  );
  await sync(db, false, () => {});
  const repos = await db.repos.toArray();
  assert.equal(repos.length, 4);
  assert.equal(calls.filter((k) => k.includes("/issues?")).length, 4);
  assert.deepEqual(organizationCounts(repos, installs), [
    { login: "Alpha", count: 1 },
    { login: "Beta", count: 2 },
  ]);
  assert.deepEqual(
    repos.filter((r) => inScope(r, ["beta"])).map((r) => r.id),
    [13, 14],
  );
  assert.equal(repos.filter((r) => inScope(r, ["alpha", "beta"])).length, 3);
  assert.equal(repos.filter((r) => inScope(r, "personal")).length, 1);
  assert.equal(repos.filter((r) => inScope(r, "organizations")).length, 3);
  assert.deepEqual(
    organize(repos, "Organization").map(([name, list]) => [name, list.length]),
    [
      ["Beta", 2],
      ["Personal accounts", 1],
      ["Alpha", 1],
    ],
  );
  const first = calls.splice(0).filter((k) => !k.includes("/issues?"));
  round = 1;
  await sync(db, false, () => {});
  assert.deepEqual(calls.splice(0).sort(), first.sort());
  assert.equal(await db.repos.count(), 4);
  round = 2;
  await assert.rejects(
    sync(db, false, () => {}),
    /temporary failure/,
  );
  assert.equal(await db.repos.count(), 4);
  await db.documents.put({ key: "beta-readme", repo: 13, text: "private" });
  round = 3;
  await sync(db, false, () => {});
  assert.deepEqual(await db.repos.toCollection().primaryKeys(), [11, 12]);
  assert.equal(await db.documents.count(), 0);
  assert.equal(
    await db.stamps.where("key").startsWith("/user/installations/3/").count(),
    0,
  );
  await db.delete();
});
