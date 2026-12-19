type Repository = { id: number };

type Position = {
  index: number;
  id: number;
  nextId?: number;
  fraction: number;
};

// Only keep recent views in this workspace. Scrolling never writes to IndexedDB
// or triggers React state updates.
export class RepositoryScroll {
  private positions = new Map<string, Position>();

  remember(
    key: string,
    repos: Repository[],
    columns: number,
    stride: number,
    top: number,
  ) {
    const index = Math.floor(top / stride) * columns;
    this.positions.delete(key);
    if (top <= 0 || !repos[index]) return;
    this.positions.set(key, {
      index,
      id: repos[index].id,
      nextId: repos[index + 1]?.id,
      fraction: (top % stride) / stride,
    });
    if (this.positions.size > 50)
      this.positions.delete(this.positions.keys().next().value!);
  }

  offset(key: string, repos: Repository[], columns: number, stride: number) {
    const anchor = this.positions.get(key);
    if (!anchor) return 0;

    let index = anchor.index;
    if (repos[index]?.id !== anchor.id) {
      // An updated repo can jump to the top of a date-sorted view. Prefer
      // the adjacent repo if it stayed closer to the original reading position.
      const current = repos.findIndex((r) => r.id === anchor.id);
      const next =
        anchor.nextId === undefined
          ? -1
          : repos.findIndex((r) => r.id === anchor.nextId);
      if (
        next >= 0 &&
        (current < 0 || Math.abs(next - index - 1) < Math.abs(current - index))
      )
        index = current < 0 ? next : Math.max(0, next - 1);
      else if (current >= 0) index = current;
    }
    return Math.round((Math.floor(index / columns) + anchor.fraction) * stride);
  }
}
