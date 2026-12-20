# RepoKit

A local-first GitHub repository and issue dashboard built with Next.js 16, TypeScript, Better Auth, Dexie, Tailwind CSS, Radix UI, and dnd-kit.

## Run locally

Use Node.js 24 or newer with npm. The server uses Node's built-in SQLite driver.

```sh
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). The signed-out demo uses illustrative data and saves edits in a separate browser database. Its issues and README samples are synthetic. No GitHub writes occur in the demo.

### Connect GitHub

If this checkout already has OpenEnv credentials, start it with the following command.

```sh
openenv exec .env.local -- npm run dev
```

For a fresh setup, install [OpenEnv](https://github.com/aadilmallick/openenv-cli) and run `npm run setup:github` in a private terminal. The script initializes the local encrypted vault if necessary, generates the Better Auth secret, and accepts both GitHub credentials through hidden prompts.

1. [Register a GitHub App](https://github.com/settings/apps/new) with homepage `http://localhost:3000` and callback `http://localhost:3000/api/auth/callback/github`. Disable webhooks and leave **Request user authorization during installation** off. Start login from RepoKit so Better Auth can validate OAuth state.
2. Set **Contents** to read-only, **Issues** to read and write, and **Email addresses** to read-only for the account. Metadata read access is included by GitHub. Leave other permissions off.
3. Install the app on your account and on any organizations you want included. Choose all repositories or a specific selection. Organization approval may be required.
4. Supply the **Client ID** and **Client secret** to the prompts. Use the OAuth client ID beginning with Iv. Keep both values out of chat, command arguments and source control.
5. Start or restart using OpenEnv above. Choose **Connect GitHub** at the bottom of the sidebar. On mobile, open the sidebar first.

GitHub enforces the intersection of [the app's installation permissions and your account permissions](https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app). RepoKit uses GitHub App OAuth with PKCE and expiring tokens. Better Auth reads the email address for account identification. The browser receives a session cookie. Local development stores encrypted OAuth tokens and auth records in SQLite. Vercel uses encrypted, HTTP-only cookies as described below. The application gateway only supports installation discovery, repository metadata, README, issue and comment operations.

## Work across GitHub organizations

Choose **All accounts** in the top bar to search and select one or more organizations. You can also choose **Personal** for individually owned repositories or **Organizations** for all organization-owned repositories. The selection follows you between folders, pins, repository views, the issue list, the board and the new issue form. **Reset** returns to all accounts. Switching filters works on the local cache. **Smart organize → Organization** groups the selected accounts’ unorganized repositories into folders.

RepoKit discovers [GitHub App installations](https://docs.github.com/en/rest/apps/installations#list-app-installations-accessible-to-the-user-access-token) and checks each active organization for repositories available to both the user and the installation. Personal and collaborator repositories are merged by GitHub repository ID. Each page has a separate cache validator. Removing access removes the corresponding cached repositories, issues and documents on sync.

If an organization is missing, open **All accounts → Add organization** and choose the organization on GitHub. An owner may have to approve the request or add repositories to the installation. If no installation is visible yet, install the app from its GitHub page first. Return to RepoKit and choose **Refresh access**.

## Save public GitHub profiles

Under **Saved profiles**, choose **Add profile** or the search icon. Enter a GitHub username, choose the person, and pick a grouping before saving. The username becomes a top-level folder. Group by language, topic, name prefix, or fork status, or start without subfolders. Use **Smart organize** again to file new repositories or regroup the collection.

RepoKit uses GitHub’s public [user search](https://docs.github.com/en/rest/search/search#search-users) and [repository listing](https://docs.github.com/en/rest/repos/repos#list-repositories-for-a-user) directly from your browser without credentials. No extra app permissions are needed. These profiles are read-only, include public forks, and stay separate from your workspace and issue board. Public API rate limits apply.

Opening a saved profile shows its local copy and refreshes it if at least an hour has passed. The refresh button checks immediately. RepoKit reuses unchanged pages and keeps your manual folder assignments. Exported settings include profile links, pins and folders. Repository data downloads again when you open an imported profile on another device. The demo and signed-in workspace have separate saved profiles.

## Use the workspace

- Drag one or more repositories to a folder. Use Cmd/Ctrl-click or **… → Select** for multi-select. The **Move** menu works on touch screens. Folder counts include descendants. Removing a folder returns its contents to Unorganized.
- Use **Smart organize** to preview groups based on local metadata. Only unorganized repositories move. Pins and folders stay private to this workspace.
- Open **Issues** to search all accessible repositories, filter by folder, label, state or repository, and switch between the list and board. Pull requests are excluded.
- Drag between columns or click the status icon. In progress uses `status:in-progress` and In review uses `status:review`. Open and Closed clear those workflow labels. Unrelated labels are retained. GitHub may restrict label changes by repository role. A rejected edit rolls back to the prior cached state.
- Press **C** to create an issue, **Cmd/Ctrl-K** or **/** to search, and **?** to see shortcuts.
- **Settings → Export settings** downloads versioned JSON containing the folder hierarchy, repository IDs, pins and display preferences. Import validates the structure and asks before replacing the current organization. Use a backup when moving browsers. A settings backup excludes auth and cached content.

## Export a repository view

Choose **Export** in the repository toolbar (the download icon on narrow screens). Choose JSON for an agent, CSV for a spreadsheet or Markdown for a readable directory. Exports include all matching repositories in the current order, including nested folders and results outside the viewport. Search, filters, account scope and saved profiles are respected. The **Include private or internal repositories** option appears when relevant. Clear it before sharing publicly. Metadata in a downloaded file is readable by anyone who has it.

The default download uses cached data. Each entry links to GitHub’s [README endpoint](https://docs.github.com/en/rest/repos/contents#get-a-repository-readme). For raw content, send the header `Accept: application/vnd.github.raw+json`. Enable **Look up direct raw README links** for exact file names, including nested READMEs. This can use one GitHub request per repository and is subject to rate limits. A missing README has no direct link. Links never include GitHub access tokens. Private content requires the recipient’s own GitHub access.

## Share a repository view

1. Sign in with GitHub. Open a folder, saved profile, pinned list or other repository view and set the search, filters and ordering.
2. Click **Share** (the share icon on narrow screens). Edit the title, check the public repository count and choose **Create link**. Copy the link or open the preview.
3. Use **Share → Manage links** from any repository view to find links created by your account, copy them again or revoke them.

Anyone with the URL can open the read-only snapshot without an account. A link can be forwarded. Readers can search, change layout, filter included subfolders and open current public READMEs from GitHub. Each link records the result set and order at creation. Sharing a folder or a saved profile also includes its matching relative subfolder names. The page requests no search indexing.

Only repositories marked public in the local cache are eligible. Sync before publishing if access has changed. The snapshot includes repository metadata, the chosen title and applicable subfolder names. Issue bodies, README contents, account credentials and the rest of the workspace stay out of it. Later edits, visibility changes on GitHub and deleting a local folder do not change the snapshot. Revoke old links to stop new reads. Already opened or saved copies remain with the recipient.

### Share storage

RepoKit stores one gzip-compressed JSON object per link in a [private Vercel Blob store](https://vercel.com/docs/vercel-blob/private-storage). The application reads objects by slug without a CDN cache so revoked links stop working. A prefix scoped to the signed-in workspace supports listing and revocation across devices. Limits are 100 active links per account, 5,000 repositories and 2 MB of uncompressed request data per snapshot. Storage, operations and transfer are subject to [Vercel Blob pricing](https://vercel.com/docs/vercel-blob/usage-and-pricing).

Production uses the private `repokit-shares` store connected to the production environment. Its credential is managed by Vercel with a backup in the encrypted OpenEnv production vault. No extra GitHub permissions are required. Local development without Blob credentials stores shares under the ignored `.repokit-shares/` directory. Those links work only on that server. Never expose Blob credentials to browser code.

## Storage and sync

Each Better Auth user gets a separate IndexedDB database on the current browser origin. The repository grid and list render all matches below 80 repositories. At 80 or more they render the visible rows plus three extra rows on either side. RepoKit remembers your place in up to 50 recent views while the dashboard is open, including folders, saved profiles, searches and filters. Switching between grid and list keeps the same repository in view. The dashboard reads an indexed issue count. Repository details and the global board load issue bodies as needed. Markdown uses GFM and sanitization. Relative links and images resolve against the repository's default branch. External images can make network requests.

While the tab is visible and online, sync checks run at most once every five minutes after a successful pass. Repository pages use ETags. Each issue-enabled repository has its own update cursor, overlapping one second to catch timestamp ties. Three workers fetch pages. The first sync, weekly reconciliation and **Force sync** scan full issue history and can take time or reach GitHub rate limits on large accounts. README and comment requests are on demand. A failed network write is not queued for offline delivery.

Signing out keeps browser data for the next visit. On a shared device, export settings and clear this site's browser data when finished. Protect the local OpenEnv key and SQLite files. Local SQLite mode needs a persistent Node host with a writable filesystem.

## Vercel production

[RepoKit](https://repokit-six.vercel.app) uses the Vercel project `abdul-mallicks-projects/repokit`. Add `https://repokit-six.vercel.app/api/auth/callback/github` to the GitHub App's callback URLs alongside the localhost URL. Always sign in from the production domain. The browser stores IndexedDB data separately for each origin. Export your local folder settings and import them in production to carry them over.

On Vercel, Better Auth uses encrypted session and account cookies with a seven-day lifetime. The server uses the GitHub account ID to find the same local workspace after a fresh sign-in. There is no shared SQLite file on Vercel. GitHub credentials and a separate production signing key are stored as production-only Vercel Secrets. The canonical URL is configured as `BETTER_AUTH_URL`. The corresponding local production vault is `.env.production` in OpenEnv.

Run `VERCEL=1 node --import tsx --test tests/auth.test.ts` to exercise the serverless OAuth callback and API gateway with a simulated provider. Before a future CLI release, verify the project with `vercel project inspect --non-interactive`, then deploy with `vercel deploy --prod`. Avoid downloading plaintext environment variables into the encrypted checkout.

## Verification

```sh
npm test
npm run typecheck
npm run build
openenv exec .env.local -- npm start
```

The tests use a temporary auth database, simulated GitHub responses and an in-memory IndexedDB implementation. They require no live credentials. The demo and GitHub marks come from [Simple Icons](https://simpleicons.org/). Trademarks belong to their respective owners.
