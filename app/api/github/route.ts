import { configured, getAuth, stateless, workspaceId } from "@/lib/auth";
import { endpoint, operations } from "@/lib/github";
import { z } from "zod";

// Keep the installation directory small. GitHub also returns unrelated permissions and URLs.
const directory = z.object({
  installations: z.array(
    z.object({
      id: z.number().int().positive(),
      account: z
        .object({ login: z.string().optional(), type: z.string().optional() })
        .nullable(),
      app_slug: z.string().optional(),
      suspended_at: z.string().nullish(),
    }),
  ),
});
const envelope = z.object({
  user: z.string(),
  query: operations,
  etag: z.string().max(256).optional(),
});
const failure = (message: string, status: number) =>
  Response.json({ message }, { status });
export async function POST(req: Request) {
  if (
    !configured() ||
    req.headers.get("origin") !==
      new URL(process.env.BETTER_AUTH_URL!).origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return failure("Connect GitHub to continue.", 403);
  const parsed = envelope.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return failure("Invalid GitHub request.", 400);
  const { user, query, etag } = parsed.data;
  const auth = await getAuth();
  const headers = req.headers;
  const session = await auth.api.getSession({ headers });
  if (!session || workspaceId(session.user) !== user)
    return failure("Session changed. Reload and sign in again.", 401);
  const account = stateless
    ? null
    : (await auth.api.listUserAccounts({ headers })).find(
        (a) => a.providerId === "github",
      );
  if (!stateless && !account) return failure("GitHub account missing.", 401);
  const result = await auth.api
    .getAccessToken({
      headers,
      body: account ? { accountId: account.id } : { useAccountCookie: true },
      returnHeaders: true,
    })
    .catch(() => null);
  if (!result?.response.accessToken)
    return failure("Reconnect GitHub to continue.", 401);
  // A provider refresh rotates the encrypted account cookie. Preserve it even on 304s.
  const response = await forward(query, etag, result.response.accessToken);
  for (const cookie of result.headers.getSetCookie())
    response.headers.append("Set-Cookie", cookie);
  return response;
}
async function forward(
  query: z.infer<typeof operations>,
  etag: string | undefined,
  accessToken: string,
) {
  const write = "data" in query;
  const readme = query.op === "readme";
  const response = await fetch("https://api.github.com" + endpoint(query), {
    method: write ? (query.op === "update" ? "PATCH" : "POST") : "GET",
    headers: {
      Authorization: "Bearer " + accessToken,
      Accept: readme
        ? "application/vnd.github.raw+json"
        : "application/vnd.github+json",
      "User-Agent": "RepoKit",
      "Content-Type": "application/json",
      ...(!write && etag ? { "If-None-Match": etag } : {}),
    },
    body: write ? JSON.stringify(query.data) : undefined,
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(25000),
  }).catch(() => null);
  if (!response)
    return failure("GitHub is unreachable. Try syncing again.", 502);
  if (response.status === 304) return new Response(null, { status: 304 });
  if (!response.ok) {
    if ((readme || query.op === "readmePath") && response.status === 404)
      return Response.json({ data: null });
    const message =
      response.headers.get("x-ratelimit-remaining") === "0"
        ? "Rate limit reached. Try again later."
        : (await response.json().catch(() => null))?.message;
    return failure(message || "GitHub request failed.", response.status);
  }
  let data = readme ? await response.text() : await response.json();
  if (query.op === "readmePath") {
    if (typeof data?.path !== "string")
      return failure("Invalid README metadata.", 502);
    data = data.path;
  } else if (query.op === "installations") {
    const parsed = directory.safeParse(data);
    if (!parsed.success)
      return failure("Invalid installation directory from GitHub.", 502);
    data = parsed.data.installations.flatMap(
      ({ id, account, app_slug, suspended_at }) =>
        account?.login
          ? [
              {
                id,
                login: account.login,
                organization: account.type === "Organization",
                slug: app_slug,
                suspended: !!suspended_at,
              },
            ]
          : [],
    );
  } else if (query.op === "installationRepos") {
    if (!Array.isArray(data.repositories))
      return failure("Invalid repository list from GitHub.", 502);
    data = data.repositories;
  }
  return Response.json(
    {
      data,
      etag: response.headers.get("etag") || undefined,
      more: response.headers.get("link")?.includes('rel="next"'),
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
