# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.1.1] - 2026-12-01

### Fixed

- CJS declarations resolve for NodeNext consumers again: renaming `.d.ts` to
  `.d.cts` now also rewrites the relative specifiers to `.cjs`. A `./x.js`
  specifier resolves to `./x.d.ts`, which the rename had just removed, so
  NodeNext fell back to the untyped `.js` module and every exported symbol
  silently became `any`.
- `getAnyLoaded` no longer treats width `0` as "no width" — the check is an
  explicit `width === undefined` now.

### Added

- A property-based spec (`fast-check`): randomly generated command sequences
  must keep every documented guarantee — dedup, the concurrency budget,
  no-downgrade delivery and the terminality of `failed`.
- A gzip size budget for both dist entries (`size-limit`, `npm run size`,
  enforced in CI); the README states the actual figure.

### Changed

- Dev-dependencies: `eslint` 10, `@eslint/js` 10, `eslint-plugin-unicorn` 74,
  `typescript-eslint` 8.70 — new unicorn rules that fit are applied
  (`Number.isSafeInteger`, `await` over `.then()` chains), the ones fighting
  established idioms (`key in state` membership, the public `onlyLoaded`
  parameter, the class field placement) are turned off with comments.
  `typescript` stays pinned to `~5.9` and `@types/node` to the 24.x line.
- CI: build and dist checks moved from the Node matrix into a dedicated job,
  GitHub Actions are pinned to the current major (`@v7`), and the coverage
  artifact is uploaded once (from the Node 24 leg).

## [0.1.0] - 2026-09-06

### Fixed

- A throwing subscriber callback no longer jams the pump: the load path
  releases its slot in a `finally` block and every consumer callback
  (`callback`, `onFailure`, and the synchronous `immediate` delivery) is
  isolated, so one broken subscriber cannot stall the queue or permanently
  shrink the concurrency budget.
- `dropState` no longer leaves a latent `TypeError` behind: subscriptions of
  the dropped image are removed together with its state, and a queued or
  in-flight load of a dropped image finishes silently instead of
  dereferencing missing state.
- A rejected loader (e.g. a custom one) is treated as a failed load instead
  of an unhandled rejection that holds a pump slot forever.

### Changed

- `dropState(image)` semantics are now defined: the image's state and live
  subscriptions are dropped, in-flight loads finish silently, and stale
  unsubscribe functions become no-ops.
- Pending slots that lose their last subscriber are garbage-collected
  (previously they leaked forever). Loaded slots stay as a cache; failed
  slots stay to keep `failed` terminal for re-subscribes.
- `EImagePumpSourceStatus` is a const object + string-literal union instead
  of a numeric enum: `state` snapshots now hold string statuses and no
  runtime enum object is shipped.
- `pump.state`, `pump.subscriptions` and `pump.activePumps` are read-only
  getter views over private internals.
- Source imports carry explicit `.js` specifiers, so the ESM build no longer
  needs post-build regex patching (`scripts/prepare-dist.js` got simpler).
- The npm package ships `src/` (specs included), making the published
  declaration maps resolve to real sources.

### Added

- `subscribe` options: `immediate` (deliver the best already-known source
  synchronously at subscribe time) and `onFailure` (failure notifications
  under the same no-downgrade rules as success).
- `prefetch(image, width)` — warm the cache without keeping a subscription.
- `loadTimeoutMs` option — a stall kill-switch that fails a load after a
  timeout instead of holding a pump slot forever (`0`, off, by default).
- Dev-mode validation: non-empty ascending `widths`, positive-integer
  `maxActivePumps`, and widths passed to `subscribe`/`getAnyLoaded` must be
  part of the ladder.
- CI uploads coverage artifacts; coverage now also produces `lcov`/`html`
  reports.
- CHANGELOG.md and CONTRIBUTING.md.
