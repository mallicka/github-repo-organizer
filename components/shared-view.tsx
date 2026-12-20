"use client";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Check, Copy, Eye, LayoutGrid, List, Search, X } from "lucide-react";
import { Repositories } from "./repos";
import { Button, Empty, Icon } from "./ui";
import { RepositoryScroll } from "@/lib/repository-scroll";
import type { Snapshot } from "@/lib/shares";
import type { Repo } from "@/lib/model";
const SharedDetails = dynamic(() =>
  import("./issues").then((m) => m.SharedDetails),
);

export default function SharedView({ data }: { data: Snapshot }) {
  const [query, setQuery] = useState(""),
    [folder, setFolder] = useState("");
  const [list, setList] = useState(data.list);
  const [current, open] = useState<Repo>();
  const [scroll] = useState(() => new RepositoryScroll());
  const [copy, setCopy] = useState<"copied" | "manual">();
  const repos = useMemo(
    () =>
      data.repos.map((r) => ({
        ...r,
        owner: { login: r.full_name.split("/")[0] },
      })),
    [data],
  );
  const folders = useMemo(() => {
    const paths = new Map<string, string[]>();
    for (const r of repos)
      for (let i = 1; i <= r.path.length; i++) {
        const p = r.path.slice(0, i);
        paths.set(JSON.stringify(p), p);
      }
    return [...paths].sort(([a], [b]) => a.localeCompare(b));
  }, [repos]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const path: string[] = folder ? JSON.parse(folder) : [];
    return repos.filter(
      (r) =>
        path.every((part, i) => part === r.path[i]) &&
        (!q ||
          [r.full_name, r.description, r.language, ...r.topics]
            .join(" ")
            .toLowerCase()
            .includes(q)),
    );
  }, [repos, query, folder]);
  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.origin + location.pathname);
      setCopy("copied");
      setTimeout(() => setCopy(undefined), 2200);
    } catch {
      setCopy("manual");
    }
  }
  return (
    <div className="shared-page">
      <header>
        <div className="shared-bar">
          <a href="/" className="brand">
            <img src="/icon.svg" alt="" width={27} height={27} />
            RepoKit
          </a>
          <span className="flex items-center gap-2 muted">
            <Eye />
            Read-only
          </span>
          <Button className="ml-auto" onClick={copyLink}>
            {copy === "copied" ? (
              <>
                <Check />
                Copied
              </>
            ) : (
              <>
                <Copy />
                Copy link
              </>
            )}
          </Button>
        </div>
      </header>
      <main className="workspace">
        {copy === "manual" && (
          <p role="status" className="muted mb-2">
            Copy this page’s address from your browser.
          </p>
        )}
        <div className="section-title">
          Shared snapshot · {data.createdAt.slice(0, 10)}
        </div>
        <div className="heading">
          <h1 title={data.title}>{data.title}</h1>
          <small>{visible.length}</small>
        </div>
        <div className="toolbar">
          <div className="search">
            <Search />
            <input
              type="text"
              aria-label="Search repositories"
              placeholder="Search repositories…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {query && (
              <Icon title="Clear search" size="xs" onClick={() => setQuery("")}>
                <X />
              </Icon>
            )}
          </div>
          {folders.length > 0 && (
            <select
              className="field"
              value={folder}
              aria-label="Subfolder"
              onChange={(e) => setFolder(e.target.value)}
            >
              <option value="">All folders</option>
              {folders.map(([id, path]) => (
                <option value={id} key={id}>
                  {path.join(" / ")}
                </option>
              ))}
            </select>
          )}
          <div className="switch">
            <Icon
              title="Grid view"
              className={!list ? "on" : ""}
              onClick={() => setList(false)}
            >
              <LayoutGrid />
            </Icon>
            <Icon
              title="List view"
              className={list ? "on" : ""}
              onClick={() => setList(true)}
            >
              <List />
            </Icon>
          </div>
        </div>
        {visible.length ? (
          <Repositories
            repos={visible}
            list={list}
            open={open}
            readOnly
            scroll={scroll}
            viewKey={JSON.stringify([folder, query])}
          />
        ) : (
          <Empty>
            No matching repositories
            <Button
              onClick={() => {
                setFolder("");
                setQuery("");
              }}
            >
              Clear filters
            </Button>
          </Empty>
        )}
      </main>
      {current && <SharedDetails r={current} close={() => open(undefined)} />}
    </div>
  );
}
