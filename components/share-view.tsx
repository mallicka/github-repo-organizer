import { useEffect, useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Eye,
  Link2,
  Link2Off,
  LoaderCircle,
  LockKeyhole,
} from "lucide-react";
import { Button, GitHub, Icon, Modal } from "./ui";
import { shareRows, maxShareBytes, type ShareLink } from "@/lib/shares";
import type { Layout, Repo } from "@/lib/model";

export type ShareSource = {
  repos: Repo[];
  title: string;
  list: boolean;
  layout: Layout;
  root?: string | null;
};
const urlFor = (slug: string) => window.location.origin + "/s/" + slug;
async function manage(account: string, method: string, body?: string) {
  const response = await fetch("/api/shares", {
    method,
    headers: {
      "x-repokit-workspace": account,
      "Content-Type": "application/json",
    },
    body,
    cache: "no-store",
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data)
    throw Error(data?.message || "Could not reach shared links. Try again.");
  return data;
}

export function ShareView({
  source,
  account,
  close,
  connect,
}: {
  source: ShareSource;
  account?: string;
  close: () => void;
  connect: () => void;
}) {
  const [title, setTitle] = useState(source.title.slice(0, 90));
  const [rows] = useState(() =>
    account ? shareRows(source.repos, source.layout, source.root) : [],
  );
  const excluded = source.repos.length - rows.length;
  const [result, setResult] = useState<ShareLink>();
  const [manageOpen, setManageOpen] = useState(false);
  const [links, setLinks] = useState<ShareLink[]>([]);
  const [confirm, setConfirm] = useState<string>();
  const [copied, setCopied] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(""), 2200);
    return () => clearTimeout(timer);
  }, [copied]);
  async function copy(slug: string) {
    setError("");
    try {
      await navigator.clipboard.writeText(urlFor(slug));
      setCopied(slug);
    } catch {
      setError(
        "Copy the link manually from the address field or open it in a new tab.",
      );
    }
  }
  async function run(action: () => Promise<void>) {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setPending(false);
    }
  }
  function create() {
    return run(async () => {
      const body = JSON.stringify({
        title: title.trim(),
        repos: rows,
        list: source.list,
      });
      if (rows.length > 5000 || new Blob([body]).size > maxShareBytes)
        throw Error(
          "This view is too large. Share a smaller folder or filter.",
        );
      const { link } = await manage(account!, "POST", body);
      setResult(link);
    });
  }
  function showLinks() {
    return run(async () => {
      const data = await manage(account!, "GET");
      setLinks(data.links);
      setConfirm(undefined);
      setManageOpen(true);
    });
  }
  function revoke(slug: string) {
    return run(async () => {
      await manage(account!, "DELETE", JSON.stringify({ slug }));
      setLinks((old) => old.filter((link) => link.slug !== slug));
      if (result?.slug === slug) setResult(undefined);
      setConfirm(undefined);
    });
  }
  return (
    <Modal
      title={
        manageOpen ? "Your shared links" : result ? "Link ready" : "Share view"
      }
      close={close}
    >
      <div className="form share-form">
        {!account ? (
          <>
            <p>
              Connect GitHub to create and manage links. Anyone you send a link
              to can open it without an account.
            </p>
            <p className="muted">
              Sign in first, then choose a folder or view in your workspace.
            </p>
            <Button variant="default" onClick={connect}>
              <GitHub />
              Connect GitHub
            </Button>
          </>
        ) : manageOpen ? (
          <>
            <p className="muted">
              Revoking a link prevents anyone from opening it again. Copies
              already downloaded or open are unaffected.
            </p>
            <div className="share-list">
              {!links.length && (
                <p className="muted text-center py-6">
                  You have no active links.
                </p>
              )}
              {links.map((link) => (
                <div className="share-link" key={link.slug}>
                  {confirm === link.slug ? (
                    <>
                      <span className="flex-1 min-w-0 truncate">
                        Revoke “{link.label}”?
                      </span>
                      <Button
                        size="sm"
                        disabled={pending}
                        onClick={() => setConfirm(undefined)}
                      >
                        Keep
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        disabled={pending}
                        onClick={() => revoke(link.slug)}
                      >
                        Revoke
                      </Button>
                    </>
                  ) : (
                    <>
                      <a
                        className="flex-1 min-w-0"
                        href={urlFor(link.slug)}
                        target="_blank"
                        rel="noreferrer"
                      >
                        <strong className="flex gap-2 items-center">
                          <span className="capitalize truncate">
                            {link.label}
                          </span>
                          <ArrowUpRight className="shrink-0" />
                        </strong>
                        <span className="muted text-xs">
                          {new Date(link.createdAt).toLocaleString()}
                        </span>
                      </a>
                      <Icon title="Copy link" onClick={() => copy(link.slug)}>
                        {copied === link.slug ? (
                          <Check className="accent" />
                        ) : (
                          <Copy />
                        )}
                      </Icon>
                      <Icon
                        title="Revoke link"
                        onClick={() => setConfirm(link.slug)}
                      >
                        <Link2Off />
                      </Icon>
                    </>
                  )}
                </div>
              ))}
            </div>
            <footer>
              <Button
                disabled={pending}
                onClick={() => {
                  setManageOpen(false);
                  setError("");
                }}
              >
                Back
              </Button>
            </footer>
          </>
        ) : (
          <>
            {result ? (
              <>
                <div className="share-note">
                  <Check className="accent" />
                  <p>
                    Anyone with this link can view your snapshot without signing
                    in.
                  </p>
                </div>
                <div className="flex gap-2">
                  <input
                    className="field min-w-0"
                    aria-label="Share URL"
                    readOnly
                    value={urlFor(result.slug)}
                    onFocus={(e) => e.target.select()}
                  />
                  <Button variant="default" onClick={() => copy(result.slug)}>
                    {copied === result.slug ? (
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
                <Button asChild>
                  <a
                    href={urlFor(result.slug)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open shared view <ArrowUpRight />
                  </a>
                </Button>
              </>
            ) : (
              <>
                <label>
                  Shared view title
                  <input
                    className="field"
                    maxLength={90}
                    value={title}
                    placeholder="Name this collection"
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <div className="share-note">
                  <Eye />
                  <div>
                    <strong>
                      {rows.length.toLocaleString()} public{" "}
                      {rows.length === 1 ? "repository" : "repositories"} ·
                      Read-only
                    </strong>
                    <p className="muted mt-1">
                      Anyone with the link can view this snapshot without
                      signing in. Later changes won’t update it.
                    </p>
                    {rows.some((r) => r.path.length > 0) && (
                      <p className="muted mt-1">
                        Includes the names of matching subfolders.
                      </p>
                    )}
                  </div>
                </div>
                {excluded > 0 && (
                  <div className="share-note">
                    <LockKeyhole />
                    <p>
                      {excluded} private, internal or unverified{" "}
                      {excluded === 1
                        ? "repository excluded"
                        : "repositories excluded"}
                      . Sync to refresh visibility.
                    </p>
                  </div>
                )}
                {!source.repos.length && (
                  <p className="muted">
                    Choose a view with public repositories to create a link.
                  </p>
                )}
              </>
            )}
            <footer>
              <Button
                className="mr-auto"
                variant="ghost"
                onClick={showLinks}
                disabled={pending}
              >
                Manage links
              </Button>
              {result ? (
                <Button onClick={close}>Done</Button>
              ) : (
                <Button
                  variant="default"
                  disabled={!rows.length || !title.trim() || pending}
                  onClick={create}
                >
                  {pending ? (
                    <LoaderCircle className="animate-spin" />
                  ) : (
                    <Link2 />
                  )}
                  Create link
                </Button>
              )}
            </footer>
          </>
        )}
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  );
}
