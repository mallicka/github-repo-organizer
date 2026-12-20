import type { Repo } from "./model";
import { endpoint } from "./github";

export type ExportFormat = "json" | "csv" | "md";
const mime = { json: "application/json", csv: "text/csv", md: "text/markdown" };
const acceptRaw = "application/vnd.github.raw+json";

export function isRestricted(r: Repo) {
  return r.private || r.visibility === "internal" || r.visibility === "private";
}

function homepage(value: string | null) {
  if (!value?.trim()) return null;
  try {
    const u = new URL(value.includes(":") ? value : "https://" + value);
    if (["https:", "http:"].includes(u.protocol) && !u.username && !u.password)
      return u.href;
  } catch {}
  return null;
}

// GitHub's download_url can contain a short-lived private access token.
// Build links from trusted hosts and paths only. HEAD follows branch renames.
function entry(r: Repo, path: string | null | undefined) {
  const repo = r.full_name;
  const url = "https://github.com/" + repo;
  const api = "https://api.github.com/repos/" + repo + "/readme";
  return {
    name: repo.split("/")[1],
    owner: r.owner.login,
    full_name: repo,
    repo_url: url,
    description: r.description,
    homepage: homepage(r.homepage),
    visibility: r.visibility ?? (r.private ? "private" : "public"),
    language: r.language,
    topics: r.topics,
    stars: r.stargazers_count,
    forks: r.forks_count,
    is_fork: r.fork,
    archived: r.archived,
    default_branch: r.default_branch,
    updated_at: r.updated_at,
    pushed_at: r.pushed_at,
    issues_url: r.has_issues ? url + "/issues" : null,
    readme_api_url: api,
    raw_readme_url:
      path === undefined
        ? api
        : path === null
          ? null
          : "https://raw.githubusercontent.com/" +
            repo +
            "/HEAD/" +
            path.split("/").map(encodeURIComponent).join("/"),
    raw_readme_accept: path === undefined ? acceptRaw : null,
  };
}
type Entry = ReturnType<typeof entry>;

function csvCell(input: Entry[keyof Entry]) {
  let value = Array.isArray(input) ? input.join(", ") : String(input ?? "");
  // Repository names and descriptions are user-controlled spreadsheet cells.
  if (/^\s*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(value)) value = "'" + value;
  return '"' + value.replaceAll('"', '""') + '"';
}
function markdownText(value: string) {
  return value
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replace(/([\\`*_{}[\]()#!|~])/g, "\\$1");
}
function markdown(title: string, rows: Entry[]) {
  const lines = [
    "# " + markdownText(title),
    "",
    rows.length + (rows.length === 1 ? " repository" : " repositories"),
    "",
  ];
  if (rows.some((r) => r.raw_readme_accept))
    lines.push(
      "For raw text from the GitHub README API, send `Accept: " +
        acceptRaw +
        "`.",
      "",
    );
  for (const r of rows) {
    const links = [
      r.homepage && "[Website](<" + r.homepage + ">)",
      r.issues_url && "[Issues](" + r.issues_url + ")",
      r.raw_readme_url &&
        (r.raw_readme_accept
          ? "[README API](" + r.readme_api_url + ")"
          : "[Raw README](<" + r.raw_readme_url + ">)"),
      r.raw_readme_url && "[README](" + r.repo_url + "#readme)",
    ].filter(Boolean);
    lines.push(
      "## [" + markdownText(r.full_name) + "](" + r.repo_url + ")",
      "",
      [
        r.visibility,
        r.language && markdownText(r.language),
        r.stars + " stars",
        r.forks + " forks",
        r.is_fork && "fork",
        r.archived && "archived",
      ]
        .filter(Boolean)
        .join(" · "),
      "",
    );
    if (r.description) lines.push(markdownText(r.description), "");
    if (r.topics.length)
      lines.push("Topics · " + r.topics.map(markdownText).join(", "), "");
    lines.push(
      [
        "Branch " + markdownText(r.default_branch),
        "Updated " + r.updated_at.slice(0, 10),
        r.pushed_at && "Pushed " + r.pushed_at.slice(0, 10),
      ]
        .filter(Boolean)
        .join(" · "),
      "",
    );
    if (links.length) lines.push(links.join(" · "), "");
  }
  return lines.join("\n");
}

export function repositoryExport(
  repos: Repo[],
  title: string,
  format: ExportFormat,
  paths: ReadonlyMap<number, string | null> = new Map(),
) {
  if (!repos.length) throw Error("No repositories to export.");
  const rows = repos.map((r) => entry(r, paths.get(r.id)));
  const name =
    title
      .normalize("NFKC")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]+/gu, "-")
      .slice(0, 70)
      .replace(/^-|-$/g, "") || "repositories";
  let text: string;
  if (format === "csv") {
    const columns = Object.keys(rows[0]) as (keyof Entry)[];
    text =
      [
        columns.join(","),
        ...rows.map((row) => columns.map((key) => csvCell(row[key])).join(",")),
      ].join("\r\n") + "\r\n";
  } else if (format === "md") text = markdown(title, rows);
  else text = JSON.stringify(rows, null, 2) + "\n";
  return {
    text,
    type: mime[format] + ";charset=utf-8",
    filename:
      "repokit-" +
      name +
      "-" +
      new Date().toISOString().slice(0, 10) +
      "." +
      format,
  };
}

// Keep successful lookups for repeated downloads in the same dashboard session.
const cache = new Map<string, { path: string | null; time: number }>();
export async function resolveReadmes(
  repos: Repo[],
  account: string | null,
  signal: AbortSignal,
  progress: (n: number) => void,
) {
  const paths = new Map<number, string | null>();
  for (const repo of repos) {
    signal.throwIfAborted();
    if (!account && isRestricted(repo))
      throw Error("Sign in to check private repositories.");
    const key = JSON.stringify([
      account,
      repo.id,
      repo.full_name,
      repo.default_branch,
      repo.pushed_at,
    ]);
    const cached = cache.get(key);
    if (cached && Date.now() - cached.time < 3600000) {
      paths.set(repo.id, cached.path);
      continue;
    }
    const query = { op: "readmePath" as const, repo: repo.full_name };
    const timeout = AbortSignal.any([signal, AbortSignal.timeout(20000)]);
    let path: unknown;
    if (account) {
      const res = await fetch("/api/github", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ user: account, query }),
        signal: timeout,
      });
      if (!res.ok) throw Error("GitHub could not verify README paths.");
      path = (await res.json()).data;
    } else {
      const res = await fetch("https://api.github.com" + endpoint(query), {
        headers: { Accept: "application/vnd.github+json" },
        credentials: "omit",
        referrerPolicy: "no-referrer",
        redirect: "error",
        signal: timeout,
      });
      if (res.status === 404) path = null;
      else if (res.ok) path = (await res.json()).path;
      else
        throw Error(
          res.status === 403 || res.status === 429
            ? "GitHub’s public request limit was reached."
            : "GitHub could not verify README paths.",
        );
    }
    if (
      path !== null &&
      (typeof path !== "string" ||
        path.split("/").some((part) => !part || part === "." || part === ".."))
    )
      throw Error("Invalid README path.");
    cache.set(key, { path, time: Date.now() });
    paths.set(repo.id, path);
    progress(paths.size);
  }
  return paths;
}
