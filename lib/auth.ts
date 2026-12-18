import { DatabaseSync } from "node:sqlite";
import { betterAuth } from "better-auth";
import { getMigrations } from "better-auth/db/migration";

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
  const database = new DatabaseSync("auth.sqlite");
  database.exec("PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;");
  const auth = betterAuth({
    database,
    baseURL: process.env.BETTER_AUTH_URL!,
    secret: process.env.BETTER_AUTH_SECRET!,
    account: { encryptOAuthTokens: true, accountLinking: { enabled: false } },
    user: {
      additionalFields: {
        login: { type: "string", required: false },
      },
    },
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID!,
        clientSecret: process.env.GITHUB_CLIENT_SECRET!,
        disableDefaultScope: true,
        scope: ["offline_access"],
        mapProfileToUser: (profile) => ({ login: profile.login }),
      },
    },
  });
  await (await getMigrations(auth.options)).runMigrations();
  return auth;
}
let instance: ReturnType<typeof initialize> | undefined;
export function getAuth() {
  return (instance ??= initialize());
}
