import { useMemo, useState } from "react";
import {
  ArrowUpRight,
  Building2,
  Check,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  inScope,
  organizationCounts,
  type AccountScope,
  type Installation,
  type Repo,
} from "@/lib/model";
import { Button, Modal } from "./ui";

export function scopeLabel(scope: AccountScope) {
  if (scope === "all") return "All accounts";
  if (scope === "personal") return "Personal accounts";
  if (scope === "organizations") return "All organizations";
  return scope.length === 1 ? scope[0] : scope.length + " organizations";
}

export function Organizations({
  repos,
  installations,
  scope,
  apply,
  close,
  refresh,
  syncing,
  demo,
}: {
  repos: Repo[];
  installations: Installation[];
  scope: AccountScope;
  apply: (scope: AccountScope) => void;
  close: () => void;
  refresh: () => void;
  syncing: boolean;
  demo: boolean;
}) {
  const [draft, setDraft] = useState(scope);
  const [search, setSearch] = useState("");
  const groups = useMemo(
    () => organizationCounts(repos, installations),
    [repos, installations],
  );
  const slug = installations.find((item) => item.slug)?.slug;
  const installUrl =
    slug && /^[a-z\d-]+$/i.test(slug)
      ? "https://github.com/apps/" + slug + "/installations/new"
      : "https://github.com/settings/installations";
  const matches = groups.filter((g) =>
    g.login.toLowerCase().includes(search.trim().toLowerCase()),
  );
  const selection = Array.isArray(draft) ? draft : [];
  const total = repos.filter((r) => inScope(r, draft)).length;
  const personal = repos.filter((r) => inScope(r, "personal")).length;
  function toggle(id: string) {
    const next = selection.includes(id)
      ? selection.filter((v) => v !== id)
      : [...selection, id];
    setDraft(next.length ? next : "all");
  }
  return (
    <Modal title="Filter by organization" close={close}>
      <div className="form org-form">
        <div className="org-presets">
          {(["all", "personal", "organizations"] as const).map((key) => (
            <button
              key={key}
              aria-pressed={draft === key}
              onClick={() => setDraft(key)}
              disabled={key === "personal" && !personal}
            >
              {key === "all"
                ? "All accounts"
                : key === "personal"
                  ? "Personal"
                  : "Organizations"}
            </button>
          ))}
        </div>
        <div className="search">
          <Search />
          <input
            autoFocus
            placeholder="Find an organization…"
            aria-label="Find an organization"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="org-list">
          {matches.map(({ login, count }) => {
            const id = login.toLowerCase(),
              selected = selection.includes(id);
            return (
              <button
                key={id}
                role="checkbox"
                aria-checked={selected}
                aria-label={login}
                onClick={() => toggle(id)}
              >
                <Building2 />
                <span className="truncate">{login}</span>
                <small className="ml-auto">{count}</small>
                <span className={"box " + (selected ? "on" : "")}>
                  {selected && <Check />}
                </span>
              </button>
            );
          })}
          {!matches.length && (
            <p className="muted py-4 text-center">
              {search
                ? "No matching organizations"
                : syncing
                  ? "Checking GitHub access…"
                  : "No connected organizations yet"}
            </p>
          )}
        </div>
        {!demo && (
          <div className="org-access">
            <p className="muted">
              Missing an organization? Install the GitHub App there or request
              approval from an owner, then refresh access.
            </p>
            <div className="flex flex-wrap gap-2 mt-2">
              <Button size="sm" asChild>
                <a target="_blank" rel="noreferrer" href={installUrl}>
                  {slug ? "Add organization" : "Manage access"}
                  <ArrowUpRight />
                </a>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={refresh}
                disabled={syncing}
              >
                <RefreshCw className={syncing ? "animate-spin" : ""} />
                Refresh access
              </Button>
            </div>
          </div>
        )}
        <footer>
          <span className="muted mr-auto self-center">
            {total} {total === 1 ? "repository" : "repositories"}
          </span>
          <Button variant="ghost" onClick={() => apply("all")}>
            Reset
          </Button>
          <Button variant="default" onClick={() => apply(draft)}>
            Apply{selection.length > 0 ? " (" + selection.length + ")" : ""}
          </Button>
        </footer>
      </div>
    </Modal>
  );
}
