import assert from "node:assert/strict";
import test from "node:test";
import { RepositoryScroll } from "../lib/repository-scroll";

const repos = Array.from({ length: 1600 }, (_, id) => ({ id }));
const top = 664 * 89 + 43;

test("scroll position follows the same repository across list and grid layouts", () => {
  const scroll = new RepositoryScroll();
  scroll.remember("all", repos, 1, 89, top);
  assert.equal(
    scroll.offset(
      "all",
      repos.map((r) => ({ ...r })),
      1,
      89,
    ),
    top,
  );
  assert.equal(scroll.offset("all", repos, 3, 206), 221 * 206 + 100);
  assert.equal(scroll.offset("all", repos, 1, 117), 664 * 117 + 57);
  assert.equal(scroll.offset("all", repos, 1, 89), top);
});

test("sync additions, deletions, and date reordering preserve the reading position", () => {
  const scroll = new RepositoryScroll();
  scroll.remember("all", repos, 1, 89, top);
  assert.equal(scroll.offset("all", [{ id: 9999 }, ...repos], 1, 89), top + 89);
  assert.equal(scroll.offset("all", repos.slice(2), 1, 89), top - 178);
  const removed = repos.filter((r) => r.id !== 664);
  assert.equal(scroll.offset("all", removed, 1, 89), top);
  assert.equal(scroll.offset("all", [repos[664], ...removed], 1, 89), top);
});

test("each view has independent scroll memory across virtual and normal sizes", () => {
  const scroll = new RepositoryScroll();
  scroll.remember("all", repos, 1, 89, top);
  assert.equal(scroll.offset("folder", repos, 1, 89), 0);
  scroll.remember("folder", repos.slice(0, 79), 3, 206, 837);
  assert.equal(scroll.offset("all", repos, 1, 89), top);
  assert.equal(scroll.offset("folder", repos.slice(0, 80), 3, 206), 837);
  scroll.remember("all", repos, 1, 89, 0);
  assert.equal(scroll.offset("all", repos, 1, 89), 0);
  assert.equal(scroll.offset("folder", repos.slice(0, 79), 3, 206), 837);
});
