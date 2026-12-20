export default function NotFound() {
  return (
    <main className="loader text-center p-5">
      <div>
        <img
          src="/icon.svg"
          alt="RepoKit"
          className="mx-auto mb-5"
          width={44}
          height={44}
        />
        <h1>This link is unavailable</h1>
        <p className="muted my-4">
          The link may be incomplete or the owner may have revoked it.
        </p>
        <a className="text-link" href="/">
          Open RepoKit
        </a>
      </div>
    </main>
  );
}
