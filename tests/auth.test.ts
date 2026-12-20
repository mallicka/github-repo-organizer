import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { getAuth, workspaceId, stateless } from "../lib/auth";
import {
  GET as shares,
  POST as publish,
  DELETE as revoke,
} from "../app/api/shares/route";
import { readShare } from "../lib/share-store";
import { POST as gateway } from "../app/api/github/route";
import { POST as login, GET as callback } from "../app/api/auth/[...all]/route";

// This file runs in its own node:test process with a temporary SQLite store.
// Every request to the OAuth provider or GitHub API is intercepted in memory.
test("Better Auth callback, session boundaries and token forwarding", async (t) => {
  const original = process.cwd();
  const dir = mkdtempSync(join(tmpdir(), "repokit-auth-"));
  process.chdir(dir);
  t.after(() => {
    process.chdir(original);
    rmSync(dir, { recursive: true, force: true });
  });
  const origin = "http://localhost:3000";
  Object.assign(process.env, {
    GITHUB_CLIENT_ID: "Iv-test",
    GITHUB_CLIENT_SECRET: crypto.randomUUID(),
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: crypto.randomUUID(),
  });
  const token = crypto.randomUUID();
  const profile = {
    id: 25,
    login: "demo-user",
    name: "Demo User",
    email: "demo@example.org",
    avatar_url: "https://example.org/avatar",
  };
  const calls: Request[] = [];
  t.mock.method(
    globalThis,
    "fetch",
    async (input: RequestInfo, init?: RequestInit) => {
      const req = new Request(input, init);
      const path = new URL(req.url).pathname;
      if (path === "/login/oauth/access_token")
        return Response.json({
          token_type: "bearer",
          access_token: token,
          expires_in: 28800,
          refresh_token: crypto.randomUUID(),
          scope: "",
        });
      if (path === "/user") return Response.json(profile);
      if (path === "/user/emails")
        return Response.json([
          { email: profile.email, primary: true, verified: true },
        ]);
      calls.push(req);
      if (path === "/repos/demo/project/readme")
        return Response.json({
          path: "docs/README.md",
          download_url: "https://example.org/?token=private",
          content: "private",
        });
      if (path === "/user/installations")
        return Response.json(
          {
            total_count: 1,
            installations: [
              {
                id: 31,
                account: { type: "Organization", login: "alpha" },
                app_slug: "repokit",
                suspended_at: null,
                permissions: { contents: "read" },
              },
            ],
          },
          {
            headers: {
              link: '<https://api.github.com/user/installations?page=2>; rel="next"',
            },
          },
        );
      if (path === "/user/installations/31/repositories")
        return Response.json({ total_count: 1, repositories: [{ id: 345 }] });
      return Response.json([], { headers: { etag: "page-2" } });
    },
  );
  const headers = { origin, "content-type": "application/json" };
  function cookies(response: Response) {
    return response.headers
      .getSetCookie()
      .map((v) => v.split(";")[0])
      .join("; ");
  }
  const start = await login(
    new Request(origin + "/api/auth/sign-in/social", {
      method: "POST",
      headers,
      body: JSON.stringify({
        provider: "github",
        callbackURL: "/",
        disableRedirect: true,
      }),
    }),
  );
  assert.equal(start.status, 200);
  const url = new URL((await start.json()).url);
  assert.equal(url.searchParams.get("scope"), "offline_access");
  assert.ok(url.searchParams.has("code_challenge"));
  const cb = new URL(url.searchParams.get("redirect_uri")!);
  cb.searchParams.set("code", "mock-code");
  cb.searchParams.set("state", url.searchParams.get("state")!);
  const finish = await callback(
    new Request(cb, { headers: { cookie: cookies(start) } }),
  );
  const cookie = cookies(finish);
  const session = await (
    await getAuth()
  ).api.getSession({ headers: new Headers({ cookie }) });
  assert.ok(session);
  assert.equal(session.user.login, profile.login);
  const request = (user: string, query: object, from = origin) =>
    gateway(
      new Request(origin + "/api/github", {
        method: "POST",
        headers: { ...headers, origin: from, cookie },
        body: JSON.stringify({ query, user, etag: "page-1" }),
      }),
    );
  const user = workspaceId(session.user)!;
  assert.equal(user, stateless ? "github-25" : session.user.id);
  if (stateless) {
    assert.equal(
      (await import("node:fs")).existsSync(join(dir, "auth.sqlite")),
      false,
    );
    assert.ok(!cookie.includes(token));
    assert.ok(
      finish.headers
        .getSetCookie()
        .some((c) => c.includes("account_data") && /httponly/i.test(c)),
    );
  }
  assert.equal((await request("other", { op: "repos" })).status, 401);
  assert.equal(
    (await request(user, { op: "repos" }, "http://other.test")).status,
    403,
  );
  assert.equal(
    (
      await login(
        new Request(origin + "/api/auth/get-access-token", { method: "POST" }),
      )
    ).status,
    404,
  );
  const shareRequest = (
    method: string,
    body?: object,
    overrides: Record<string, string> = {},
  ) =>
    new Request(origin + "/api/shares", {
      method,
      headers: {
        ...headers,
        cookie,
        "x-repokit-workspace": user,
        ...overrides,
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  assert.equal(
    (await shares(shareRequest("GET", undefined, { cookie: "" }))).status,
    401,
  );
  assert.equal(
    (await publish(shareRequest("POST", {}, { origin: "https://other.test" })))
      .status,
    403,
  );
  assert.equal(
    (
      await revoke(
        shareRequest(
          "DELETE",
          { slug: "test" },
          { "x-repokit-workspace": "other" },
        ),
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await publish(
        shareRequest("POST", { title: "test", repos: [], list: false }),
      )
    ).status,
    400,
  );
  assert.equal(
    (await publish(shareRequest("POST", {}, { "content-length": "2500000" })))
      .status,
    413,
  );
  if (
    !stateless &&
    !process.env.BLOB_READ_WRITE_TOKEN &&
    !process.env.BLOB_STORE_ID
  ) {
    const draft = {
      title: "Sample",
      list: true,
      repos: [
        {
          id: 1,
          full_name: "demo/project",
          path: [],
          visibility: "public",
          private: false,
          description: "Summary",
          language: "Rust",
          topics: [],
          stargazers_count: 2,
          forks_count: 0,
          pushed_at: null,
          default_branch: "main",
          updated_at: new Date().toISOString(),
          archived: false,
          fork: false,
          has_issues: true,
          homepage: null,
        },
      ],
    };
    const created = await publish(shareRequest("POST", draft));
    assert.equal(created.status, 201);
    const { link } = await created.json();
    assert.deepEqual((await readShare(link.slug))?.repos, draft.repos);
    const directory = await (await shares(shareRequest("GET"))).json();
    assert.equal(directory.links[0].slug, link.slug);
    assert.equal(
      (await revoke(shareRequest("DELETE", { slug: link.slug }))).status,
      200,
    );
    assert.equal(await readShare(link.slug), null);
  }
  const list = await request(user, { op: "repos" });
  assert.equal(list.status, 200);
  assert.equal((await list.json()).etag, "page-2");
  assert.equal(calls[0].headers.get("if-none-match"), "page-1");
  assert.ok(calls[0].headers.get("authorization") === "Bearer " + token);
  const patch = await request(user, {
    op: "update",
    repo: "demo/project",
    number: 3,
    data: { state: "closed" },
  });
  assert.equal(patch.status, 200);
  assert.equal(calls[1].method, "PATCH");
  assert.equal(
    calls[1].url,
    "https://api.github.com/repos/demo/project/issues/3",
  );
  assert.equal(calls[1].headers.has("if-none-match"), false);
  const directory = await request(user, { op: "installations" });
  assert.deepEqual(await directory.json(), {
    data: [
      {
        id: 31,
        login: "alpha",
        organization: true,
        slug: "repokit",
        suspended: false,
      },
    ],
    more: true,
  });
  const repos = await request(user, {
    op: "installationRepos",
    installation: 31,
    page: 2,
  });
  assert.deepEqual((await repos.json()).data, [{ id: 345 }]);
  assert.equal(
    calls[3].url,
    "https://api.github.com/user/installations/31/repositories?per_page=100&page=2",
  );
  assert.equal(calls[3].method, "GET");
  const metadata = await request(user, {
    op: "readmePath",
    repo: "demo/project",
  });
  assert.deepEqual(await metadata.json(), { data: "docs/README.md" });
  assert.equal(calls[4].headers.get("accept"), "application/vnd.github+json");
  assert.equal(
    (await request(user, { op: "installationRepos", installation: "../other" }))
      .status,
    400,
  );
});
