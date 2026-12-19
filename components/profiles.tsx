import { useEffect, useRef, useState } from "react";
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronRight,
  Folder,
  LoaderCircle,
  Search,
  Sparkles,
  UserPlus,
} from "lucide-react";
import { avatar, findPeople, syncProfile, type Person } from "@/lib/profiles";
import type { SavedProfile } from "@/lib/model";
import type { Workspace } from "@/lib/db";
import { Button, Modal } from "./ui";

export function ProfileSearch({
  db,
  profiles,
  open,
  close,
}: {
  db: Workspace;
  profiles: SavedProfile[];
  open: (id: number) => void;
  close: () => void;
}) {
  const [query, setQuery] = useState(""),
    [results, setResults] = useState<Person[]>([]),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [choice, choose] = useState<Person>(),
    [group, setGroup] = useState("Language"),
    [progress, setProgress] = useState<number>();
  const saving = useRef<AbortController | null>(null);
  const [attempt, retry] = useState(0);
  useEffect(() => () => saving.current?.abort(), []);
  useEffect(() => {
    if (choice) return;
    const input = query.trim();
    setResults([]);
    setError("");
    if (!input) {
      setBusy(false);
      return;
    }
    setBusy(true);
    const ctrl = new AbortController();
    const id = setTimeout(async () => {
      try {
        const people = await findPeople(input, ctrl.signal);
        if (!ctrl.signal.aborted) setResults(people);
      } catch (e) {
        if (!ctrl.signal.aborted) setError((e as Error).message);
      } finally {
        if (!ctrl.signal.aborted) setBusy(false);
      }
    }, 450);
    return () => {
      clearTimeout(id);
      ctrl.abort();
    };
  }, [query, choice, attempt]);
  async function add() {
    if (!choice || saving.current) return;
    const ctrl = new AbortController();
    saving.current = ctrl;
    setProgress(0);
    setError("");
    try {
      await syncProfile(db, choice, {
        create: true,
        group,
        signal: ctrl.signal,
        progress: setProgress,
      });
      if (!ctrl.signal.aborted) open(choice.id);
    } catch (e) {
      if (!ctrl.signal.aborted) setError((e as Error).message);
    } finally {
      saving.current = null;
      setProgress(undefined);
    }
  }
  return (
    <Modal
      title={choice ? "Save profile" : "Find GitHub profiles"}
      close={close}
    >
      <div className="form people-form">
        {!choice ? (
          <>
            <div className="search">
              <Search />
              <input
                autoFocus
                placeholder="Search GitHub by username…"
                aria-label="GitHub username"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && results[0] && !busy) {
                    if (profiles.some((p) => p.id === results[0].id))
                      open(results[0].id);
                    else choose(results[0]);
                  }
                }}
              />
              {busy && <LoaderCircle className="animate-spin" />}
            </div>
            <div className="people-list">
              {!query.trim() ? (
                <p className="muted">
                  Save someone's public repositories in a folder in this
                  browser. Your workspace and issue board stay separate.
                </p>
              ) : !busy && !error && !results.length ? (
                <p className="muted">No matching GitHub users.</p>
              ) : null}
              {results.map((person) => {
                const saved = profiles.some((p) => p.id === person.id);
                return (
                  <button
                    key={person.id}
                    onClick={() => (saved ? open(person.id) : choose(person))}
                  >
                    <img
                      alt=""
                      src={avatar(person.id)}
                      referrerPolicy="no-referrer"
                    />
                    <strong className="truncate">{person.login}</strong>
                    {saved ? (
                      <span className="ml-auto accent flex gap-2 items-center">
                        <Check />
                        Saved
                      </span>
                    ) : (
                      <UserPlus className="ml-auto" />
                    )}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <a
              href={"https://github.com/" + choice.login}
              target="_blank"
              rel="noreferrer"
              className="person-link"
            >
              <img
                alt=""
                src={avatar(choice.id)}
                referrerPolicy="no-referrer"
              />
              <strong className="truncate">{choice.login}</strong>
              <ArrowUpRight />
            </a>
            <p className="muted">
              Only public repositories owned by <strong>{choice.login}</strong>{" "}
              will be saved. No issues will be added to your board.
            </p>
            <label>
              <span className="flex gap-2 items-center">
                <Sparkles className="spark" />
                Smart organize into subfolders
              </span>
              <select
                className="field"
                disabled={progress !== undefined}
                value={group}
                onChange={(e) => setGroup(e.target.value)}
              >
                <option value="">No subfolders</option>
                {["Language", "Topic", "Prefix", "Fork status"].map(
                  (option) => (
                    <option key={option}>{option}</option>
                  ),
                )}
              </select>
            </label>
          </>
        )}
        {error && (
          <div role="alert" className="red">
            {error}
            {!choice && (
              <Button
                className="ml-2"
                size="sm"
                onClick={() => retry((n) => n + 1)}
              >
                Retry
              </Button>
            )}
          </div>
        )}
        {choice && (
          <footer>
            <Button
              onClick={() => {
                if (progress !== undefined) close();
                else choose(undefined);
              }}
            >
              {progress !== undefined ? "Cancel" : "Back"}
            </Button>
            <Button
              variant="default"
              disabled={progress !== undefined}
              onClick={add}
            >
              {progress !== undefined ? (
                <>
                  <LoaderCircle className="animate-spin" />
                  Loading{progress ? " · " + progress : ""}…
                </>
              ) : (
                <>
                  <Folder />
                  Save profile
                </>
              )}
            </Button>
          </footer>
        )}
      </div>
    </Modal>
  );
}

export function ProfileLink({
  item,
  active,
  root,
  open,
  children,
}: {
  item: SavedProfile;
  active: boolean;
  root: boolean;
  open: () => void;
  children?: React.ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    if (active) setCollapsed(false);
  }, [active]);
  return (
    <div className="branch profile-branch">
      {active && (
        <button
          aria-label={(collapsed ? "Expand " : "Collapse ") + item.login}
          className="chevron"
          onClick={() => setCollapsed((v) => !v)}
        >
          {collapsed ? <ChevronRight /> : <ChevronDown />}
        </button>
      )}
      <div className={"nav-row " + (active && root ? "active" : "")}>
        <button
          className="nav-btn"
          onClick={() => {
            setCollapsed(false);
            open();
          }}
        >
          <img alt="" src={avatar(item.id)} referrerPolicy="no-referrer" />
          <span className="truncate">{item.login}</span>
        </button>
        <span className="count">{item.count}</span>
      </div>
      {active && !collapsed && (
        <div className="nested profile-tree">{children}</div>
      )}
    </div>
  );
}
