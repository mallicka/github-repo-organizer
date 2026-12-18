import { betterAuth } from "better-auth";
// Vercel functions share a signing secret, but have no shared local filesystem.
export const stateless = process.env.VERCEL === "1";
export function workspaceId(user: { id: string; githubId?: string | null }) {
  return stateless
    ? user.githubId
      ? "github-" + user.githubId
      : null
    : user.id;
}
async function localDatabase() {
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync("auth.sqlite");
  database.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  return database;
}

export function configured() {
  return Boolean(
    process.env.GITHUB_CLIENT_ID?.startsWith("Iv") &&
    process.env.GITHUB_CLIENT_SECRET &&
    process.env.BETTER_AUTH_URL &&
    process.env.BETTER_AUTH_SECRET,
  );
}
async function initialize() {
  if (!configured()) throw Error("GitHub App configuration missing");
  const database = stateless ? undefined : await localDatabase();
  const optionalString = { type: "string", required: false } as const;
  const additionalFields = { login: optionalString };
  if (stateless) Object.assign(additionalFields, { githubId: optionalString });
  const auth = betterAuth({
    database,
    baseURL: process.env.BETTER_AUTH_URL!,
    secret: process.env.BETTER_AUTH_SECRET!,
    session: stateless
      ? {
          expiresIn: 604800,
          cookieCache: {
            enabled: true,
            strategy: "jwe",
            maxAge: 604800,
            refreshCache: false,
          },
        }
      : undefined,
    account: {
      storeAccountCookie: stateless,
      storeStateStrategy: stateless ? "cookie" : "database",
      encryptOAuthTokens: true,
      accountLinking: { enabled: false },
    },
    user: { additionalFields },
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID!,
        clientSecret: process.env.GITHUB_CLIENT_SECRET!,
        disableDefaultScope: true,
        scope: ["offline_access"],
        mapProfileToUser: (profile) => ({
          login: profile.login,
          ...(stateless ? { githubId: String(profile.id) } : {}),
        }),
      },
    },
  });
  if (database) {
    const { getMigrations } = await import("better-auth/db/migration");
    await (await getMigrations(auth.options)).runMigrations();
  }
  return auth;
}
let instance: ReturnType<typeof initialize> | undefined;
export function getAuth() {
  return (instance ??= initialize());
}
