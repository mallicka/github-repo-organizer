import Dexie, { type Table } from "dexie";
import type { Repo, Ticket, Settings, Reply, Installation } from "./model";

export type Stamp = {
  key: string;
  etag?: string;
  more?: boolean;
  ids?: number[];
  installations?: Installation[];
  time?: number;
  since?: string;
  full?: number;
};
export type PublicPage = {
  profile: number;
  page: number;
  etag?: string;
  more: boolean;
  repos: Repo[];
};
export class Workspace extends Dexie {
  repos!: Table<Repo, number>;
  publicPages!: Table<PublicPage, [number, number]>;
  issues!: Table<Ticket, number>;
  prefs!: Table<Settings, string>;
  stamps!: Table<Stamp, string>;
  documents!: Table<
    { key: string; repo: number; text?: string | null; comments?: Reply[] },
    string
  >;
  constructor(public account: string) {
    super("repokit-" + account);
    this.version(1).stores({
      repos: "id",
      issues: "id,repo",
      prefs: "",
      stamps: "key",
      documents: "key,repo",
    });
    this.version(2).stores({ issues: "id,repo,state" });
    this.version(3)
      .stores({ issues: "id,repo,state,[repo+state]" })
      .upgrade(async (tx) => {
        // Older repository entries omitted GitHub's owner type. Recheck metadata on next load.
        await tx.table("stamps").delete("synced");
      });
    this.version(4)
      .stores({ publicPages: "[profile+page],profile" })
      .upgrade(async (tx) => {
        await tx
          .table("prefs")
          .toCollection()
          .modify((s) => {
            s.profiles ??= [];
          });
      });
    this.version(5)
      .stores({})
      .upgrade(async (tx) => {
        // Old snapshots omitted visibility. Re-fetch just repository metadata,
        // retaining all folder assignments, issue stamps, and cached content.
        const missing = await tx
          .table<Repo>("repos")
          .filter((r) => !r.visibility)
          .first();
        if (!missing) return;
        await tx
          .table("stamps")
          .where("key")
          .startsWith("/user/")
          .filter((s) => s.key.includes("/repos"))
          .modify((s) => {
            delete s.etag;
          });
        await tx.table("stamps").delete("synced");
      });
  }
}
