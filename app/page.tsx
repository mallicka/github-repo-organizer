import { headers } from "next/headers";
import { configured, getAuth } from "@/lib/auth";
import Dashboard from "@/components/dashboard";
export default async function Page() {
  const h = await headers();
  const enabled = configured();
  const session = enabled
    ? await (await getAuth()).api.getSession({ headers: h })
    : null;
  const user = session?.user;
  return (
    <Dashboard
      key={user?.id ?? "demo"}
      enabled={enabled}
      user={
        user
          ? {
              id: user.id,
              name: user.name,
              login: user.login || user.name,
              image: user.image,
            }
          : null
      }
    />
  );
}
