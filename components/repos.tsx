import { useDraggable } from "@dnd-kit/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  useRef,
  useState,
  useLayoutEffect,
  useCallback,
  type MouseEvent,
} from "react";
import {
  Pin,
  PinOff,
  Star,
  GitFork,
  Ellipsis,
  LockKeyhole,
  FolderInput,
  CheckSquare,
  ArrowUpRight,
  Check,
  Clock3,
} from "lucide-react";
import type { RepositoryScroll } from "@/lib/repository-scroll";
import { type Repo } from "@/lib/model";
import { Mark, Menu, Icon, Item, ago, GitHub, langs } from "./ui";
export function Stats({ r }: { r: Repo }) {
  const fmt = (n: number) =>
    n >= 1000 ? parseFloat((n / 1000).toFixed(1)) + "k" : n;
  return (
    <div className="stats">
      {r.language && (
        <span>
          <i style={{ background: langs[r.language] || "#88929f" }} />
          {r.language}
        </span>
      )}
      <span title={r.stargazers_count + " stars"}>
        <Star />
        {fmt(r.stargazers_count)}
      </span>
      <span title={r.forks_count + " forks"}>
        <GitFork />
        {fmt(r.forks_count)}
      </span>
    </div>
  );
}
type Props = {
  repos: Repo[];
  pins: number[];
  selected: number[];
  list: boolean;
  toggle: (r: Repo) => void;
  pin: (r: Repo) => void;
  move: (r: Repo) => void;
  open: (r: Repo) => void;
};
function RepositoryTitle({ r }: { r: Repo }) {
  return (
    <div className="repo-title">
      <Mark r={r} />
      <div className="min-w-0">
        <h3>
          <span className="truncate">{r.full_name.split("/")[1]}</span>
          {r.private && <LockKeyhole />}
        </h3>
        <div className="owner">{r.owner.login}</div>
      </div>
    </div>
  );
}
function RepositorySummary({ r }: { r: Repo }) {
  return (
    <>
      <p>{r.description || "No description"}</p>
      <Stats r={r} />
      <span className="time" title={new Date(r.updated_at).toLocaleString()}>
        <Clock3 />
        {ago(r.updated_at)}
      </span>
    </>
  );
}
function SharedCard({ r, open }: { r: Repo; open: (r: Repo) => void }) {
  return (
    <article className="repo-card">
      <button
        className="hit"
        aria-label={"Open " + r.full_name}
        onClick={() => open(r)}
      />
      <RepositoryTitle r={r} />
      <a
        href={"https://github.com/" + r.full_name}
        className="card-menu"
        target="_blank"
        rel="noreferrer"
        aria-label={"View " + r.full_name + " on GitHub"}
      >
        <ArrowUpRight />
      </a>
      <RepositorySummary r={r} />
    </article>
  );
}
function Card({
  r,
  pins,
  selected,
  toggle,
  pin,
  move,
  open,
}: Omit<Props, "repos" | "list"> & { r: Repo }) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: "r" + r.id,
    data: { repo: r },
  });
  const checked = selected.includes(r.id),
    pinned = pins.includes(r.id);
  function click(event: MouseEvent) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || selected.length)
      toggle(r);
    else open(r);
  }
  return (
    <article
      className={
        "repo-card " +
        (checked ? "checked " : "") +
        (isDragging ? "dragging" : "")
      }
      ref={setNodeRef}
    >
      <div
        className="hit"
        {...attributes}
        {...listeners}
        aria-label={"Open " + r.full_name}
        onClick={click}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            if (selected.length) toggle(r);
            else open(r);
          } else listeners?.onKeyDown?.(e);
        }}
      />
      <RepositoryTitle r={r} />
      <div className="card-menu">
        {selected.length > 0 ? (
          <Icon title="Select repository" onClick={() => toggle(r)}>
            <span className={"box " + (checked ? "on" : "")}>
              {checked && <Check />}
            </span>
          </Icon>
        ) : (
          <>
            <Icon
              size="xs"
              className={"pin " + (pinned ? "pinned" : "")}
              title={pinned ? "Unpin" : "Pin"}
              onClick={() => pin(r)}
            >
              <Pin fill={pinned ? "currentColor" : "none"} />
            </Icon>
            <Menu
              trigger={
                <Icon size="xs" title={"Options for " + r.full_name}>
                  <Ellipsis />
                </Icon>
              }
            >
              <Item onClick={() => toggle(r)}>
                <CheckSquare />
                Select
              </Item>
              <Item onClick={() => move(r)}>
                <FolderInput />
                Move to folder
              </Item>
              <Item onClick={() => pin(r)}>
                {pinned ? <PinOff /> : <Pin />}
                {pinned ? "Unpin" : "Pin"}
              </Item>
              <Item
                onClick={() =>
                  window.open(
                    "https://github.com/" + r.full_name,
                    "_blank",
                    "noopener,noreferrer",
                  )
                }
              >
                <GitHub />
                Open on GitHub
                <ArrowUpRight />
              </Item>
            </Menu>
          </>
        )}
      </div>
      <RepositorySummary r={r} />
    </article>
  );
}
// Each card includes a draggable, a menu and several controls. Keep small
// collections in the DOM for native keyboard navigation and browser search.
const virtualThreshold = 80;

export function Repositories({
  repos,
  list,
  scroll,
  viewKey,
  ...props
}: (Props | (Pick<Props, "repos" | "list" | "open"> & { readOnly: true })) & {
  scroll: RepositoryScroll;
  viewKey: string;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const restoredTop = useRef<number | undefined>(undefined);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = scroller.current!;
    const style = getComputedStyle(element);
    setWidth(
      element.clientWidth -
        parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight),
    );
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  const cols = list
    ? 1
    : width >= 1420
      ? 4
      : width >= 920
        ? 3
        : width >= 605
          ? 2
          : 1;
  const gap = list ? 9 : 16;
  const height = list ? (width < 800 ? 108 : 80) : 190;
  const stride = height + gap;
  const count = Math.ceil(repos.length / cols);
  const virtual = repos.length >= virtualThreshold && width > 0;
  const rows = useVirtualizer({
    enabled: virtual,
    count,
    getScrollElement: () => scroller.current,
    estimateSize: () => height,
    gap,
    // Invalidate cached measurements when the compact row height changes.
    getItemKey: useCallback((index: number) => height + ":" + index, [height]),
    overscan: 3,
  });

  useLayoutEffect(() => {
    if (!width) return;
    const el = scroller.current!;
    const target = scroll.offset(viewKey, repos, cols, stride);
    if (Math.abs(el.scrollTop - target) >= 1) {
      el.scrollTop = target;
      restoredTop.current = el.scrollTop;
    }
  }, [scroll, viewKey, repos, cols, stride, width]);

  function renderRow(index: number, top: number) {
    return (
      <div
        key={index}
        className="absolute grid w-full"
        style={{
          top,
          height,
          gap,
          gridTemplateColumns: "repeat(" + cols + ", minmax(0,1fr))",
        }}
      >
        {repos
          .slice(index * cols, (index + 1) * cols)
          .map((r) =>
            "readOnly" in props ? (
              <SharedCard key={r.id} r={r} open={props.open} />
            ) : (
              <Card key={r.id} r={r} {...props} />
            ),
          )}
      </div>
    );
  }
  return (
    <div
      ref={scroller}
      onScroll={(e) => {
        // A restored grid row can contain several cards. Keep the exact
        // repository from list view until the user scrolls again.
        const top = e.currentTarget.scrollTop;
        const restored = restoredTop.current;
        restoredTop.current = undefined;
        if (top !== restored)
          scroll.remember(viewKey, repos, cols, stride, top);
      }}
      className={
        "repo-scroll " +
        (list ? "compact " : "") +
        (width < 800 ? "narrow" : "")
      }
    >
      {width > 0 && (
        <div className="relative" style={{ height: count * stride - gap }}>
          {virtual
            ? rows
                .getVirtualItems()
                .map((row) => renderRow(row.index, row.start))
            : Array.from({ length: count }, (_, index) =>
                renderRow(index, index * stride),
              )}
        </div>
      )}
    </div>
  );
}
