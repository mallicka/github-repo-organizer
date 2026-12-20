import "fake-indexeddb/auto";
import Dexie from "dexie";
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Workspace } from "../lib/db";
import { initial, type Repo } from "../lib/model";
import { shareRows, shareDraft, slugPattern } from "../lib/shares";
import {
  createShare,
  ownerShares,
  readShare,
  revokeShare,
} from "../lib/share-store";

const sample: Repo = {
  id: 17,
  owner: { login: "demo", avatar_url: "sensitive" },
  full_name: "demo/public",
  description: "A project",
  private: false,
  visibility: "public",
  homepage: null,
  language: "Go",
  topics: [],
  stargazers_count: 5,
  forks_count: 1,
  fork: false,
  archived: false,
  has_issues: true,
  updated_at: "2026-01-01T00:00:00Z",
  pushed_at: null,
  default_branch: "main",
};
const draft = {
  title: "Frontend / picks",
  repos: shareRows([sample], initial),
  list: false,
};

test("views preserve relative paths and order, omit unrelated folders and private, internal or unknown repositories", () => {
  const layout = {
    ...initial,
    folders: [
      { id: "a", parent: null, name: "Sensitive parent", color: "#000000" },
      { id: "b", parent: "a", name: "Shared", color: "#000000" },
      { id: "c", parent: "b", name: "Child", color: "#000000" },
    ],
    places: { 17: "c", 18: "b", 19: "a" },
  };
  const repos = [
    { ...sample, id: 18, full_name: "demo/first" },
    sample,
    { ...sample, id: 19 },
    { ...sample, id: 20, private: true },
    { ...sample, id: 21, visibility: "internal" as const },
    { ...sample, id: 22, visibility: undefined },
  ];
  const rows = shareRows(repos, layout, "b");
  assert.deepEqual(
    rows.map((r) => [r.id, r.path]),
    [
      [18, []],
      [17, ["Child"]],
    ],
  );
  assert.doesNotMatch(JSON.stringify(rows), /sensitive|avatar|owner/i);
  assert.deepEqual(
    shareRows(repos, layout).map((r) => [r.id, r.path]),
    [
      [18, []],
      [17, []],
      [19, []],
    ],
  );
  assert.deepEqual(shareRows([sample], layout, null)[0].path, [
    "Sensitive parent",
    "Shared",
    "Child",
  ]);
});

test("only bounded, public snapshot fields pass validation", () => {
  assert.ok(shareDraft.safeParse(draft).success);
  for (const changes of [
    { private: true },
    { visibility: "internal" },
    { visibility: undefined },
    { token: "secret" },
    { full_name: "a/.." },
    { full_name: "a/b?test" },
    { issues: [] },
  ])
    assert.equal(
      shareDraft.safeParse({
        ...draft,
        repos: [{ ...draft.repos[0], ...changes }],
      }).success,
      false,
    );
  assert.equal(shareDraft.safeParse({ ...draft, title: "   " }).success, false);
  assert.equal(
    shareDraft.safeParse({ ...draft, repos: [...draft.repos, ...draft.repos] })
      .success,
    false,
  );
});

test("compressed snapshots have independent URLs and can only be revoked by the owner", async (t) => {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "repokit-links-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  // Tests never touch a linked store, even when run inside a Vercel build.
  delete process.env.VERCEL;
  delete process.env.BLOB_READ_WRITE_TOKEN;
  delete process.env.BLOB_STORE_ID;
  const one = await createShare("owner", draft);
  const two = await createShare("owner", draft);
  assert.notEqual(one.slug, two.slug);
  assert.match(one.slug, slugPattern);
  assert.equal((await ownerShares("owner")).length, 2);
  assert.deepEqual(await ownerShares("other"), []);
  assert.equal(await revokeShare("other", one.slug), false);
  assert.deepEqual(await readShare(one.slug), {
    ...draft,
    createdAt: one.createdAt,
  });
  assert.equal(await readShare("../unsafe"), null);
  assert.equal(await revokeShare("owner", one.slug), true);
  assert.equal(await readShare(one.slug), null);
  assert.equal((await ownerShares("owner"))[0].slug, two.slug);
  assert.ok(await readShare(two.slug));
});

test("older workspaces revalidate visibility without dropping issue validators or settings", async (t) => {
  const account = crypto.randomUUID();
  const old = new Dexie("repokit-" + account);
  old.version(4).stores({
    repos: "id",
    issues: "id,repo,state,[repo+state]",
    stamps: "key",
    prefs: "",
    documents: "key,repo",
    publicPages: "[profile+page],profile",
  });
  await old.table("repos").put({ ...sample, visibility: undefined });
  await old.table("prefs").put(initial, "settings");
  await old.table("stamps").bulkPut([
    { key: "synced", time: 1 },
    { key: "/user/repos?a", etag: "old", ids: [17] },
    { key: "/user/installations/45/repositories?a", etag: "old" },
    { key: "/repos/demo/public/issues", etag: "keep" },
  ]);
  old.close();
  const db = new Workspace(account);
  t.after(() => db.delete());
  assert.deepEqual(await db.stamps.get("/user/repos?a"), {
    key: "/user/repos?a",
    ids: [17],
  });
  assert.equal(
    (await db.stamps.get("/user/installations/45/repositories?a"))?.etag,
    undefined,
  );
  assert.equal(await db.stamps.get("synced"), undefined);
  assert.equal(
    (await db.stamps.get("/repos/demo/public/issues"))?.etag,
    "keep",
  );
  assert.deepEqual(await db.prefs.get("settings"), initial);
});
