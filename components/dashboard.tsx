"use client";
import {
  useState,
  useEffect,
  useMemo,
  useRef,
  useCallback,
  type ReactNode,
} from "react";
import { useLiveQuery } from "dexie-react-hooks";
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  useSensor,
  useSensors,
  pointerWithin,
  rectIntersection,
  closestCenter,
  type CollisionDetection,
} from "@dnd-kit/core";
import {
  ArrowLeft,
  ArrowUpRight,
  Ellipsis,
  Trash2,
  Share2,
  UserSearch,
  Building2,
  ChevronDown,
  BookMarked,
  Pin,
  Inbox,
  CircleDot,
  Settings2,
  Settings as Gear,
  Plus,
  PanelLeft,
  ChevronRight,
  RefreshCw,
  Sparkles,
  FolderPlus,
  Search,
  SlidersHorizontal,
  ArrowDownWideNarrow,
  LayoutGrid,
  List,
  Columns3,
  X,
  Sun,
  Moon,
  Download,
  Upload,
  FolderInput,
  LogOut,
  ChevronsUpDown,
  CloudCheck,
  Keyboard,
  CheckSquare,
  AlertCircle,
} from "lucide-react";
import { Workspace } from "@/lib/db";
import {
  type AccountScope,
  inScope,
  type Repo,
  type Settings,
  type Ticket,
  initial,
  parseSettings,
  descendants,
  move,
  stage,
} from "@/lib/model";
import { ProfileLink, ProfileSearch } from "./profiles";
import {
  avatar,
  profileKey,
  publicRepos,
  replaceSettings,
  syncProfile,
} from "@/lib/profiles";
import { seed } from "@/lib/demo";
import { Organizations, scopeLabel } from "./organizations";
import { sync, change, directoryKey } from "@/lib/sync";
import { Icon, Button, Menu, Item, Modal, Empty, GitHub, ago } from "./ui";
import { FolderModal, Tree, Target, type FolderDialog } from "./folders";
import { Repositories } from "./repos";
import { RepositoryScroll } from "@/lib/repository-scroll";
import dynamic from "next/dynamic";
import type { ShareSource } from "./share-view";
const ShareView = dynamic(() =>
  import("./share-view").then((m) => m.ShareView),
);
const RepositoryExport = dynamic(() =>
  import("./repository-export").then((m) => m.RepositoryExport),
);
const IssueView = dynamic(() => import("./issues").then((m) => m.IssueView));
const Details = dynamic(() => import("./issues").then((m) => m.Details));
const Discussion = dynamic(() => import("./issues").then((m) => m.Discussion));
const Editor = dynamic(() => import("./issues").then((m) => m.Editor));

type User = { id: string; login: string; name: string; image?: string | null };
type Props = { user: User | null; enabled: boolean };
type Dialog =
  | FolderDialog
  | { type: "share"; source: ShareSource }
  | { type: "export"; repos: Repo[]; title: string; account: string | null }
  | {
      type:
        | "profiles"
        | "removeProfile"
        | "settings"
        | "connect"
        | "shortcuts"
        | "filters"
        | "organizations";
    };
const titles: Record<string, string> = {
  all: "All repositories",
  pins: "Pinned",
  inbox: "Unorganized",
  issues: "Issues",
};
const emptyFilters = {
  language: "",
  visibility: "",
  owner: "",
  kind: "",
  repo: "",
  folder: "",
  state: "",
  label: "",
};
const unique = (values: string[]) =>
  [...new Set(values.filter(Boolean))].sort();
const noRepos: Repo[] = [],
  noIssues: Ticket[] = [];
const collision: CollisionDetection = (args) => {
  const isRepo = !!args.active.data.current?.repo;
  const scoped = {
    ...args,
    droppableContainers: args.droppableContainers.filter((c) =>
      isRepo ? c.data.current?.folder : c.data.current?.stage !== undefined,
    ),
  };
  if (!args.pointerCoordinates) return closestCenter(scoped);
  const hits = pointerWithin(scoped);
  return hits.length ? hits : rectIntersection(scoped);
};
export default function Dashboard(props: Props) {
  const [db, setDb] = useState<Workspace>(),
    [error, setError] = useState("");
  useEffect(() => {
    const workspace = new Workspace(props.user?.id || "demo");
    let alive = true;
    async function load() {
      await workspace.open();
      if (!props.user) await seed(workspace);
      if (alive) setDb(workspace);
    }
    load().catch(
      (e) =>
        alive &&
        setError(
          "Could not open IndexedDB. Enable browser storage and reload. " +
            e.message,
        ),
    );
    return () => {
      alive = false;
      workspace.close();
    };
  }, [props.user]);
  return db ? (
    <App db={db} {...props} />
  ) : (
    <div className="loader">{error || "Opening workspace…"}</div>
  );
}
function App({ db, user, enabled }: Props & { db: Workspace }) {
  const [repoScroll] = useState(() => new RepositoryScroll());
  const allRepos = useLiveQuery(() => db.repos.toArray(), [db], noRepos);
  const directory = useLiveQuery(() => db.stamps.get(directoryKey), [db]);
  const [scope, setScope] = useState<AccountScope>("all");
  const scopedRepos = useMemo(
    () =>
      scope === "all" ? allRepos : allRepos.filter((r) => inScope(r, scope)),
    [allRepos, scope],
  );
  const repoIds = useMemo(() => scopedRepos.map((r) => r.id), [scopedRepos]);
  const openCount = useLiveQuery(
    () =>
      scope === "all"
        ? db.issues.where("state").equals("open").count()
        : db.issues
            .where("[repo+state]")
            .anyOf(repoIds.map((id) => [id, "open"]))
            .count(),
    [db, scope, repoIds],
    0,
  );
  const settings =
    useLiveQuery(
      async () => (await db.prefs.get("settings")) || initial,
      [db],
    ) || initial;
  const [activeId, setActiveId] = useState<number>();
  const profile = settings.profiles.find((p) => p.id === activeId);
  const snapshot = useLiveQuery(
    async () =>
      activeId
        ? { id: activeId, repos: await publicRepos(db, activeId) }
        : null,
    [db, activeId],
  );
  const repos = profile
    ? snapshot?.id === activeId
      ? snapshot!.repos
      : noRepos
    : scopedRepos;
  const s = useMemo(
    () => (profile ? { ...settings, ...profile } : settings),
    [settings, profile],
  );
  const synced = useLiveQuery(() => db.stamps.get("synced"), [db]);
  const [syncing, setSyncing] = useState(""),
    [syncError, setSyncError] = useState(""),
    [toast, setToast] = useState("");
  const [view, setView] = useState("all"),
    [q, setQ] = useState(""),
    [sort, setSort] = useState("Last updated");
  const [hidden, setHidden] = useState(false),
    [mobile, setMobile] = useState(false);
  const [selected, setSelected] = useState<number[]>([]),
    [drag, setDrag] = useState("");
  const [dialog, show] = useState<Dialog | null>(null),
    [filters, setFilters] = useState(emptyFilters);
  const [repoId, setRepoId] = useState<number>(),
    [issueId, setIssueId] = useState<number>(),
    [editor, setEditor] = useState<{
      repo?: Repo;
      issue?: Ticket;
      stage: number;
    }>();
  const search = useRef<HTMLInputElement>(null),
    running = useRef(false);
  const issues = view === "issues",
    byId = useMemo(() => new Map(repos.map((r) => [r.id, r])), [repos]);
  const folder = s.folders.find((f) => f.id === view);
  const title =
    profile && view === "all"
      ? profile.login
      : titles[view] || folder?.name || "All repositories";
  const current = repoId ? byId.get(repoId) : undefined;
  // The repository grid only needs the badge count. Keep issue bodies on disk until requested.
  const tickets = useLiveQuery(
    () =>
      issues
        ? scope === "all"
          ? db.issues.toArray()
          : db.issues.where("repo").anyOf(repoIds).toArray()
        : repoId && !profile
          ? db.issues.where("repo").equals(repoId).toArray()
          : noIssues,
    [db, issues, repoId, scope, repoIds, activeId],
    noIssues,
  );
  const issue = issueId ? tickets.find((i) => i.id === issueId) : undefined;
  const unfiled = useMemo(
    () => repos.filter((r) => !s.places[r.id]),
    [repos, s],
  );
  const counts = useMemo(() => {
    const result = new Map<string, number>(),
      parents = new Map(s.folders.map((f) => [f.id, f.parent]));
    for (const r of repos) {
      let id: string | null = s.places[r.id];
      while (id) {
        result.set(id, (result.get(id) || 0) + 1);
        id = parents.get(id) || null;
      }
    }
    return result;
  }, [repos, s]);
  const pins = useMemo(
    () => s.favorites.filter((id) => byId.has(id)),
    [s, byId],
  );
  const save = useCallback(
    (patch: Partial<Settings>) => {
      db.transaction("rw", db.prefs, async () => {
        const old = (await db.prefs.get("settings")) || initial;
        if (
          activeId &&
          ("folders" in patch ||
            "favorites" in patch ||
            "places" in patch ||
            "collapsed" in patch)
        ) {
          const profiles = old.profiles.map((p) =>
            p.id === activeId ? { ...p, ...patch } : p,
          );
          await db.prefs.put({ ...old, profiles }, "settings");
        } else await db.prefs.put({ ...old, ...patch }, "settings");
      }).catch((e) => setToast(e.message));
    },
    [db, activeId],
  );
  const [refreshing, setRefreshing] = useState(false);
  const profileLogin = profile?.login;
  const refreshProfile = useCallback(
    async (manual = false) => {
      if (!activeId || !profileLogin) return;
      const stamp = await db.stamps.get(profileKey(activeId));
      if (!manual && stamp?.time && Date.now() - stamp.time < 3600000) return;
      setRefreshing(true);
      try {
        const count = await syncProfile(db, {
          id: activeId,
          login: profileLogin,
        });
        if (manual) setToast(count + " public repositories updated");
      } catch (e) {
        setToast((e as Error).message);
      } finally {
        setRefreshing(false);
      }
    },
    [db, activeId, profileLogin],
  );
  useEffect(() => {
    void refreshProfile();
  }, [refreshProfile]);
  const runSync = useCallback(
    async (force = false, checkAccess = false) => {
      if (running.current) return;
      running.current = true;
      try {
        const run = async () => {
          if (
            !force &&
            !checkAccess &&
            Date.now() - ((await db.stamps.get("synced"))?.time || 0) <
              5 * 60000
          )
            return;
          setSyncError("");
          setSyncing("Syncing");
          await sync(db, force, setSyncing);
          if (force)
            setToast(user ? "Sync complete" : "Demo data is stored locally");
        };
        if (navigator.locks)
          await navigator.locks.request(
            db.name + "-sync",
            { ifAvailable: true },
            (lock) => {
              if (lock) return run();
              if (force) setToast("Already syncing in another tab");
            },
          );
        else await run();
      } catch (e) {
        setSyncError((e as Error).message);
      } finally {
        setSyncing("");
        running.current = false;
      }
    },
    [db, user],
  );
  const [, tick] = useState(0);
  useEffect(() => {
    const update = () => {
      if (!document.hidden && navigator.onLine) void runSync();
    };
    update();
    const id = setInterval(() => {
      tick((v) => v + 1);
      update();
    }, 60000);
    window.addEventListener("online", update);
    document.addEventListener("visibilitychange", update);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", update);
      document.removeEventListener("visibilitychange", update);
    };
  }, [runSync]);
  useEffect(() => {
    if (new URLSearchParams(location.search).has("error"))
      setToast(
        "GitHub sign-in failed. Check app permissions and callback URL.",
      );
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle("light", s.light);
  }, [s.light]);
  useEffect(() => {
    if (toast) {
      const id = setTimeout(() => setToast(""), 4800);
      return () => clearTimeout(id);
    }
  }, [toast]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (dialog || editor || issue || current || drag) return;
      if (e.key === "Escape") {
        setSelected([]);
        setMobile(false);
        setQ("");
        search.current?.blur();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        search.current?.focus();
        search.current?.select();
        return;
      }
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        /INPUT|TEXTAREA|SELECT/.test((e.target as HTMLElement).tagName)
      )
        return;
      if (e.key === "/") {
        e.preventDefault();
        search.current?.focus();
      }
      if (e.key === "c" && !activeId) setEditor({ stage: 0 });
      if (e.key === "?") show({ type: "shortcuts" });
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [dialog, editor, issue, current, drag, activeId]);
  function go(id: string) {
    setView(id);
    setQ("");
    setFilters(emptyFilters);
    setSelected([]);
    setMobile(false);
  }
  function switchProfile(id?: number) {
    setActiveId(id);
    setRepoId(undefined);
    setIssueId(undefined);
    setEditor(undefined);
    show(null);
    go("all");
  }
  function applyScope(next: AccountScope) {
    if (activeId) switchProfile();
    setScope(next);
    setFilters((prev) => ({ ...prev, owner: "", repo: "" }));
    setSelected([]);
    show(null);
  }
  const query = q.trim().toLowerCase();
  const visible = useMemo(() => {
    if (issues) return [];
    const tree = descendants(s.folders, view);
    return repos
      .filter((r) => {
        if (
          view === "pins"
            ? !pins.includes(r.id)
            : view === "inbox"
              ? !!s.places[r.id]
              : view !== "all" && !tree.has(s.places[r.id])
        )
          return false;
        if (
          (filters.language && r.language !== filters.language) ||
          (filters.owner && filters.owner !== r.owner.login) ||
          (filters.visibility &&
            filters.visibility !== (r.private ? "Private" : "Public"))
        )
          return false;
        if (
          filters.kind &&
          !(filters.kind === "Archived"
            ? r.archived
            : filters.kind === "Forks"
              ? r.fork
              : !r.fork)
        )
          return false;
        return (
          !query ||
          [r.full_name, r.description, r.language, ...r.topics]
            .join(" ")
            .toLowerCase()
            .includes(query)
        );
      })
      .sort((a, b) =>
        sort === "Most stars"
          ? b.stargazers_count - a.stargazers_count
          : sort === "Name"
            ? a.full_name.split("/")[1].localeCompare(b.full_name.split("/")[1])
            : sort === "Most forks"
              ? b.forks_count - a.forks_count
              : b.updated_at.localeCompare(a.updated_at),
      );
  }, [repos, s, view, filters, query, sort, pins]);
  const allIssues = useMemo(
    () =>
      tickets
        .filter((i) => byId.has(i.repo))
        .sort((a, b) => b.updated_at.localeCompare(a.updated_at)),
    [tickets, byId],
  );
  const shownIssues = useMemo(() => {
    if (!issues) return [];
    const tree = descendants(s.folders, filters.folder);
    return allIssues.filter(
      (i) =>
        (!filters.repo || byId.get(i.repo)?.full_name === filters.repo) &&
        (!filters.folder ||
          (filters.folder === "inbox"
            ? !s.places[i.repo]
            : tree.has(s.places[i.repo]))) &&
        (!filters.state || i.state === filters.state) &&
        (!filters.label || i.labels.includes(filters.label)) &&
        (!query ||
          [
            i.title,
            i.body,
            "#" + i.number,
            byId.get(i.repo)?.full_name,
            ...i.labels,
          ]
            .join(" ")
            .toLowerCase()
            .includes(query)),
    );
  }, [issues, allIssues, filters, s, byId, query]);
  const filterCount = Object.values(filters).filter(Boolean).length;
  function moveTo(ids: number[], id: string) {
    const places = { ...s.places };
    for (const rid of ids) {
      if (id === "inbox") delete places[rid];
      else places[rid] = id;
    }
    save({ places });
    setSelected([]);
    show(null);
    setToast(
      "Moved " +
        ids.length +
        (ids.length === 1 ? " repository" : " repositories") +
        " to " +
        (id === "inbox"
          ? "Unorganized"
          : s.folders.find((f) => f.id === id)?.name),
    );
  }
  function moveIssue(i: Ticket, n: number) {
    if (n !== stage(i))
      change(db, byId.get(i.repo)!, i.id, move(i, n)).catch((e) =>
        setToast(e.message),
      );
  }
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 250, tolerance: 7 },
    }),
    useSensor(KeyboardSensor),
  );
  async function auth(signOut = false) {
    if (!enabled) {
      show({ type: "connect" });
      return;
    }
    try {
      const response = await fetch(
        "/api/auth/" + (signOut ? "sign-out" : "sign-in/social"),
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(
            signOut
              ? {}
              : { provider: "github", callbackURL: "/", disableRedirect: true },
          ),
        },
      );
      const data = await response.json();
      if (!response.ok || (!signOut && !data.url))
        throw Error(data.message || "Unable to connect GitHub");
      window.location.assign(signOut ? "/" : data.url);
    } catch (e) {
      setToast((e as Error).message);
    }
  }
  function nav(id: string, icon: ReactNode, count: number) {
    const content = (
      <>
        {icon}
        <span>{titles[id]}</span>
      </>
    );
    return id === "inbox" ? (
      <Target id={id} active={view === id} click={() => go(id)} count={count}>
        {content}
      </Target>
    ) : (
      <div className={"nav-row " + (view === id ? "active" : "")}>
        <button className="nav-btn" onClick={() => go(id)}>
          {content}
        </button>
        <span className="count">{count}</span>
      </div>
    );
  }
  const close = () => show(null);
  function field(key: keyof typeof filters, label: string, values: string[]) {
    return (
      <label>
        {label}
        <select
          className="field"
          value={filters[key]}
          onChange={(e) => setFilters({ ...filters, [key]: e.target.value })}
        >
          <option value="">All</option>
          {values.map((v) => (
            <option key={v} value={v}>
              {key === "folder"
                ? v === "inbox"
                  ? "Unorganized"
                  : s.folders.find((f) => f.id === v)?.name
                : v}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collision}
      onDragStart={({ active }) => {
        const d = active.data.current!;
        setDrag(
          d.repo
            ? selected.includes(d.repo.id)
              ? selected.length + " selected"
              : d.repo.full_name
            : d.issue.title,
        );
      }}
      onDragCancel={() => setDrag("")}
      onDragEnd={({ active, over }) => {
        setDrag("");
        if (!over) return;
        const d = active.data.current!,
          dest = over.data.current!;
        if (d.repo && dest.folder)
          moveTo(
            selected.includes(d.repo.id) ? selected : [d.repo.id],
            dest.folder,
          );
        if (d.issue && dest.stage !== undefined) moveIssue(d.issue, dest.stage);
      }}
    >
      <div
        className={
          "shell " +
          (hidden ? "hidden-nav " : "") +
          (mobile ? "mobile-nav" : "")
        }
      >
        {mobile && (
          <button
            className="scrim"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          />
        )}
        <aside>
          <div className="brand">
            <img src="/icon.svg" width={29} alt="" />
            RepoKit
            <Icon
              className="mobile-only ml-auto"
              title="Close sidebar"
              onClick={() => setMobile(false)}
            >
              <X />
            </Icon>
          </div>
          <nav>
            {profile ? (
              <div className="nav-row">
                <button className="nav-btn" onClick={() => switchProfile()}>
                  <ArrowLeft />
                  My workspace
                </button>
              </div>
            ) : (
              <>
                {" "}
                <div className="section-title">Workspace</div>
                {nav("all", <BookMarked />, repos.length)}
                {nav("pins", <Pin />, pins.length)}
                {nav("inbox", <Inbox />, unfiled.length)}
                {nav("issues", <CircleDot />, openCount)}
              </>
            )}
            <hr />
            <div className="section-title">
              Saved profiles
              <Icon
                title="Find GitHub profiles"
                size="xs"
                onClick={() => show({ type: "profiles" })}
              >
                <UserSearch />
              </Icon>
            </div>
            {!settings.profiles.length && (
              <div className="nav-row">
                <button
                  className="nav-btn"
                  onClick={() => show({ type: "profiles" })}
                >
                  <Plus />
                  Add profile
                </button>
              </div>
            )}
            {settings.profiles.map((p) => (
              <ProfileLink
                key={p.id}
                item={p}
                active={p.id === activeId}
                root={view === "all"}
                open={() => switchProfile(p.id)}
              >
                {nav("pins", <Pin />, pins.length)}
                {nav("inbox", <Inbox />, unfiled.length)}
                <Tree {...{ s, save, counts, view, go, show }} />
              </ProfileLink>
            ))}
            {!profile && (
              <>
                {" "}
                <hr />
                <div className="section-title">
                  Folders
                  <Icon
                    title="Create folder"
                    size="xs"
                    onClick={() => show({ type: "folder" })}
                  >
                    <Plus />
                  </Icon>
                </div>
                <Tree {...{ s, save, counts, view, go, show }} />
                {!s.folders.length && (
                  <button
                    className="hint"
                    onClick={() => show({ type: "folder" })}
                  >
                    Create your first folder
                  </button>
                )}
              </>
            )}
          </nav>
          <div className="side-bottom">
            <button onClick={() => show({ type: "settings" })}>
              <Gear />
              Settings
            </button>
            <Icon
              title={s.light ? "Dark mode" : "Light mode"}
              onClick={() => save({ light: !s.light })}
            >
              {s.light ? <Moon /> : <Sun />}
            </Icon>
          </div>
          {user ? (
            <Menu
              align="start"
              trigger={
                <button className="account">
                  {user.image ? (
                    <img alt="" src={user.image} />
                  ) : (
                    <span className="avatar">
                      <GitHub />
                    </span>
                  )}
                  <span className="truncate">
                    <strong>{user.name}</strong>
                    <span>{"@" + user.login}</span>
                  </span>
                  <ChevronsUpDown className="ml-auto" />
                </button>
              }
            >
              <Item onClick={() => auth(true)}>
                <LogOut />
                Sign out
              </Item>
              <Item onClick={() => show({ type: "settings" })}>
                <Settings2 />
                Settings
              </Item>
              <Item onClick={() => show({ type: "shortcuts" })}>
                <Keyboard />
                Keyboard shortcuts
              </Item>
            </Menu>
          ) : (
            <button className="account demo-login" onClick={() => auth()}>
              <span className="avatar">
                <GitHub />
              </span>
              <span className="truncate">
                <strong>Connect GitHub</strong>
                <span>Demo workspace</span>
              </span>
              <ChevronRight className="ml-auto" />
            </button>
          )}
        </aside>
        <main>
          <header className="top">
            <Icon
              title="Toggle sidebar"
              onClick={() =>
                window.innerWidth <= 760
                  ? setMobile(!mobile)
                  : setHidden(!hidden)
              }
            >
              <PanelLeft />
            </Icon>
            <span className="divider" />
            {profile ? (
              <>
                <button className="profile-parent" onClick={() => go("all")}>
                  <img
                    alt=""
                    src={avatar(profile.id)}
                    referrerPolicy="no-referrer"
                  />
                  <span className="truncate">{profile.login}</span>
                </button>
                <small className="public-badge">Public only</small>
                <Icon
                  className="ml-auto"
                  title="Refresh public repositories"
                  disabled={refreshing}
                  onClick={() => refreshProfile(true)}
                >
                  <RefreshCw className={refreshing ? "animate-spin" : ""} />
                </Icon>
                <Button asChild>
                  <a
                    href={"https://github.com/" + profile.login}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <GitHub />
                    GitHub
                    <ArrowUpRight />
                  </a>
                </Button>
                <Menu
                  trigger={
                    <Icon title="Profile options">
                      <Ellipsis />
                    </Icon>
                  }
                >
                  <Item onClick={() => show({ type: "profiles" })}>
                    <UserSearch />
                    Find GitHub profiles
                  </Item>
                  <Item danger onClick={() => show({ type: "removeProfile" })}>
                    <Trash2 />
                    Remove profile
                  </Item>
                </Menu>
              </>
            ) : (
              <>
                {" "}
                <Button
                  variant="ghost"
                  className={"org-trigger " + (scope !== "all" ? "accent" : "")}
                  title="Filter by organization"
                  aria-label={"Filter by organization · " + scopeLabel(scope)}
                  onClick={() => show({ type: "organizations" })}
                >
                  <Building2 />
                  <span className="truncate">{scopeLabel(scope)}</span>
                  <ChevronDown />
                </Button>
                <div className="crumbs">
                  <ChevronRight />
                  <span>{issues ? "Issues" : "Repositories"}</span>
                </div>
                <div className="sync ml-auto" title={syncError || "Force sync"}>
                  {syncError ? (
                    <button className="red" onClick={() => setToast(syncError)}>
                      <AlertCircle />
                      Sync failed
                    </button>
                  ) : (
                    <span>
                      {!syncing && <CloudCheck />}
                      {syncing ||
                        (!user
                          ? "Saved locally"
                          : synced?.time
                            ? "Synced " + ago(synced.time)
                            : "Waiting to sync")}
                    </span>
                  )}
                  <Icon
                    title="Force sync"
                    disabled={!!syncing}
                    onClick={() => runSync(true)}
                  >
                    <RefreshCw className={syncing ? "animate-spin" : ""} />
                  </Icon>
                </div>
                <span className="divider" />
                <Button
                  variant="default"
                  onClick={() => setEditor({ stage: 0 })}
                >
                  <Plus />
                  New issue
                </Button>
              </>
            )}
          </header>
          <div className="workspace">
            <div className="heading">
              <h1>{title}</h1>
              <small>{issues ? shownIssues.length : visible.length}</small>
              {!issues && (
                <div className="actions">
                  <Button
                    className="share-trigger"
                    title="Share view"
                    aria-label="Share view"
                    onClick={() =>
                      show({
                        type: "share",
                        source: {
                          repos: visible,
                          title,
                          list: s.list,
                          layout: s,
                          root:
                            folder?.id ??
                            (profile && view === "all" ? null : undefined),
                        },
                      })
                    }
                  >
                    <Share2 />
                    <span>Share</span>
                  </Button>
                  <Button onClick={() => show({ type: "organize" })}>
                    <Sparkles className="spark" />
                    Smart organize
                  </Button>
                  <Button
                    onClick={() => show({ type: "folder", parent: folder?.id })}
                  >
                    <FolderPlus />
                    {folder || profile ? "New subfolder" : "New folder"}
                  </Button>
                </div>
              )}
            </div>
            <div className="toolbar">
              <div className="search">
                <Search />
                <input
                  ref={search}
                  placeholder={
                    issues ? "Search issues…" : "Search repositories…"
                  }
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setSelected([]);
                  }}
                />
                {q ? (
                  <Icon title="Clear search" size="xs" onClick={() => setQ("")}>
                    <X />
                  </Icon>
                ) : (
                  <kbd>⌘ K</kbd>
                )}
              </div>
              <Button
                title="Filters"
                className={filterCount ? "accent" : ""}
                onClick={() => show({ type: "filters" })}
              >
                <SlidersHorizontal />
                <span className="tool-label">Filter</span>
                {filterCount || ""}
              </Button>
              {!issues && (
                <Menu
                  trigger={
                    <Button title="Sort repositories">
                      <ArrowDownWideNarrow />
                      <span className="tool-label">{sort}</span>
                    </Button>
                  }
                >
                  {["Last updated", "Name", "Most stars", "Most forks"].map(
                    (v) => (
                      <Item
                        key={v}
                        onClick={() => setSort(v)}
                        checked={sort === v}
                      >
                        {v}
                      </Item>
                    ),
                  )}
                </Menu>
              )}
              {!issues && (
                <Button
                  title="Export repositories"
                  aria-label="Export repositories"
                  disabled={!visible.length}
                  onClick={() =>
                    show({
                      type: "export",
                      repos: visible,
                      title:
                        profile && view !== "all"
                          ? profile.login + " / " + title
                          : title,
                      account: profile || !user ? null : db.account,
                    })
                  }
                >
                  <Download />
                  <span className="export-label">Export</span>
                </Button>
              )}
              <div className="switch">
                {(issues ? [Columns3, List] : [LayoutGrid, List]).map(
                  (Glyph, n) => (
                    <Icon
                      key={n}
                      title={
                        n ? "List view" : issues ? "Board view" : "Grid view"
                      }
                      className={
                        (issues ? Number(!s.board) : Number(s.list)) === n
                          ? "on"
                          : ""
                      }
                      onClick={() =>
                        save(issues ? { board: !n } : { list: !!n })
                      }
                    >
                      <Glyph />
                    </Icon>
                  ),
                )}
              </div>
            </div>
            {selected.length > 0 && !issues && (
              <div className="selection">
                <CheckSquare />
                {selected.length} selected
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setSelected(visible.map((r) => r.id))}
                >
                  Select all
                </Button>
                <Button
                  size="sm"
                  className="ml-auto"
                  onClick={() => show({ type: "move", ids: selected })}
                >
                  <FolderInput />
                  Move
                </Button>
                <Icon title="Clear selection" onClick={() => setSelected([])}>
                  <X />
                </Icon>
              </div>
            )}
            {issues ? (
              <IssueView
                board={s.board}
                issues={shownIssues}
                byId={byId}
                open={(i) => setIssueId(i.id)}
                onMove={moveIssue}
                add={(n) => setEditor({ stage: n })}
              />
            ) : visible.length ? (
              <Repositories
                scroll={repoScroll}
                viewKey={JSON.stringify([
                  activeId ?? scope,
                  view,
                  query,
                  filters,
                  sort,
                ])}
                repos={visible}
                list={s.list}
                selected={selected}
                pins={pins}
                toggle={(r) =>
                  setSelected(
                    selected.includes(r.id)
                      ? selected.filter((id) => id !== r.id)
                      : [...selected, r.id],
                  )
                }
                pin={(r) =>
                  save({
                    favorites: s.favorites.includes(r.id)
                      ? s.favorites.filter((id) => id !== r.id)
                      : [...s.favorites, r.id],
                  })
                }
                open={(r) => setRepoId(r.id)}
                move={(r) => show({ type: "move", ids: [r.id] })}
              />
            ) : (
              <Empty>
                {query || filterCount ? (
                  <>
                    <p>No matching repositories</p>
                    <Button onClick={() => go(view)}>Clear filters</Button>
                  </>
                ) : profile && !repos.length ? (
                  refreshing || snapshot?.id !== profile.id ? (
                    "Loading public repositories…"
                  ) : (
                    "No public repositories found."
                  )
                ) : !repos.length && scope !== "all" ? (
                  <>
                    <p>No repositories in this selection</p>
                    <Button onClick={() => applyScope("all")}>
                      Show all accounts
                    </Button>
                  </>
                ) : !repos.length ? (
                  syncing ||
                  "No repositories found. Check your GitHub App installation and sync again."
                ) : view === "pins" ? (
                  "Pin repositories to keep them here."
                ) : view === "inbox" ? (
                  "All repositories are organized."
                ) : (
                  "Drag repositories here using the folder in the sidebar."
                )}
              </Empty>
            )}
          </div>
        </main>
      </div>
      <DragOverlay dropAnimation={null}>
        {drag && <div className="drag-label">{drag}</div>}
      </DragOverlay>
      {dialog?.type === "share" ? (
        <ShareView
          source={dialog.source}
          account={user?.id}
          close={close}
          connect={() => auth()}
        />
      ) : dialog?.type === "export" ? (
        <RepositoryExport
          repos={dialog.repos}
          title={dialog.title}
          account={dialog.account}
          close={close}
        />
      ) : dialog?.type === "profiles" ? (
        <ProfileSearch
          db={db}
          profiles={settings.profiles}
          open={switchProfile}
          close={close}
        />
      ) : dialog?.type === "removeProfile" ? (
        profile && (
          <Modal title="Remove saved profile?" close={close}>
            <div className="form">
              <p>
                Remove {profile.login}, its saved public repositories and
                subfolders from this browser? Your workspace and GitHub stay
                unchanged.
              </p>
              <footer>
                <Button onClick={close}>Cancel</Button>
                <Button
                  variant="destructive"
                  onClick={async () => {
                    try {
                      await replaceSettings(db, {
                        ...settings,
                        profiles: settings.profiles.filter(
                          (p) => p.id !== activeId,
                        ),
                      });
                      switchProfile();
                    } catch (e) {
                      setToast((e as Error).message);
                    }
                  }}
                >
                  Remove profile
                </Button>
              </footer>
            </div>
          </Modal>
        )
      ) : dialog?.type === "organizations" ? (
        <Organizations
          repos={allRepos}
          installations={directory?.installations || []}
          scope={scope}
          close={close}
          apply={applyScope}
          refresh={() => runSync(false, true)}
          syncing={!!syncing}
          demo={!user}
        />
      ) : dialog?.type === "filters" ? (
        <Modal
          title={issues ? "Filter issues" : "Filter repositories"}
          close={close}
        >
          <div className="form">
            {!profile && (
              <Button onClick={() => show({ type: "organizations" })}>
                <Building2 />
                Organization
                <span className="ml-auto muted truncate">
                  {scopeLabel(scope)}
                </span>
                <ChevronRight />
              </Button>
            )}
            {issues ? (
              <>
                {field(
                  "repo",
                  "Repository",
                  unique(repos.map((r) => r.full_name)),
                )}
                {field("folder", "Folder", [
                  "inbox",
                  ...s.folders.map((f) => f.id),
                ])}
                {field("state", "State", ["open", "closed"])}
                {field(
                  "label",
                  "Label",
                  unique(tickets.flatMap((i) => i.labels)),
                )}
              </>
            ) : (
              <>
                {field(
                  "language",
                  "Language",
                  unique(repos.map((r) => r.language || "")),
                )}
                {!profile &&
                  field("visibility", "Visibility", ["Public", "Private"])}
                {!profile &&
                  field(
                    "owner",
                    "Owner",
                    unique(repos.map((r) => r.owner.login)),
                  )}
                {field("kind", "Type", ["Originals", "Forks", "Archived"])}
              </>
            )}
            <footer>
              <Button
                onClick={() => {
                  setFilters(emptyFilters);
                  setScope("all");
                  setSelected([]);
                }}
              >
                Reset
              </Button>
              <Button
                variant="default"
                onClick={() => {
                  setSelected([]);
                  close();
                }}
              >
                Done
              </Button>
            </footer>
          </div>
        </Modal>
      ) : dialog?.type === "settings" ? (
        <Modal title="Workspace settings" close={close}>
          <div className="form">
            <Button onClick={() => show({ type: "organizations" })}>
              <Building2 />
              Organizations
            </Button>
            <Button onClick={() => auth(!!user)}>
              <GitHub />
              {user ? "Sign out of GitHub" : "Connect GitHub"}
            </Button>
            <Button onClick={() => save({ light: !s.light })}>
              {s.light ? <Moon /> : <Sun />}Use {s.light ? "dark" : "light"}{" "}
              mode
            </Button>
            <Button onClick={() => show({ type: "shortcuts" })}>
              <Keyboard />
              Keyboard shortcuts
            </Button>
            <p className="muted">
              Folders, saved profiles, pinned repositories, and preferences are
              saved in this browser. Import replaces those settings. Cached
              GitHub content stays on this device and is excluded from backups.
            </p>
            <Button
              onClick={() => {
                const a = document.createElement("a");
                a.href = URL.createObjectURL(
                  new Blob([JSON.stringify(settings, null, 2)], {
                    type: "application/json",
                  }),
                );
                a.download = "repokit-settings.json";
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 1000);
              }}
            >
              <Download />
              Export settings
            </Button>
            <Button asChild>
              <label>
                <Upload />
                Import settings
                <input
                  type="file"
                  className="sr-only"
                  accept=".json"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const next = parseSettings(JSON.parse(await file.text()));
                      if (
                        confirm(
                          "Replace folders, saved profiles, pins and preferences with this backup?",
                        )
                      ) {
                        await replaceSettings(db, next);
                        switchProfile();
                        setToast("Settings imported");
                      }
                    } catch {
                      setToast("Invalid RepoKit backup. Nothing changed.");
                    }
                  }}
                />
              </label>
            </Button>
          </div>
        </Modal>
      ) : dialog?.type === "shortcuts" ? (
        <Modal title="Keyboard shortcuts" close={close}>
          <div className="form">
            {[
              ["⌘ / Ctrl + K", "Search"],
              ["C", "Create issue"],
              ["⌘ / Ctrl + click", "Select multiple repositories"],
              ["Space", "Start or finish dragging"],
              ["Arrows", "Move while dragging"],
              ["Esc", "Close or cancel"],
            ].map(([key, action]) => (
              <div key={key} className="flex justify-between">
                {action}
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
        </Modal>
      ) : dialog?.type === "connect" ? (
        <Modal title="Connect GitHub" close={close}>
          <div className="form">
            <p>
              This demo saves changes locally. Register and install a GitHub
              App, then enter its credentials in the project terminal.
            </p>
            <code>npm run setup:github</code>
            <p className="muted">
              Restart the server through OpenEnv after setup.
            </p>
            <Button asChild>
              <a
                href="https://github.com/settings/apps/new"
                target="_blank"
                rel="noreferrer"
              >
                <GitHub />
                Register GitHub App
              </a>
            </Button>
          </div>
        </Modal>
      ) : (
        dialog && (
          <FolderModal
            dialog={dialog as FolderDialog}
            s={s}
            save={save}
            unfiled={unfiled}
            profile={profile?.login}
            profileRepos={profile ? repos : undefined}
            close={close}
            move={moveTo}
            removed={(ids) => {
              if (ids.has(view)) go("all");
            }}
          />
        )
      )}
      {current && (
        <Details
          db={db}
          r={current}
          publicOnly={!!profile}
          close={() => setRepoId(undefined)}
          report={setToast}
          issues={allIssues.filter((i) => i.repo === current.id)}
          open={(i) => setIssueId(i.id)}
          add={() => setEditor({ repo: current, stage: 0 })}
        />
      )}
      {issue && byId.has(issue.repo) && (
        <Discussion
          db={db}
          r={byId.get(issue.repo)!}
          i={issue}
          close={() => setIssueId(undefined)}
          report={setToast}
          edit={() =>
            setEditor({
              repo: byId.get(issue.repo),
              issue,
              stage: stage(issue),
            })
          }
        />
      )}
      {editor && (
        <Editor
          {...editor}
          db={db}
          repos={repos}
          close={() => setEditor(undefined)}
          report={setToast}
          initialStage={editor.stage}
        />
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
          <Icon title="Dismiss" onClick={() => setToast("")}>
            <X />
          </Icon>
        </div>
      )}
    </DndContext>
  );
}
