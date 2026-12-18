import "@fontsource-variable/inter/index.css";
import "./globals.css";
export const metadata = {
  title: "RepoKit • GitHub workspace",
  description:
    "Organize GitHub repositories and manage issues in a local-first workspace.",
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
