import { Dialog, DropdownMenu as Drop } from "radix-ui";
import {
  Check,
  X,
  CircleDot,
  CircleCheck,
  Clock3,
  CircleDashed,
  BookMarked,
  GitFork,
  Archive,
} from "lucide-react";
import type { ReactNode, ComponentProps } from "react";
import { Button } from "./ui/button";
import { marks } from "@/lib/demo";
import { type Repo } from "@/lib/model";
export { Button };
export function Icon({
  title,
  children,
  ...props
}: ComponentProps<typeof Button> & { title: string }) {
  return (
    <Button
      size="icon"
      variant="ghost"
      title={title}
      aria-label={title}
      {...props}
    >
      {children}
    </Button>
  );
}
export function Menu({
  trigger,
  children,
  align = "end",
}: {
  trigger: ReactNode;
  children: ReactNode;
  align?: "start" | "end";
}) {
  return (
    <Drop.Root>
      <Drop.Trigger asChild>{trigger}</Drop.Trigger>
      <Drop.Portal>
        <Drop.Content
          className="menu"
          sideOffset={5}
          align={align}
          collisionPadding={10}
        >
          {children}
        </Drop.Content>
      </Drop.Portal>
    </Drop.Root>
  );
}
export function Item({
  children,
  onClick,
  checked,
  danger,
}: {
  children: ReactNode;
  onClick: () => void;
  checked?: boolean;
  danger?: boolean;
}) {
  return (
    <Drop.Item className={danger ? "red" : ""} onSelect={onClick}>
      {children}
      {checked && <Check className="ml-auto accent" />}
    </Drop.Item>
  );
}
export function Modal({
  children,
  title,
  close,
  drawer = false,
}: {
  children: ReactNode;
  title: string;
  close: () => void;
  drawer?: boolean;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content
          aria-describedby={undefined}
          className={drawer ? "drawer" : "modal"}
          onOpenAutoFocus={(event) => {
            if (drawer) {
              event.preventDefault();
              (event.target as HTMLElement).focus();
            }
          }}
        >
          <div className="modal-head">
            <Dialog.Title>{title}</Dialog.Title>
            <Icon title="Close" onClick={close}>
              <X />
            </Icon>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function GitHub() {
  return <span className="github" aria-hidden />;
}
export const langs: Record<string, string> = {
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
export function Mark({ r }: { r: Repo }) {
  const mark = marks.get(r.full_name);
  const SymbolIcon = r.archived ? Archive : r.fork ? GitFork : BookMarked;
  return (
    <span className="mark">
      {mark ? (
        <span
          className={"logo " + mark.icon}
          style={{
            maskImage: "url(/marks/" + mark.icon + ".svg)",
            backgroundColor:
              mark.color === "white" ? "var(--text)" : mark.color,
          }}
        />
      ) : r.owner.avatar_url ? (
        <img
          alt=""
          src={
            r.owner.avatar_url +
            (r.owner.avatar_url.includes("?") ? "&" : "?") +
            "s=80"
          }
          loading="lazy"
        />
      ) : (
        <SymbolIcon
          aria-label={r.archived ? "Archived" : r.fork ? "Fork" : "Repository"}
          style={{
            color: langs[r.language || ""] || "var(--muted)",
            width: "52%",
            height: "52%",
          }}
        />
      )}
    </span>
  );
}
export const stageIcons = [CircleDot, Clock3, CircleDashed, CircleCheck];
export function ago(date: string | number) {
  const mins = Math.floor((Date.now() - new Date(date).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  if (mins < 1440) return Math.floor(mins / 60) + "h ago";
  if (mins < 43200) return Math.floor(mins / 1440) + "d ago";
  if (mins < 525600) return Math.floor(mins / 43200) + "mo ago";
  return Math.floor(mins / 525600) + "y ago";
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function safeUrl(value: string | null) {
  if (!value) return undefined;
  try {
    const u = new URL(value.includes(":") ? value : "https://" + value);
    if (["https:", "http:"].includes(u.protocol)) return u.href;
  } catch {}
}
