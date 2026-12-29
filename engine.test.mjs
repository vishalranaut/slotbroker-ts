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
  a.equal(used, 104);
});

test("parent references do not depend on object key order", () => {
  const q = new Broker({ child: l, root: r });
  q.enqueue("child", { id: "ok", cost: 5 });
  a.equal(q.round(0).done[0].id, "ok");
  a.throws(() => new Broker({ child: l }));
  a.throws(() => new Broker({ root: l }));
  const root = { ...r, parent: "child" };
  a.throws(() => new Broker({ root, child: l }));
});
