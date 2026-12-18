import { useDraggable } from "@dnd-kit/core";
import { useVirtualizer } from "@tanstack/react-virtual";
import { useRef, useState, useEffect, type MouseEvent } from "react";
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
import { type Repo } from "@/lib/model";
import { Mark, Menu, Icon, Item, ago, GitHub } from "./ui";
const langs: Record<string, string> = {
  TypeScript: "#428ee6",
  JavaScript: "#f6dc56",
  Python: "#4382b5",
  CSS: "#a27be4",
  Rust: "#df9263",
  Go: "#30bfd7",
  PHP: "#8889c3",
  Ruby: "#ec5757",
  Swift: "#ef703f",
  HTML: "#ff754b",
  "C++": "#f55799",
  C: "#999",
  Java: "#d88451",
  Shell: "#83d685",
};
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
      <p>{r.description || "No description"}</p>
      <Stats r={r} />
      <span className="time" title={new Date(r.updated_at).toLocaleString()}>
        <Clock3 />
        {ago(r.updated_at)}
      </span>
    </article>
  );
}
export function Repositories({ repos, list, ...props }: Props) {
  const scroller = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width),
    );
    ro.observe(scroller.current!);
    return () => ro.disconnect();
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
  const gap = list ? 9 : 16,
    height = list ? (width < 800 ? 108 : 80) : 190;
  const rows = useVirtualizer({
    count: Math.ceil(repos.length / cols),
    getScrollElement: () => scroller.current,
    estimateSize: () => height + gap,
    overscan: 3,
  });
  useEffect(() => {
    rows.measure();
  }, [height, gap, cols, rows]);
  useEffect(() => {
    scroller.current?.scrollTo(0, 0);
  }, [repos, list]);
  return (
    <div
      ref={scroller}
      className={
        "repo-scroll " +
        (list ? "compact " : "") +
        (width < 800 ? "narrow" : "")
      }
    >
      <div className="relative" style={{ height: rows.getTotalSize() }}>
        {rows.getVirtualItems().map((row) => (
          <div
            key={row.key}
            className="absolute grid w-full"
            style={{
              top: row.start,
              height,
              gap,
              gridTemplateColumns: "repeat(" + cols + ", minmax(0,1fr))",
            }}
          >
            {repos.slice(row.index * cols, (row.index + 1) * cols).map((r) => (
              <Card key={r.id} r={r} {...props} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
