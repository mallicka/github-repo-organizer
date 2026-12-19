import { useDroppable } from "@dnd-kit/core";
import { useState, type ReactNode } from "react";
import {
  Check,
  ChevronRight,
  Ellipsis,
  Folder as FolderIcon,
  FolderPlus,
  Pencil,
  Trash2,
  Sparkles,
  Inbox,
} from "lucide-react";
import {
  type Settings,
  type Folder,
  type Repo,
  colors,
  organize,
  groupedLayout,
  descendants,
} from "@/lib/model";
import { Button, Menu, Icon, Item, Modal, Empty } from "./ui";

export type Save = (patch: Partial<Settings>) => void;
export type FolderDialog =
  | { type: "folder"; edit?: Folder; parent?: string }
  | { type: "remove"; folder: Folder }
  | { type: "organize" }
  | { type: "move"; ids: number[] };
export function Target({
  id,
  active,
  children,
  click,
  count,
  extra,
}: {
  id: string;
  active: boolean;
  children: ReactNode;
  click: () => void;
  count: number;
  extra?: ReactNode;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: "f" + id,
    data: { folder: id },
  });
  return (
    <div
      ref={setNodeRef}
      className={
        "nav-row " + (active ? "active " : "") + (isOver ? "over" : "")
      }
    >
      <button className="nav-btn" onClick={click}>
        {children}
      </button>
      <span className={"count " + (extra ? "swappable" : "")}>{count}</span>
      {extra}
    </div>
  );
}
export function Tree(props: {
  s: Settings;
  save: Save;
  counts: Map<string, number>;
  view: string;
  go: (id: string) => void;
  show: (d: FolderDialog) => void;
  parent?: string;
}) {
  const { s, save, counts, view, go, show, parent } = props;
  return (
    <div className={parent ? "nested" : ""}>
      {s.folders
        .filter((f) => f.parent === (parent || null))
        .map((f) => {
          const has = s.folders.some((c) => c.parent === f.id),
            closed = s.collapsed.includes(f.id);
          return (
            <div key={f.id} className="branch">
              {has && (
                <button
                  className={"chevron " + (closed ? "" : "expanded")}
                  aria-label={(closed ? "Expand " : "Collapse ") + f.name}
                  onClick={() =>
                    save({
                      collapsed: closed
                        ? s.collapsed.filter((id) => id !== f.id)
                        : [...s.collapsed, f.id],
                    })
                  }
                >
                  <ChevronRight />
                </button>
              )}
              <Target
                id={f.id}
                active={view === f.id}
                count={counts.get(f.id) || 0}
                click={() => go(f.id)}
                extra={
                  <Menu
                    trigger={
                      <Icon
                        title={"Manage " + f.name}
                        className="manage"
                        size="xs"
                      >
                        <Ellipsis />
                      </Icon>
                    }
                  >
                    <Item
                      onClick={() => show({ type: "folder", parent: f.id })}
                    >
                      <FolderPlus />
                      New subfolder
                    </Item>
                    <Item onClick={() => show({ type: "folder", edit: f })}>
                      <Pencil />
                      Rename or edit
                    </Item>
                    <Item
                      danger
                      onClick={() => show({ type: "remove", folder: f })}
                    >
                      <Trash2 />
                      Delete folder
                    </Item>
                  </Menu>
                }
              >
                <FolderIcon
                  className="folder-icon"
                  style={{ color: f.color }}
                />
                <span className="truncate">{f.name}</span>
              </Target>
              {has && !closed && <Tree {...props} parent={f.id} />}
            </div>
          );
        })}
    </div>
  );
}
export function FolderModal({
  dialog,
  s,
  save,
  unfiled,
  close,
  move,
  removed,
  profile,
  profileRepos,
}: {
  profileRepos?: Repo[];
  profile?: string;
  dialog: FolderDialog;
  s: Settings;
  save: Save;
  unfiled: Repo[];
  close: () => void;
  move: (ids: number[], folder: string) => void;
  removed: (ids: Set<string>) => void;
}) {
  const [regroup, setRegroup] = useState(!!profileRepos && !unfiled.length);
  const edit = dialog.type === "folder" ? dialog.edit : undefined;
  const [name, setName] = useState(edit?.name || ""),
    [color, setColor] = useState(
      edit?.color || colors[s.folders.length % colors.length],
    ),
    [rule, setRule] = useState("Language");
  const [parent, setParent] = useState(
    edit?.parent || (dialog.type === "folder" ? dialog.parent : "") || "",
  );
  const below = descendants(s.folders, edit?.id || "");
  function path(f: Folder) {
    let label = f.name,
      current = f;
    while (current.parent) {
      current = s.folders.find((item) => item.id === current.parent)!;
      label = current.name + " / " + label;
    }
    return label;
  }
  if (dialog.type === "folder")
    return (
      <Modal
        title={edit ? "Edit folder" : parent ? "New subfolder" : "New folder"}
        close={close}
      >
        <form
          className="form"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            const next = {
              id: edit?.id || crypto.randomUUID(),
              name: name.trim(),
              color,
              parent: parent || null,
            };
            save({
              folders: edit
                ? s.folders.map((f) => (f.id === edit.id ? next : f))
                : [...s.folders, next],
              collapsed: s.collapsed.filter((id) => id !== parent),
            });
            close();
          }}
        >
          <label>
            Folder name
            <input
              className="field"
              placeholder="e.g. Side projects"
              autoFocus
              required
              maxLength={64}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <label>
            Parent folder
            <select
              value={parent}
              className="field"
              onChange={(e) => setParent(e.target.value)}
            >
              <option value="">{profile || "Top level"}</option>
              {s.folders
                .filter((f) => !below.has(f.id))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {path(f)}
                  </option>
                ))}
            </select>
          </label>
          <div>
            Color
            <div className="flex gap-3 mt-3">
              {colors.map((c) => (
                <button
                  key={c}
                  title={c}
                  type="button"
                  className="swatch"
                  style={{ background: c }}
                  onClick={() => setColor(c)}
                >
                  {color === c && <Check />}
                </button>
              ))}
            </div>
          </div>
          <footer>
            <Button type="button" onClick={close}>
              Cancel
            </Button>
            <Button variant="default" disabled={!name.trim()}>
              {edit ? "Save changes" : "Create folder"}
            </Button>
          </footer>
        </form>
      </Modal>
    );
  if (dialog.type === "remove") {
    const ids = descendants(s.folders, dialog.folder.id);
    return (
      <Modal title="Delete folder?" close={close}>
        <div className="form">
          <p>
            Delete {dialog.folder.name} and its subfolders? Repositories will
            return to Unorganized. GitHub stays unchanged.
          </p>
          <footer>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="destructive"
              onClick={() => {
                save({
                  folders: s.folders.filter((f) => !ids.has(f.id)),
                  places: Object.fromEntries(
                    Object.entries(s.places).filter(([, id]) => !ids.has(id)),
                  ),
                  collapsed: s.collapsed.filter((id) => !ids.has(id)),
                });
                removed(ids);
                close();
              }}
            >
              Delete folder
            </Button>
          </footer>
        </div>
      </Modal>
    );
  }
  if (dialog.type === "move")
    return (
      <Modal
        title={
          "Move " +
          dialog.ids.length +
          (dialog.ids.length === 1 ? " repository" : " repositories")
        }
        close={close}
      >
        <div className="moves">
          <button onClick={() => move(dialog.ids, "inbox")}>
            <Inbox />
            Unorganized
          </button>
          {s.folders.map((f) => (
            <button key={f.id} onClick={() => move(dialog.ids, f.id)}>
              <FolderIcon style={{ color: f.color }} />
              {path(f)}
            </button>
          ))}
        </div>
      </Modal>
    );

  const candidates = profileRepos && regroup ? profileRepos : unfiled;
  const groups = organize(candidates, rule);
  return (
    <Modal title="Smart organize" close={close}>
      {profileRepos?.length || unfiled.length ? (
        <div className="form">
          <label>
            Group {candidates.length} {regroup ? "" : "unorganized"}{" "}
            repositories {profile ? "inside " + profile : ""} by
            <select
              className="field"
              value={rule}
              onChange={(e) => setRule(e.target.value)}
            >
              {(profile
                ? ["Language", "Topic", "Prefix", "Fork status"]
                : [
                    "Language",
                    "Organization",
                    "Owner",
                    "Topic",
                    "Prefix",
                    "Fork status",
                  ]
              ).map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
          </label>
          {profileRepos && (
            <label className="muted">
              <input
                type="checkbox"
                checked={regroup}
                disabled={!unfiled.length}
                onChange={(e) => setRegroup(e.target.checked)}
              />{" "}
              Regroup all repositories in this profile. Existing folders will be
              kept.
            </label>
          )}
          <div className="groups">
            {groups.map(([name, list]) => (
              <div key={name}>
                <h3>
                  <FolderIcon />
                  {name}
                  <small>{list.length}</small>
                </h3>
                <p className="muted">
                  {list.map((r) => r.full_name.split("/")[1]).join(", ")}
                </p>
              </div>
            ))}
          </div>
          <footer>
            <Button onClick={close}>Cancel</Button>
            <Button
              variant="default"
              onClick={() => {
                save(groupedLayout(s, groups));
                close();
              }}
            >
              <Sparkles />
              Apply grouping
            </Button>
          </footer>
        </div>
      ) : (
        <Empty>All repositories are organized.</Empty>
      )}
    </Modal>
  );
}
