import "fake-indexeddb/auto";
import Dexie from "dexie";
import test from "node:test";
import assert from "node:assert/strict";
import { Workspace } from "../lib/db";
import { seed } from "../lib/demo";
import { parseSettings, initial } from "../lib/model";
import {
  findPeople,
  profileKey,
  publicReadme,
  publicRepos,
  replaceSettings,
  syncProfile,
} from "../lib/profiles";

const who = { login: "alice", id: 42, type: "User" };
test("public search prefers the exact user, excludes organizations, and sends no credentials", async (t) => {
  const calls: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(options.credentials, "omit");
      assert.equal(new Headers(options.headers).has("authorization"), false);
      calls.push(url);
      return Response.json({
        items: [
          { ...who, login: "alice2", id: 43 },
          { ...who, type: "Organization" },
          who,
        ],
      });
    },
  );
  const users = await findPeople("@Alice");
  assert.deepEqual(
    users.map((u) => u.login),
    ["alice", "alice2"],
  );
  await assert.rejects(findPeople("alice/../repos"));
  assert.equal(calls.length, 1);
  assert.equal(
    new URL(calls[0]).searchParams.get("q"),
    "Alice in:login type:user",
  );
});

test("public profile snapshots are isolated, resumable after errors, grouped, and removable", async (t) => {
  const db = new Workspace(crypto.randomUUID());
  await seed(db);
  t.after(() => db.delete());
  const own = (await db.repos.get(1))!;
  const original = (await db.prefs.get("settings"))!;
  const publicItem = {
    ...own,
    owner: who,
    full_name: "alice/api",
    visibility: "public",
    private: false,
    language: "TypeScript",
  };
  const second = {
    ...publicItem,
    id: 2,
    full_name: "alice/tools",
    language: "Python",
  };
  const firstPage = [
    publicItem,
    { ...publicItem, id: 3, private: true },
    { ...publicItem, id: 4, visibility: "internal" },
    { ...publicItem, id: 5, owner: { ...who, id: 99 } },
    { ...publicItem, id: 6, owner: { ...who, type: "Organization" } },
    { ...publicItem, id: 7, full_name: "other/foreign" },
  ];
  let mode = "initial";
  const conditional: string[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(options.credentials, "omit");
      const headers = new Headers(options.headers);
      assert.ok(!headers.has("authorization"));
      const u = new URL(url);
      assert.equal(u.origin, "https://api.github.com");
      if (u.pathname.endsWith("/readme")) return new Response("# Public");
      assert.equal(u.pathname, "/users/alice/repos");
      assert.equal(u.searchParams.get("type"), "owner");
      const page = u.searchParams.get("page")!;
      if (headers.has("If-None-Match"))
        conditional.push(headers.get("If-None-Match")!);
      const pageHeaders = {
        etag: "p" + page,
        ...(page === "1"
          ? {
              link: '<https://api.github.com/users/alice/repos?page=2>; rel="next"',
            }
          : {}),
      };
      if (mode === "fail" && page === "2")
        return new Response(null, { status: 503 });
      if (mode === "cached") return new Response(null, { status: 304 });
      if (mode === "remove")
        return Response.json([second], { headers: { etag: "short" } });
      return Response.json(page === "1" ? firstPage : [second, publicItem], {
        headers: pageHeaders,
      });
    },
  );
  mode = "fail";
  await assert.rejects(
    syncProfile(db, who, { create: true, group: "Language" }),
  );
  assert.equal(await db.publicPages.count(), 0);
  assert.deepEqual((await db.prefs.get("settings"))!.profiles, []);
  mode = "initial";
  assert.equal(
    await syncProfile(db, who, { create: true, group: "Language" }),
    2,
  );
  const saved = (await db.prefs.get("settings"))!;
  assert.deepEqual({ ...saved, profiles: [] }, original);
  assert.equal(saved.profiles.length, 1);
  assert.deepEqual(
    saved.profiles[0].folders.map((f) => f.name),
    ["TypeScript", "Python"],
  );
  assert.notEqual(saved.places[1], saved.profiles[0].places[1]);
  assert.equal(saved.profiles[0].places[1], saved.profiles[0].folders[0].id);
  const repos = await publicRepos(db, who.id);
  assert.deepEqual(
    repos.map((r) => r.full_name),
    ["alice/api", "alice/tools"],
  );
  assert.equal(
    await publicReadme(repos[0], new AbortController().signal),
    "# Public",
  );
  await assert.rejects(
    publicReadme({ ...repos[0], private: true }, new AbortController().signal),
  );
  assert.deepEqual(await db.repos.get(1), own);
  assert.equal(await db.issues.count(), 20);
  assert.deepEqual(parseSettings(JSON.parse(JSON.stringify(saved))), saved);
  assert.throws(() =>
    parseSettings({
      ...saved,
      profiles: [...saved.profiles, ...saved.profiles],
    }),
  );
  mode = "cached";
  await syncProfile(db, who, { create: true });
  assert.deepEqual(conditional, ["p1", "p2"]);
  assert.deepEqual(await db.prefs.get("settings"), saved);
  mode = "fail";
  await assert.rejects(syncProfile(db, who));
  assert.deepEqual(await publicRepos(db, who.id), repos);
  mode = "remove";
  await syncProfile(db, who);
  assert.deepEqual(
    (await publicRepos(db, who.id)).map((r) => r.id),
    [2],
  );
  assert.equal(
    (await db.prefs.get("settings"))!.profiles[0].places[1],
    undefined,
  );
  await replaceSettings(db, original);
  assert.equal(await db.publicPages.count(), 0);
  assert.equal(await db.stamps.get(profileKey(who.id)), undefined);
  assert.deepEqual(await db.prefs.get("settings"), original);
  assert.deepEqual(parseSettings({ ...initial, profiles: undefined }), initial);
});

test("an exact username is still available when GitHub search is rate limited", async (t) => {
  t.mock.method(
    globalThis,
    "fetch",
    async (url: string, options: RequestInit) => {
      assert.equal(options.credentials, "omit");
      if (new URL(url).pathname === "/search/users")
        return new Response(null, { status: 429 });
      if (new URL(url).pathname === "/users/alice") return Response.json(who);
      return new Response(null, { status: 404 });
    },
  );
  assert.deepEqual(await findPeople("alice"), [who]);
  await assert.rejects(findPeople("ali"), /limited public requests/);
});

test("upgrading an existing workspace keeps folders and initializes saved profiles", async (t) => {
  const account = crypto.randomUUID();
  const legacy = new Dexie("repokit-" + account);
  legacy
    .version(3)
    .stores({
      repos: "id",
      issues: "id,repo,state,[repo+state]",
      prefs: "",
      stamps: "key",
      documents: "key,repo",
    });
  const old = {
    ...initial,
    profiles: undefined,
    folders: [
      {
        id: crypto.randomUUID(),
        name: "My folder",
        parent: null,
        color: "#123456",
      },
    ],
  };
  await legacy.table("prefs").put(old, "settings");
  legacy.close();
  const db = new Workspace(account);
  t.after(() => db.delete());
  assert.deepEqual(await db.prefs.get("settings"), { ...old, profiles: [] });
});
