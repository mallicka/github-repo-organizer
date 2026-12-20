import { notFound } from "next/navigation";
import { connection } from "next/server";
import { readShare } from "@/lib/share-store";
import SharedView from "@/components/shared-view";

export const metadata = {
  title: "Shared repositories · RepoKit",
  description: "Browse a read-only collection of public GitHub repositories.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
} as const;

export default async function SharedPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  await connection();
  const { slug } = await params;
  const snapshot = await readShare(slug);
  if (!snapshot) notFound();
  return <SharedView data={snapshot} />;
}
