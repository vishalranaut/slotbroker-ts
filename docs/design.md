# Resource control · decision 1

## Goal

Share bursts across hierarchical tenant limits for API operators.

## Decision

Treat tenant limits as a tree of token buckets. Before admitting a request, refill the entire ancestor chain under a monotonic clock and calculate the tightest retry delay. Commit all deductions together. Weighted deficit rounds schedule queued requests and cancellation releases queue space.

## Constraints

One cooperative process and integer time ticks. There is no inter-process consensus. Weights are service quanta, and burst size limits individual request cost.

## Verification

The [test suite](../engine.test.mjs) exercises the public interface. The initial local check took 1306 ms including setup and compilation where applicable. This measures the verification command on one Linux workspace. It does not estimate production throughput.
