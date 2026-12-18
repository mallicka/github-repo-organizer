import { configured, getAuth } from "@/lib/auth";

async function handler(request: Request) {
  const path = new URL(request.url).pathname;
  if (!configured())
    return Response.json(
      { message: "GitHub App is not configured." },
      { status: 503 },
    );
  // Keep account tokens and profile management endpoints server-only.
  if (
    ![
      "/api/auth/sign-in/social",
      "/api/auth/callback/github",
      "/api/auth/sign-out",
      "/api/auth/get-session",
      "/api/auth/error",
    ].includes(path)
  )
    return new Response(null, { status: 404 });
  return (await getAuth()).handler(request);
}
export { handler as GET, handler as POST };
