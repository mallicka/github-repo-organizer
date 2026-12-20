import { configured, getAuth, workspaceId } from "@/lib/auth";
import { createShare, ownerShares, revokeShare } from "@/lib/share-store";
import { maxShareBytes, shareDraft } from "@/lib/shares";

const reply = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });

async function handler(req: Request) {
  if (!configured())
    return reply({ message: "Connect GitHub to manage shared links." }, 401);
  const writing = req.method !== "GET";
  if (
    writing &&
    (req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL!).origin ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")
  )
    return reply({ message: "Start sharing from RepoKit." }, 403);
  const session = await (
    await getAuth()
  ).api.getSession({ headers: req.headers });
  const owner = session && workspaceId(session.user);
  if (!owner || owner !== req.headers.get("x-repokit-workspace"))
    return reply({ message: "Sign in again to manage shared links." }, 401);
  try {
    if (!writing) return reply({ links: await ownerShares(owner) });
    const limit = req.method === "DELETE" ? 200 : maxShareBytes;
    if (Number(req.headers.get("content-length")) > limit)
      return reply(
        {
          message: "This view is too large. Share a smaller folder or filter.",
        },
        413,
      );
    const bytes = await req.arrayBuffer();
    if (bytes.byteLength > limit)
      return reply(
        {
          message: "This view is too large. Share a smaller folder or filter.",
        },
        413,
      );
    let payload;
    try {
      payload = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return reply({ message: "Invalid request." }, 400);
    }
    if (req.method === "DELETE") {
      if (
        typeof payload?.slug !== "string" ||
        !(await revokeShare(owner, payload.slug))
      )
        return reply({ message: "Link not found." }, 404);
      return reply({ revoked: true });
    }
    const draft = shareDraft.safeParse(payload);
    if (!draft.success)
      return reply(
        {
          message:
            "Use a title and up to 5,000 public repositories. Try syncing before sharing.",
        },
        400,
      );
    if ((await ownerShares(owner)).length >= 100)
      return reply(
        { message: "You have 100 shared links. Revoke one to create another." },
        409,
      );
    return reply({ link: await createShare(owner, draft.data) }, 201);
  } catch {
    return reply(
      { message: "Shared links are unavailable. Try again shortly." },
      503,
    );
  }
}
export { handler as GET, handler as POST, handler as DELETE };
