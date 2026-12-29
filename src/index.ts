type Limit = { parent?: string; burst: number; rate: number; weight: number };
type Job = { id: string; cost: number };
export class Broker {
  private state = new Map<
    string,
    Limit & { last: number; tokens: number; q: Job[]; credit: number }
  >();
  private clock = 0;
  private turn = 0;
  constructor(config: Record<string, Limit>) {
    for (const [id, l] of Object.entries(config)) {
      if (
        !id ||
        [l.burst, l.rate, l.weight].some(
          (x) => !Number.isSafeInteger(x) || x <= 0 || x > 1e8,
        )
      )
        throw Error("invalid hierarchy");
      this.state.set(id, { ...l, last: 0, tokens: l.burst, q: [], credit: 0 });
    }
    // Resolve parent references only after registering all buckets.
    const resolved = new Set<string>();
    for (const id of this.state.keys()) {
      const path = new Set<string>();
      let current: string | undefined = id;
      while (current !== undefined && !resolved.has(current)) {
        const bucket = this.state.get(current);
        if (!bucket || path.has(current)) throw Error("invalid hierarchy");
        path.add(current);
        current = bucket.parent;
      }
      for (const name of path) resolved.add(name);
    }
  }
  private chain(id: string) {
    const out = [];
    while (id) {
      const b = this.state.get(id);
      if (!b) throw Error("unknown bucket");
      out.push(b);
      id = b.parent ?? "";
    }
    if (!out.length) throw Error("empty path");
    return out;
  }
  enqueue(tenant: string, job: Job) {
    const all = this.chain(tenant);
    if (
      !Number.isSafeInteger(job.cost) ||
      job.cost < 1 ||
      all.some((b) => b.burst < job.cost) ||
      all[0].q.length >= 1024 ||
      all[0].q.some((j) => j.id === job.id)
    )
      throw Error("invalid job");
    all[0].q.push({ ...job });
  }
  cancel(id: string, key: string) {
    const b = this.chain(id)[0];
    b.q = b.q.filter((j) => j.id !== key);
    if (!b.q.length) b.credit = 0;
  }
  round(now: number) {
    if (!Number.isSafeInteger(now) || now < this.clock)
      throw Error("clock regression");
    this.clock = now;
    const done: Job[] = [],
      names = [...this.state.keys()];
    let retry = Infinity;
    for (let i = 0; i < names.length; i++) {
      const path = this.chain(names[(i + this.turn) % names.length]);
      const b = path[0];
      b.credit = Math.min(b.burst, b.credit + b.weight);
      for (const state of path) {
        state.tokens = Math.min(
          state.burst,
          state.tokens + (now - state.last) * state.rate,
        );
        state.last = now;
      }
      while (b.q.length && b.q[0].cost <= b.credit) {
        const job = b.q[0];
        const delay = Math.max(
          ...path.map((s) => Math.ceil((job.cost - s.tokens) / s.rate)),
        );
        if (delay > 0) {
          retry = Math.min(retry, delay);
          break;
        }
        for (const s of path) s.tokens -= job.cost;
        b.credit -= job.cost;
        done.push(b.q.shift()!);
      }
      if (!b.q.length) b.credit = 0;
    }
    this.turn++;
    return { done, retry: Number.isFinite(retry) ? retry : null };
  }
}
