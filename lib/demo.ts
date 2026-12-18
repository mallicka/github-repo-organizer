import { colors, initial, move, type Repo, type Ticket } from "./model";
import type { Workspace } from "./db";
const samples: [
  string,
  string,
  string,
  number,
  number,
  string,
  string,
  string,
][] = [
  [
    "vercel/next.js",
    "TypeScript",
    "The React framework for building full-stack web applications.",
    134200,
    28900,
    "nextdotjs",
    "white",
    "nextjs.org",
  ],
  [
    "supabase/supabase",
    "TypeScript",
    "An open source Firebase alternative with Postgres, authentication, and storage.",
    84100,
    8200,
    "supabase",
    "#40d39b",
    "supabase.com",
  ],
  [
    "vitejs/vite",
    "TypeScript",
    "Next generation frontend tooling. Fast development server and optimized builds.",
    73400,
    7100,
    "vite",
    "#a881ff",
    "vite.dev",
  ],
  [
    "facebook/react",
    "JavaScript",
    "A JavaScript library for building user interfaces for web and native apps.",
    236500,
    48500,
    "react",
    "#5bdafa",
    "react.dev",
  ],
  [
    "withastro/astro",
    "TypeScript",
    "The web framework for content-driven websites. Fast by default.",
    52100,
    2900,
    "astro",
    "white",
    "astro.build",
  ],
  [
    "tailwindlabs/tailwindcss",
    "CSS",
    "A utility-first CSS framework for rapidly building custom user interfaces.",
    89700,
    4500,
    "tailwindcss",
    "#3bc5ef",
    "tailwindcss.com",
  ],
  [
    "sveltejs/svelte",
    "JavaScript",
    "Cybernetically enhanced web apps. A compiler for declarative UI.",
    82600,
    4400,
    "svelte",
    "#ff5325",
    "svelte.dev",
  ],
  [
    "prisma/prisma",
    "TypeScript",
    "Next-generation Node.js and TypeScript ORM for modern applications.",
    42700,
    1700,
    "prisma",
    "#b59aff",
    "prisma.io",
  ],
  [
    "vuejs/core",
    "TypeScript",
    "The progressive JavaScript framework for building user interfaces.",
    50300,
    8700,
    "vuedotjs",
    "#41bf8d",
    "vuejs.org",
  ],
  [
    "rust-lang/rust",
    "Rust",
    "Empowering everyone to build reliable and efficient software.",
    104500,
    13700,
    "rust",
    "#f4a677",
    "rust-lang.org",
  ],
  [
    "denoland/deno",
    "Rust",
    "A modern runtime for JavaScript and TypeScript.",
    103400,
    5600,
    "deno",
    "white",
    "deno.com",
  ],
  [
    "storybookjs/storybook",
    "TypeScript",
    "Build, test, and document UI components in isolation.",
    87400,
    9500,
    "storybook",
    "#ff4785",
    "storybook.js.org",
  ],
  [
    "nuxt/nuxt",
    "TypeScript",
    "The intuitive Vue framework.",
    56400,
    5500,
    "nuxt",
    "#32d497",
    "nuxt.com",
  ],
  [
    "golang/go",
    "Go",
    "The Go programming language.",
    127000,
    18000,
    "go",
    "#43c6df",
    "go.dev",
  ],
  [
    "fastapi/fastapi",
    "Python",
    "A modern, fast web framework for building APIs with Python.",
    84300,
    7200,
    "fastapi",
    "#30bfac",
    "fastapi.tiangolo.com",
  ],
  [
    "laravel/laravel",
    "PHP",
    "The Laravel application skeleton.",
    81900,
    24000,
    "laravel",
    "#ff6355",
    "laravel.com",
  ],
  [
    "electron/electron",
    "C++",
    "Build cross-platform desktop apps with web technologies.",
    116000,
    16000,
    "electron",
    "#91e8ff",
    "electronjs.org",
  ],
  [
    "grafana/grafana",
    "Go",
    "Observability and data visualization tools.",
    68200,
    12900,
    "grafana",
    "#ff9b36",
    "grafana.com",
  ],
  [
    "redis/redis",
    "C",
    "An in-memory data store for real-time applications.",
    70100,
    24000,
    "redis",
    "#fb6256",
    "redis.io",
  ],
  [
    "neovim/neovim",
    "Vim Script",
    "Vim refactored for maintainability and extensibility.",
    87600,
    6000,
    "neovim",
    "#68bf63",
    "neovim.io",
  ],
  [
    "kubernetes/kubernetes",
    "Go",
    "Production-grade container orchestration.",
    119000,
    42000,
    "kubernetes",
    "#598cfa",
    "kubernetes.io",
  ],
  [
    "eslint/eslint",
    "JavaScript",
    "Find and fix problems in JavaScript code.",
    25300,
    4500,
    "eslint",
    "#a98bfe",
    "eslint.org",
  ],
  [
    "prettier/prettier",
    "JavaScript",
    "Opinionated code formatter.",
    50500,
    4900,
    "prettier",
    "#ebba75",
    "prettier.io",
  ],
  [
    "docker/compose",
    "Go",
    "Define and run multi-container applications.",
    34800,
    5400,
    "docker",
    "#51b4ff",
    "docs.docker.com/compose",
  ],
];
export const marks = new Map(
  samples.map(([name, , , , , icon, color]) => [name, { icon, color }]),
);
const titles = [
  "Fix layout shift during navigation",
  "Add examples for server components",
  "Document database migrations",
  "Improve error messages for invalid config",
  "Support custom aliases",
  "Reduce memory usage in watch mode",
  "Update accessibility guidelines",
  "Fix hydration with nested providers",
  "Add keyboard navigation to tabs",
  "Improve dark mode contrast",
  "Document breaking changes",
  "Add an example with custom fonts",
  "Handle empty class names",
  "Support nested color tokens",
  "Refresh installation guide",
  "Fix duplicate event handlers",
  "Test schema updates",
  "Update release checklist",
  "Add benchmarks for the new renderer",
  "Simplify the quickstart guide",
];
export async function seed(db: Workspace) {
  const now = Date.now();
  const folders = [
    "Frontend",
    "Frameworks",
    "UI & styling",
    "Backend",
    "Dev tools",
    "Infrastructure",
    "Playground",
    "Archive",
  ].map((name, i) => ({
    id: crypto.randomUUID(),
    name,
    parent: null as string | null,
    color: colors[[1, 1, 0, 2, 3, 0, 4, 6][i]],
  }));
  folders[1].parent = folders[2].parent = folders[0].id;
  const places: Record<string, string> = {};
  const repos: Repo[] = samples.map(
    (
      [
        full_name,
        language,
        description,
        stargazers_count,
        forks_count,
        ,
        ,
        domain,
      ],
      i,
    ) => {
      const group = [
        1, 3, 4, 1, 1, 2, 1, 3, 1, 7, 6, 2, 1, 3, 3, 3, 6, 5, 5, 4, 5,
      ][i];
      if (group !== undefined) places[i + 1] = folders[group].id;
      const updated_at = new Date(
        now -
          ([8, 26, 54, 120, 180, 300, 480, 720, 1440][i] || 1440 * (i - 7)) *
            60000,
      ).toISOString();
      return {
        id: i + 1,
        full_name,
        description,
        homepage: "https://" + domain,
        owner: { login: full_name.split("/")[0], type: "Organization" },
        language,
        stargazers_count,
        forks_count,
        updated_at,
        pushed_at: updated_at,
        private: false,
        archived: false,
        fork: false,
        has_issues: true,
        topics: [language.toLowerCase()],
        default_branch: "main",
      };
    },
  );
  const issues = titles.map((title, i) => {
    const t: Ticket = {
      id: i + 1,
      repo: Math.floor(i / 3) + 1,
      number: 418 - i,
      title,
      body:
        "## Summary\n" +
        title +
        ".\n\n- [x] Reproduce with a minimal example\n- [ ] Add regression coverage\n- [ ] Update the documentation",
      labels: [["bug", "enhancement", "documentation", "performance"][i % 4]],
      state: "open",
      author: "alex",
      comments: 0,
      updated_at: new Date(now - 3600000 * (i + 1)).toISOString(),
    };
    return { ...t, ...move(t, [0, 1, 2, 3, 0, 2, 1][i % 7]) };
  });
  await db.transaction(
    "rw",
    db.repos,
    db.issues,
    db.prefs,
    db.stamps,
    async () => {
      if (await db.prefs.get("settings")) {
        if (!(await db.stamps.get("demo-owners"))) {
          await db.repos.toCollection().modify((repo) => {
            repo.owner.type = "Organization";
          });
          await db.stamps.put({ key: "demo-owners" });
        }
        return;
      }
      await db.stamps.put({ key: "demo-owners" });
      await db.repos.bulkPut(repos);
      await db.issues.bulkPut(issues);
      await db.prefs.put(
        { ...initial, folders, places, favorites: [1, 3, 4, 8, 12] },
        "settings",
      );
      await db.stamps.put({ key: "synced", time: now });
    },
  );
}
