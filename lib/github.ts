import { z } from "zod";

const labels = z.array(z.string().min(1).max(50)).max(100);
export const changes = z
  .object({
    title: z.string().trim().min(1).max(256).optional(),
    body: z.string().max(65536).optional(),
    labels: labels.optional(),
    state: z.enum(["open", "closed"]).optional(),
  })
  .strict();
const base = z.object({
  repo: z
    .string()
    .regex(/^[a-zA-Z0-9-]+\/[a-zA-Z0-9_.-]+$/)
    .refine((s) => !/^\.{1,2}$/.test(s.split("/")[1])),
});
const number = z.number().int().positive();
const pagination = { page: number.default(1) };
export const operations = z.discriminatedUnion("op", [
  z.object({ op: z.literal("repos"), ...pagination }),
  z.object({ op: z.literal("installations"), ...pagination }),
  z.object({
    op: z.literal("installationRepos"),
    installation: number,
    ...pagination,
  }),
  base.extend({
    op: z.literal("issues"),
    ...pagination,
    since: z.iso.datetime().optional(),
  }),
  base.extend({ op: z.literal("readme") }),
  base.extend({ op: z.literal("readmePath") }),
  base.extend({ op: z.literal("comments"), number, ...pagination }),
  base.extend({
    op: z.literal("create"),
    data: changes.required({ title: true }).omit({ state: true }),
  }),
  base.extend({ op: z.literal("update"), number, data: changes }),
  base.extend({
    op: z.literal("comment"),
    number,
    data: z.object({ body: z.string().trim().min(1).max(65536) }),
  }),
]);
export type Operation = z.input<typeof operations>;
export type Changes = z.infer<typeof changes>;
export function endpoint(input: Operation) {
  const q = operations.parse(input);
  const root = "repo" in q ? "/repos/" + q.repo : "";
  const page = "page" in q ? "per_page=100&page=" + q.page : "";
  const issue = root + "/issues" + ("number" in q ? "/" + q.number : "");
  switch (q.op) {
    case "repos":
      return (
        "/user/repos?affiliation=owner,collaborator&sort=full_name&direction=asc&" +
        page
      );
    case "installations":
      return "/user/installations?" + page;
    case "installationRepos":
      return "/user/installations/" + q.installation + "/repositories?" + page;
    case "readmePath":
    case "readme":
      return root + "/readme";
    case "issues":
      return (
        issue +
        "?state=all&sort=updated&direction=desc&" +
        page +
        (q.since ? "&since=" + encodeURIComponent(q.since) : "")
      );
    case "comments":
      return issue + "/comments?" + page;
    case "comment":
      return issue + "/comments";
    default:
      return issue;
  }
}
