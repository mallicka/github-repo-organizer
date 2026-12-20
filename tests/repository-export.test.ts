import test from "node:test";
import assert from "node:assert/strict";
import {
  isRestricted,
  repositoryExport,
  resolveReadmes,
} from "../lib/repository-export";
import type { Repo } from "../lib/model";

const sample: Repo = {
  id: 581,
  full_name: "octo/my_repo",
  owner: { login: "octo" },
  homepage: "https://example.org/docs",
  description: '  =1+1, "ok"\n[link](evil) <img src="x">',
  language: "C++",
  topics: ["file-export", "sample"],
  private: false,
  archived: false,
  fork: true,
  has_issues: true,
  default_branch: "feature/branch",
  updated_at: "2026-10-20T01:02:03Z",
  pushed_at: null,
  stargazers_count: 4,
  forks_count: 2,
};

test("JSON exports the supplied results in order and only shareable fields", () => {
  const many = Array.from({ length: 1600 }, (_, i) => ({
    ...sample,
    full_name: "octo/r" + (1600 - i),
    id: i,
    token: "hidden",
  }));
  const file = repositoryExport(many, "Profile / C++", "json");
  assert.match(file.filename, /^repokit-profile-c-\d{4}-\d\d-\d\d\.json$/);
  const list = JSON.parse(file.text);
  assert.deepEqual(
    list.map((r: Repo) => r.full_name),
    many.map((r) => r.full_name),
  );
  assert.equal(list[0].name, "r1600");
  assert.equal(list[0].owner, "octo");
  assert.equal(list[0].repo_url, "https://github.com/octo/r1600");
  assert.equal(
    list[0].raw_readme_url,
    "https://api.github.com/repos/octo/r1600/readme",
  );
  assert.equal(list[0].raw_readme_accept, "application/vnd.github.raw+json");
  assert.ok(!file.text.includes("hidden"));
  assert.throws(() => repositoryExport([], "Test", "json"));
});

test("CSV protects spreadsheet cells and preserves embedded quotes, newlines and topics", () => {
  const file = repositoryExport([sample], "All", "csv");
  assert.ok(file.text.startsWith("name,owner,full_name,repo_url,"));
  assert.ok(
    file.text.includes('"\'  =1+1, ""ok""\n[link](evil) <img src=""x"">"'),
  );
  assert.ok(file.text.includes('"file-export, sample"'));
  assert.ok(file.text.endsWith("\r\n"));
});

test("Markdown escapes repository content, omits invalid websites and missing READMEs", () => {
  const file = repositoryExport(
    [{ ...sample, homepage: "javascript:alert(1)" }],
    "# Demo",
    "md",
    new Map([[sample.id, null]]),
  );
  assert.ok(file.text.includes("https://github.com/octo/my_repo"));
  assert.ok(file.text.includes("&lt;img"));
  assert.doesNotMatch(file.text, /javascript:|<img|\[link\]\(evil\)|README/);
  assert.ok(isRestricted({ ...sample, visibility: "internal" }));
  assert.ok(isRestricted({ ...sample, private: true }));
  assert.ok(!isRestricted(sample));
});

test("verified README links follow GitHub casing and paths, with no download tokens or redundant calls", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    calls++;
    assert.equal(opts.credentials, "omit");
    assert.equal(new Headers(opts.headers).has("Authorization"), false);
    if (url.endsWith("/empty/readme"))
      return new Response(null, { status: 404 });
    return Response.json({
      path: "docs/Read Me #1.rst",
      download_url: "https://example.com/?token=secret",
    });
  });
  const rows = [sample, { ...sample, id: 999, full_name: "octo/empty" }];
  const ctrl = new AbortController();
  const paths = await resolveReadmes(rows, null, ctrl.signal, () => {});
  const file = repositoryExport(rows, "All", "json", paths);
  const [one, two] = JSON.parse(file.text);
  assert.equal(
    one.raw_readme_url,
    "https://raw.githubusercontent.com/octo/my_repo/HEAD/docs/Read%20Me%20%231.rst",
  );
  assert.equal(two.raw_readme_url, null);
  assert.ok(!file.text.includes("secret"));
  assert.ok(
    repositoryExport(rows, "All", "md", paths).text.includes(
      one.raw_readme_url,
    ),
  );
  await resolveReadmes(rows, null, ctrl.signal, () => {});
  assert.equal(calls, 2);
  ctrl.abort();
  await assert.rejects(
    resolveReadmes(rows, null, ctrl.signal, () => {}),
    { name: "AbortError" },
  );
});

test("private README lookup stays on the account gateway and does not reuse public data", async (t) => {
  let calls = 0;
  t.mock.method(globalThis, "fetch", async (url: string, opts: RequestInit) => {
    calls++;
    assert.equal(url, "/api/github");
    assert.deepEqual(JSON.parse(String(opts.body)), {
      user: "test-account",
      query: { op: "readmePath", repo: sample.full_name },
    });
    return Response.json({ data: "README" });
  });
  const ctrl = new AbortController();
  const rows = [{ ...sample, private: true }];
  const paths = await resolveReadmes(
    rows,
    "test-account",
    ctrl.signal,
    () => {},
  );
  assert.equal(paths.get(sample.id), "README");
  assert.equal(calls, 1);
});
