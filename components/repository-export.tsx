import { useEffect, useMemo, useRef, useState } from "react";
import {
  Download,
  FileJson,
  FileSpreadsheet,
  FileText,
  LoaderCircle,
} from "lucide-react";
import { Button, Modal } from "./ui";
import type { Repo } from "@/lib/model";
import {
  isRestricted,
  repositoryExport,
  resolveReadmes,
  type ExportFormat,
} from "@/lib/repository-export";

const formats = [
  ["json", "JSON", FileJson, "Structured data for agents and scripts"],
  ["csv", "CSV", FileSpreadsheet, "One row per repository for spreadsheets"],
  ["md", "Markdown", FileText, "A readable list with clickable links"],
] as const;

export function RepositoryExport({
  repos,
  title,
  account,
  close,
}: {
  repos: Repo[];
  title: string;
  account: string | null;
  close: () => void;
}) {
  const [format, setFormat] = useState<ExportFormat>("json");
  const [includeRestricted, setIncludeRestricted] = useState(true);
  const [verify, setVerify] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), []);
  const publicRepos = useMemo(
    () => repos.filter((r) => !isRestricted(r)),
    [repos],
  );
  const restricted = repos.length - publicRepos.length;
  const rows = includeRestricted ? repos : publicRepos;
  const count = rows.length;
  const busy = progress !== undefined;
  async function download() {
    if (!count || pending.current) return;
    const ctrl = new AbortController();
    pending.current = ctrl;
    setError("");
    try {
      if (verify) setProgress(0);
      const paths = verify
        ? await resolveReadmes(rows, account, ctrl.signal, setProgress)
        : undefined;
      if (ctrl.signal.aborted) return;
      const file = repositoryExport(rows, title, format, paths);
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([file.text], { type: file.type }));
      a.download = file.filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 30000);
      close();
    } catch (e) {
      if (!ctrl.signal.aborted)
        setError(
          (e as Error).message +
            (verify
              ? " Uncheck direct links to export immediately with README API links."
              : ""),
        );
    } finally {
      pending.current = null;
      setProgress(undefined);
    }
  }
  return (
    <Modal title="Export repositories" close={close}>
      <div className="form export-form">
        <div className="flex gap-3 items-center justify-between">
          <strong className="truncate">{title}</strong>
          <span className="muted shrink-0" aria-live="polite">
            {count.toLocaleString()}{" "}
            {count === 1 ? "repository" : "repositories"}
          </span>
        </div>
        <fieldset disabled={busy} className="grid gap-2">
          <legend className="sr-only">File format</legend>
          {formats.map(([id, label, Icon, description]) => (
            <label key={id} className="export-format">
              <Icon />
              <span>
                <strong>{label}</strong>
                <span className="muted block">{description}</span>
              </span>
              <input
                type="radio"
                name="format"
                value={id}
                aria-label={label}
                checked={format === id}
                onChange={() => setFormat(id)}
              />
            </label>
          ))}
        </fieldset>
        <div className="grid gap-3">
          {!!restricted && (
            <label className="export-option">
              <input
                type="checkbox"
                checked={includeRestricted}
                disabled={busy}
                onChange={(e) => setIncludeRestricted(e.target.checked)}
              />
              <span>
                Include private or internal repositories ({restricted})
                <span className="muted block">
                  Anyone with the file can read their metadata.
                </span>
              </span>
            </label>
          )}
          <label className="export-option">
            <input
              type="checkbox"
              checked={verify}
              disabled={busy}
              onChange={(e) => {
                setVerify(e.target.checked);
                setError("");
              }}
            />
            <span>
              Look up direct raw README links
              <span className="muted block">
                Uses up to one GitHub request per repository. Leave off for
                instant export with README API links.
              </span>
            </span>
          </label>
        </div>
        {error && (
          <p className="red" role="alert">
            {error}
          </p>
        )}
        <footer>
          <Button
            onClick={() => {
              pending.current?.abort();
              close();
            }}
          >
            Cancel
          </Button>
          <Button
            variant="default"
            disabled={!count || busy}
            onClick={download}
          >
            {busy ? (
              <>
                <LoaderCircle className="animate-spin" />
                Checking {progress} / {count}
              </>
            ) : (
              <>
                <Download />
                Download .{format}
              </>
            )}
          </Button>
        </footer>
      </div>
    </Modal>
  );
}
