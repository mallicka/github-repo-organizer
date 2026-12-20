import { createHash, randomBytes } from "node:crypto";
import {
  mkdir,
  readFile,
  readdir,
  stat,
  unlink,
  writeFile,
} from "node:fs/promises";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { put, get, list, del } from "@vercel/blob";
import {
  maxShareBytes,
  slugPattern,
  type ShareDraft,
  type ShareLink,
  type Snapshot,
} from "./shares";

const base = "shares/v1/";
const local = () =>
  !process.env.VERCEL &&
  !process.env.BLOB_READ_WRITE_TOKEN &&
  !process.env.BLOB_STORE_ID;
const file = (name: string) => join(process.cwd(), ".repokit-shares", name);

// The namespace permits one prefix listing per owner. Authentication, never
// the slug itself, determines which prefix an owner can list or revoke.
function namespace(owner: string) {
  return createHash("sha256")
    .update("repokit/share/" + owner)
    .digest("base64url")
    .slice(0, 16);
}
function key(slug: string) {
  return base + slug.slice(-38, -22) + "/" + slug + ".bin";
}
function summary(slug: string, createdAt: Date): ShareLink {
  return {
    slug,
    createdAt: createdAt.toISOString(),
    label: slug.slice(0, -39).replaceAll("-", " "),
  };
}
export async function ownerShares(owner: string) {
  const prefix = base + namespace(owner) + "/";
  let links: ShareLink[];
  if (local()) {
    const files = await readdir(file(prefix)).catch(
      (e: NodeJS.ErrnoException) => {
        if (e.code === "ENOENT") return [];
        throw e;
      },
    );
    links = await Promise.all(
      files
        .filter((f) => f.endsWith(".bin"))
        .map(async (f) =>
          summary(f.slice(0, -4), (await stat(file(prefix + f))).mtime),
        ),
    );
  } else {
    const result = await list({ prefix, limit: 1000 });
    links = result.blobs.map((b) =>
      summary(b.pathname.slice(prefix.length, -4), b.uploadedAt),
    );
  }
  return links.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function createShare(owner: string, draft: ShareDraft) {
  const label =
    draft.title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 40)
      .replace(/^-|-$/g, "") || "repos";
  const slug =
    label + "-" + namespace(owner) + randomBytes(16).toString("base64url");
  const now = new Date();
  const snapshot: Snapshot = { ...draft, createdAt: now.toISOString() };
  const body = gzipSync(JSON.stringify(snapshot));
  const name = key(slug);
  if (local()) {
    await mkdir(file(base + namespace(owner)), { recursive: true });
    await writeFile(file(name), body, { flag: "wx", mode: 0o600 });
  } else {
    await put(name, body, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: false,
      contentType: "application/octet-stream",
    });
  }
  return summary(slug, now);
}
export async function readShare(slug: string): Promise<Snapshot | null> {
  if (!slugPattern.test(slug)) return null;
  const name = key(slug);
  let data: Buffer;
  if (local()) {
    try {
      data = await readFile(file(name));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  } else {
    const result = await get(name, { access: "private", useCache: false });
    if (!result || result.statusCode !== 200) return null;
    data = Buffer.from(await new Response(result.stream).arrayBuffer());
  }
  return JSON.parse(
    gunzipSync(data, { maxOutputLength: maxShareBytes + 1024 }).toString(
      "utf8",
    ),
  );
}
export async function revokeShare(owner: string, slug: string) {
  if (!slugPattern.test(slug) || slug.slice(-38, -22) !== namespace(owner))
    return false;
  if (local()) {
    await unlink(file(key(slug))).catch((e: NodeJS.ErrnoException) => {
      if (e.code !== "ENOENT") throw e;
    });
  } else await del(key(slug));
  return true;
}
