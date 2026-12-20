import { useState, useEffect, useMemo, useRef, type ReactNode } from "react";
import { useLiveQuery } from "dexie-react-hooks";
import { useDroppable } from "@dnd-kit/core";
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSanitize from "rehype-sanitize";
import {
  ArrowUpRight,
  Check,
  CircleCheck,
  CircleDot,
  MessageSquare,
  ChevronDown,
  Plus,
  Link as LinkIcon,
  Pencil,
  Send,
  Search,
} from "lucide-react";
import {
  stage,
  stages,
  regular,
  move,
  type Repo,
  type Ticket,
} from "@/lib/model";
import type { Workspace } from "@/lib/db";
import {
  commentsKey,
  comments,
  readme,
  create,
  reply,
  change,
  serialize,
} from "@/lib/sync";
import {
  Button,
  Icon,
  Mark,
  Menu,
  Item,
  Modal,
  Empty,
  ago,
  stageIcons,
  safeUrl,
} from "./ui";
import { publicReadme } from "@/lib/profiles";
import { Stats } from "./repos";

function Prose({ r, children }: { r: Repo; children: string }) {
  const base = "https://github.com/" + r.full_name;
  function url(s: string, raw = false) {
    if (!s || s.startsWith("#")) return s;
    try {
      return new URL(
        s,
        raw
          ? "https://raw.githubusercontent.com/" +
              r.full_name +
              "/" +
              r.default_branch +
              "/"
          : base + "/blob/" + r.default_branch + "/",
      ).href;
    } catch {
      return "";
    }
  }
  return (
    <div className="prose prose-sm max-w-none">
      <Markdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[rehypeSanitize]}
        components={{
          a: ({ href, children }) => (
            <a href={url(href || "")} target="_blank" rel="noreferrer">
              {children}
            </a>
          ),
          img: ({ src, alt }) =>
            typeof src === "string" ? (
              <img
                src={url(src, true)}
                referrerPolicy="no-referrer"
                alt={alt || ""}
                loading="lazy"
              />
            ) : null,
        }}
      >
        {children}
      </Markdown>
    </div>
  );
}
function Labels({ i }: { i: Ticket }) {
  return (
    <>
      {regular(i.labels).map((label) => (
        <span key={label} className="label" data-tag={label}>
          {label}
        </span>
      ))}
    </>
  );
}
type OpenIssue = (i: Ticket) => void;
function TicketCard({
  i,
  r,
  open,
  board = false,
  onMove,
}: {
  i: Ticket;
  r: Repo;
  open: OpenIssue;
  board?: boolean;
  onMove?: (i: Ticket, n: number) => void;
}) {
  const { setNodeRef, attributes, listeners, isDragging } = useSortable({
    id: "i" + i.id,
    data: { issue: i, stage: stage(i) },
    disabled: !board,
  });
  const Status = stageIcons[stage(i)];
  return (
    <div
      ref={setNodeRef}
      className={"ticket " + (isDragging ? "dragging" : "")}
    >
      <div
        className="hit"
        {...(board
          ? { ...attributes, ...listeners }
          : { role: "button", tabIndex: 0 })}
        aria-label={i.title}
        onClick={() => open(i)}
        onKeyDown={(e) => {
          if (e.key === "Enter") open(i);
          else if (board) listeners?.onKeyDown?.(e);
        }}
      />
      {onMove && (
        <Menu
          align="start"
          trigger={
            <Icon
              className={"status s" + stage(i)}
              title={"Change status · " + stages[stage(i)]}
            >
              <Status />
            </Icon>
          }
        >
          {stages.map((s, n) => {
            const Glyph = stageIcons[n];
            return (
              <Item
                key={s}
                checked={stage(i) === n}
                onClick={() => onMove(i, n)}
              >
                <Glyph className={"s" + n} />
                {s}
              </Item>
            );
          })}
        </Menu>
      )}
      <div className="ticket-repo">
        <Mark r={r} />
        <span className="truncate" title={r.full_name}>
          {r.full_name}
        </span>{" "}
        #{i.number}
      </div>
      <strong>{i.title}</strong>
      <div className="flex flex-wrap gap-1">
        <Labels i={i} />
      </div>
      <div className="ticket-foot">
        {i.comments > 0 && (
          <>
            <MessageSquare />
            {i.comments}
          </>
        )}{" "}
        <span>{ago(i.updated_at)}</span>
      </div>
    </div>
  );
}
// Only mount the first batch of cards. Each scroll container loads its own next batch.
function Batch({
  issues,
  render,
  sortable = false,
}: {
  issues: Ticket[];
  render: (i: Ticket) => ReactNode;
  sortable?: boolean;
}) {
  const [limit, setLimit] = useState(40);
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) setLimit((n) => n + 40);
      },
      { root: el.parentElement, rootMargin: "500px" },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [limit, issues.length]);
  const visible = issues.slice(0, limit);
  const items = visible.map(render);
  return (
    <>
      {sortable ? (
        <SortableContext
          items={visible.map((i) => "i" + i.id)}
          strategy={verticalListSortingStrategy}
        >
          {items}
        </SortableContext>
      ) : (
        items
      )}
      {limit < issues.length && <div ref={sentinel} className="h-1 shrink-0" />}
    </>
  );
}
function Column({
  index,
  issues,
  children,
  add,
}: {
  index: number;
  issues: Ticket[];
  children: ReactNode;
  add: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: "s" + index,
    data: { stage: index },
  });
  const Glyph = stageIcons[index];
  return (
    <section className={"column " + (isOver ? "over" : "")} ref={setNodeRef}>
      <header>
        <Glyph className={"s" + index} />
        {stages[index]}
        <small>{issues.length}</small>
        <Icon
          title={"Add to " + stages[index]}
          onClick={add}
          className="ml-auto"
        >
          <Plus />
        </Icon>
      </header>
      {children}
      {!issues.length && <Empty>Drop an issue here</Empty>}
    </section>
  );
}
export function IssueView({
  board,
  issues,
  byId,
  open,
  onMove,
  add,
}: {
  board: boolean;
  issues: Ticket[];
  byId: Map<number, Repo>;
  open: OpenIssue;
  onMove: (i: Ticket, n: number) => void;
  add: (n: number) => void;
}) {
  const render = (i: Ticket) => (
    <TicketCard
      key={i.id}
      i={i}
      r={byId.get(i.repo)!}
      open={open}
      board={board}
      onMove={onMove}
    />
  );
  return board ? (
    <div className="board">
      {stages.map((s, index) => {
        const group = issues.filter((i) => stage(i) === index);
        return (
          <Column key={s} index={index} issues={group} add={() => add(index)}>
            <Batch sortable issues={group} render={render} />
          </Column>
        );
      })}
    </div>
  ) : (
    <div className="issue-list">
      {issues.length ? (
        <Batch issues={issues} render={render} />
      ) : (
        <Empty>No matching issues</Empty>
      )}
    </div>
  );
}
function PublicReadme({ r }: { r: Repo }) {
  const [text, setText] = useState<string | null>();
  const [error, setError] = useState("");
  useEffect(() => {
    const ctrl = new AbortController();
    publicReadme(r, ctrl.signal)
      .then((t) => {
        if (!ctrl.signal.aborted) setText(t);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e.message);
      });
    return () => ctrl.abort();
  }, [r]);
  if (error) return <p className="red">{error}</p>;
  return text ? (
    <Prose r={r}>{text}</Prose>
  ) : (
    <Empty>
      {text === undefined ? "Loading README…" : "No public README found"}
    </Empty>
  );
}
function Readme({ r, db }: { r: Repo; db: Workspace }) {
  const doc = useLiveQuery(
    () => db.documents.get("/repos/" + r.full_name + "/readme"),
    [db, r.full_name],
  );
  const [error, setError] = useState("");
  useEffect(() => {
    readme(db, r).catch((e) => setError(e.message));
  }, [db, r]);
  return (
    <>
      {error && <div className="red">{error}</div>}
      {doc?.text ? (
        <Prose r={r}>{doc.text}</Prose>
      ) : (
        <Empty>
          {doc ? "No README found" : error ? "" : "Loading README…"}
        </Empty>
      )}
    </>
  );
}
function RepositoryHeader({ r }: { r: Repo }) {
  const link = safeUrl(r.homepage);
  return (
    <>
      <div className="flex items-center gap-3">
        <Mark r={r} />
        <div className="min-w-0">
          <div className="muted">{r.owner.login}</div>
          <h2 className="break-all">{r.full_name.split("/")[1]}</h2>
        </div>
        <small>{r.private ? "Private" : "Public"}</small>
      </div>
      <p className="my-4">{r.description}</p>
      {link && (
        <a href={link} className="text-link" target="_blank" rel="noreferrer">
          <LinkIcon />
          {r.homepage}
        </a>
      )}
      <div className="flex flex-wrap gap-4 items-center justify-between my-5">
        <Stats r={r} />
        <Button asChild>
          <a
            target="_blank"
            rel="noreferrer"
            href={"https://github.com/" + r.full_name}
          >
            Open on GitHub <ArrowUpRight />
          </a>
        </Button>
      </div>
    </>
  );
}
export function SharedDetails({ r, close }: { r: Repo; close: () => void }) {
  return (
    <Modal drawer title="Repository details" close={close}>
      <div className="pane">
        <RepositoryHeader r={r} />
        <div className="tabs">
          <span className="py-3">README</span>
          {r.has_issues && (
            <a
              className="text-link ml-auto"
              target="_blank"
              rel="noreferrer"
              href={"https://github.com/" + r.full_name + "/issues"}
            >
              Issues on GitHub
              <ArrowUpRight />
            </a>
          )}
        </div>
        <PublicReadme key={r.full_name} r={r} />
      </div>
    </Modal>
  );
}
type DetailProps = {
  db: Workspace;
  r: Repo;
  close: () => void;
  report: (s: string) => void;
};
export function Details({
  db,
  r,
  close,
  report,
  issues,
  open,
  add,
  publicOnly = false,
}: {
  publicOnly?: boolean;
  issues: Ticket[];
  open: OpenIssue;
  add: () => void;
} & DetailProps) {
  const [tab, setTab] = useState("README");
  const [closed, setClosed] = useState(false);

  const shown = issues.filter((i) => closed === (i.state === "closed"));
  return (
    <Modal drawer title="Repository details" close={close}>
      <div className="pane">
        <RepositoryHeader r={r} />
        <div className="tabs">
          {["README", "Issues"].map((s) => (
            <button
              key={s}
              className={tab === s ? "active" : ""}
              onClick={() => setTab(s)}
            >
              {s}
              {s === "Issues" && (
                <small>{issues.filter((i) => i.state === "open").length}</small>
              )}
            </button>
          ))}
        </div>
        {tab === "README" ? (
          <Readme db={db} r={r} />
        ) : (
          <>
            <div className="flex gap-1 mb-3">
              {["Open", "Closed"].map((s, n) => (
                <Button
                  key={s}
                  size="sm"
                  variant={closed === !!n ? "outline" : "ghost"}
                  onClick={() => setClosed(!!n)}
                >
                  {s}
                </Button>
              ))}
              <Button
                disabled={!r.has_issues || r.archived}
                size="sm"
                className="ml-auto"
                variant="default"
                onClick={add}
              >
                <Plus />
                New issue
              </Button>
            </div>
            {shown.map((i) => (
              <div className="repo-issue" key={i.id}>
                <Icon
                  title={closed ? "Reopen issue" : "Close issue"}
                  className={closed ? "s3" : "s0"}
                  onClick={() =>
                    change(db, r, i.id, move(i, closed ? 0 : 3)).catch((e) =>
                      report(e.message),
                    )
                  }
                >
                  {closed ? <CircleCheck /> : <CircleDot />}
                </Icon>
                <button onClick={() => open(i)} className="text-left flex-1">
                  {i.title}
                  <div className="muted mt-1">
                    #{i.number} · {ago(i.updated_at)}
                  </div>
                </button>
                <Labels i={i} />
              </div>
            ))}
            {!shown.length && (
              <Empty>
                {!r.has_issues
                  ? "Issues disabled"
                  : "No " + (closed ? "closed" : "open") + " issues"}
              </Empty>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
export function Discussion({
  db,
  r,
  i,
  close,
  edit,
  report,
}: { i: Ticket; edit: () => void } & DetailProps) {
  const doc = useLiveQuery(() => db.documents.get(commentsKey(i)), [db, i.id]);
  const [body, setBody] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    if (i.comments)
      serialize(db, r.id, () => comments(db, r, i)).catch((e) =>
        setError(e.message),
      );
  }, [db, r, i.id, i.comments]);
  const closed = i.state === "closed";
  return (
    <Modal drawer title={r.full_name + " #" + i.number} close={close}>
      <div className="pane">
        <h2>{i.title}</h2>
        <div className="flex flex-wrap items-center gap-2 my-4">
          <span className={"s" + stage(i)}>{stages[stage(i)]}</span>
          <span className="muted">by {i.author}</span>
          <Labels i={i} />
        </div>
        <div className="flex gap-2 flex-wrap mb-5">
          <Button
            size="sm"
            onClick={() =>
              change(db, r, i.id, move(i, closed ? 0 : 3)).catch((e) =>
                report(e.message),
              )
            }
          >
            {closed ? <CircleDot /> : <CircleCheck />}
            {closed ? "Reopen" : "Close issue"}
          </Button>
          <Button size="sm" onClick={edit}>
            <Pencil />
            Edit
          </Button>
          {db.account !== "demo" && (
            <Button asChild size="sm">
              <a
                target="_blank"
                rel="noreferrer"
                href={
                  "https://github.com/" + r.full_name + "/issues/" + i.number
                }
              >
                GitHub <ArrowUpRight />
              </a>
            </Button>
          )}
        </div>
        <Prose r={r}>{i.body || "No description"}</Prose>
        <hr />
        <h3>Comments ({i.comments})</h3>
        {doc?.comments?.map((c) => (
          <div className="comment" key={c.id}>
            <p className="muted mb-2">
              {c.user.login} · {ago(c.created_at)}
            </p>
            <Prose r={r}>{c.body}</Prose>
          </div>
        ))}
        {error && <p className="red">{error}</p>}
        <textarea
          className="field mt-4"
          rows={4}
          placeholder="Write a comment in Markdown…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button
          className="mt-3"
          variant="default"
          disabled={busy || !body.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await reply(db, r, i, body);
              setBody("");
            } catch (e) {
              report((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Send />
          Comment
        </Button>
      </div>
    </Modal>
  );
}
export function Editor({
  db,
  repos,
  repo,
  issue,
  initialStage,
  close,
  report,
}: {
  db: Workspace;
  repos: Repo[];
  repo?: Repo;
  issue?: Ticket;
  initialStage: number;
  close: () => void;
  report: (s: string) => void;
}) {
  const available = useMemo(
    () => repos.filter((r) => r.has_issues && !r.archived),
    [repos],
  );
  const [r, setR] = useState(repo || available[0]),
    [q, setQ] = useState(""),
    [pick, setPick] = useState(!repo),
    [preview, setPreview] = useState(false);
  const [title, setTitle] = useState(issue?.title || ""),
    [body, setBody] = useState(issue?.body || ""),
    [labels, setLabels] = useState(issue?.labels.join(", ") || ""),
    [busy, setBusy] = useState(false);
  return (
    <Modal title={issue ? "Edit issue" : "New issue"} close={close}>
      {!r ? (
        <Empty>No repositories with issues enabled</Empty>
      ) : (
        <form
          className="form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (busy || !title.trim()) return;
            setBusy(true);
            const data = {
              title: title.trim(),
              body,
              labels: [
                ...new Set(
                  labels
                    .split(",")
                    .map((s) => s.trim())
                    .filter(Boolean),
                ),
              ],
            };
            try {
              if (issue) await change(db, r, issue.id, data);
              else {
                const saved = await create(db, r, data);
                if (data.labels.some((label) => !saved.labels.includes(label)))
                  report("Issue created. GitHub did not apply all labels.");
                if (initialStage)
                  try {
                    await change(db, r, saved.id, move(saved, initialStage));
                  } catch {
                    report("Issue created, but the status could not be saved.");
                  }
              }
              close();
            } catch (e) {
              report((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <div className="relative">
            <Button
              type="button"
              disabled={!!issue}
              className="w-full justify-between"
              onClick={() => setPick(!pick)}
            >
              <span className="truncate">{r.full_name}</span>
              <ChevronDown />
            </Button>
            {pick && (
              <div className="picker">
                <div className="search">
                  <Search />
                  <input
                    autoFocus
                    value={q}
                    placeholder="Find repository…"
                    onChange={(e) => setQ(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.preventDefault();
                    }}
                  />
                </div>
                {available
                  .filter((item) =>
                    item.full_name.toLowerCase().includes(q.toLowerCase()),
                  )
                  .map((item) => (
                    <button
                      type="button"
                      key={item.id}
                      onClick={() => {
                        setR(item);
                        setPick(false);
                        setQ("");
                      }}
                    >
                      {item.full_name}
                      {item.id === r.id && <Check />}
                    </button>
                  ))}
              </div>
            )}
          </div>
          <label>
            Title
            <input
              autoFocus={!!repo}
              required
              maxLength={256}
              className="field"
              placeholder="Issue title"
              value={title}
              onFocus={() => setPick(false)}
              onChange={(e) => setTitle(e.target.value)}
            />
          </label>
          <div>
            <div className="flex justify-between mb-2">
              Description
              <button
                type="button"
                className="accent"
                onClick={() => setPreview(!preview)}
              >
                {preview ? "Write" : "Preview"}
              </button>
            </div>
            {preview ? (
              <Prose r={r}>{body || "Nothing to preview"}</Prose>
            ) : (
              <textarea
                rows={6}
                className="field"
                placeholder="Write in Markdown…"
                value={body}
                onChange={(e) => setBody(e.target.value)}
              />
            )}
          </div>
          <label>
            Labels
            <input
              className="field"
              placeholder="bug, documentation"
              value={labels}
              onChange={(e) => setLabels(e.target.value)}
            />
          </label>
          <footer>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button variant="default" disabled={!title.trim() || busy}>
              {busy ? "Saving…" : issue ? "Save changes" : "Create issue"}
            </Button>
          </footer>
        </form>
      )}
    </Modal>
  );
}
