# slotbroker-ts

Share bursts across hierarchical tenant limits.

Treat tenant limits as a tree of token buckets. Before admitting a request, refill the entire ancestor chain under a monotonic clock and calculate the tightest retry delay. Commit all deductions together. Weighted deficit rounds schedule queued requests and cancellation releases queue space.

## Run the checks

Use Node.js 24.12 or newer and npm. From the repository root run the same checks as CI.

```sh
bash verify.sh
```

## Executable example

[Source](src/index.ts) · [Full test suite](engine.test.mjs) · [Design decision](docs/design.md)

The excerpt below comes from the test suite.

```typescript
import { test } from "node:test";
import a from "node:assert/strict";
import { Broker } from "./src/index.ts";
const r = { burst: 5, rate: 1, weight: 5 },
  l = { ...r, parent: "root" };
test("shared capacity, retry, cancellation and rotating priority", () => {
  const q = new Broker({ root: r, x: l, y: l });
  for (const t of ["x", "y"]) q.enqueue(t, { id: t, cost: 5 });
  const result = q.round(0);
  a.equal(result.retry, 5);
  a.equal(result.done[0].id, "x");
  a.equal(q.round(4).done.length, 0);
  a.equal(q.round(5).done[0].id, "y");
  q.enqueue("y", { id: "z", cost: 2 });
  q.cancel("y", "z");
  a.equal(q.round(10).done.length, 0);
  a.throws(() => q.round(9));
});
test("root credit is conserved under sustained demand", () => {
  let used = 0;
  const q = new Broker({ root: r, x: l, y: l });
  for (let i = 0; i < 100; i++) {
    for (const t of ["x", "y"]) q.enqueue(t, { id: t + i, cost: 2 });
    used += q.round(i).done.length * 2;
    a.ok(used <= 5 + i);
  }
```

## Limits

One cooperative process and integer time ticks. There is no inter-process consensus. Weights are service quanta, and burst size limits individual request cost.

## Further work

Replicate leases. See [contribution notes](CONTRIBUTING.md) and [license](LICENSE).
