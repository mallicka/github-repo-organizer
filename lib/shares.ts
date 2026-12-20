import { z } from "zod";
import type { Layout, Repo } from "./model";

// Explicit projection: no issue data, profile details, folder IDs, or GitHub
// account fields from the rest of the workspace cross the sharing boundary.
export const sharedRepo = z
  .object({
    id: z.number().int().positive(),
    full_name: z
      .string()
      .max(160)
      .regex(/^[a-z0-9-]+\/[a-z0-9_.-]+$/i)
      .refine((s) => !/^\.{1,2}$/.test(s.split("/")[1])),
    private: z.literal(false),
    visibility: z.literal("public"),
    description: z.string().max(1024).nullable(),
    homepage: z.string().max(2048).nullable(),
    language: z.string().max(100).nullable(),
    topics: z.array(z.string().max(100)).max(30),
    stargazers_count: z.number().int().nonnegative(),
    forks_count: z.number().int().nonnegative(),
    updated_at: z.iso.datetime(),
    pushed_at: z.iso.datetime().nullable(),
    fork: z.boolean(),
    archived: z.boolean(),
    has_issues: z.boolean(),
    default_branch: z.string().min(1).max(255),
    path: z.array(z.string().min(1).max(64)).max(100),
  })
  .strict();
export const maxShareBytes = 2_000_000;
export const shareDraft = z
  .object({
    title: z.string().trim().min(1).max(90),
    list: z.boolean(),
    repos: z
      .array(sharedRepo)
      .min(1)
      .max(5000)
      .refine((items) => new Set(items.map((r) => r.id)).size === items.length),
  })
  .strict();
export type ShareDraft = z.infer<typeof shareDraft>;
export type Snapshot = ShareDraft & { createdAt: string };
export type ShareLink = { slug: string; createdAt: string; label: string };
export const slugPattern = /^[a-z0-9-]{1,40}-[A-Za-z0-9_-]{38}$/;

export function shareRows(repos: Repo[], layout: Layout, root?: string | null) {
  const folders = new Map(layout.folders.map((f) => [f.id, f]));
  const rows: ShareDraft["repos"] = [];
  for (const repo of repos) {
    if (repo.private !== false || repo.visibility !== "public") continue;
    const path: string[] = [];
    if (root !== undefined) {
      let folder = folders.get(layout.places[repo.id]);
      while (folder && folder.id !== root) {
        path.unshift(folder.name);
        folder = folder.parent ? folders.get(folder.parent) : undefined;
      }
      if (root && !folder) continue;
    }
    const {
      id,
      full_name,
      description,
      homepage,
      language,
      topics,
      stargazers_count,
      forks_count,
      updated_at,
      pushed_at,
      fork,
      archived,
      has_issues,
      default_branch,
    } = repo;
    rows.push({
      id,
      full_name,
      private: false,
      visibility: "public",
      description,
      homepage,
      language,
      topics,
      stargazers_count,
      forks_count,
      updated_at,
      pushed_at,
      fork,
      archived,
      has_issues,
      default_branch,
      path,
    });
  }
  return rows;
}
