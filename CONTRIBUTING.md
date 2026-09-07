# Contributing

## Setup

```bash
npm install
```

Node >= 20 (see `engines` in package.json and `.nvmrc`).

## Before opening a PR

```bash
npm run lint        # eslint
npm run typecheck   # tsc --noEmit
npm test            # jest + coverage (thresholds in jest.config.js)
npm run build       # dual tsc build → dist/esm + dist/cjs
npm run check:dist  # publint + are-the-types-wrong over the built package
npm run size        # size-limit gzip budget over the built dist entries
```

CI runs the same chain on Node 20/22/24; build and dist/size checks run once
in a dedicated job (Node 24).

## The spec is the contract

`src/ImagePump.spec.ts` mirrors the README "Guarantees" section one-to-one.
When you change observable behavior, update both — a guarantee without a
test (or a test without a documented guarantee) is a bug.

`src/ImagePump.property.spec.ts` complements the scenarios with fast-check:
it replays randomly generated command sequences (subscribe / unsubscribe /
prefetch / dropState / load settle) over a small world and asserts the same
guarantees as invariants — request dedup, the concurrency budget,
no-downgrade delivery, `failed` terminal per `dropState` epoch.

Conventions:

- Specs live next to sources (`src/*.spec.ts`); they are excluded from the
  build but shipped in the npm package next to the sources.
- `createImagePromise.ts` is `istanbul ignore`d: it is a thin wrapper over
  the browser `Image`/`decode()` API and is mocked in specs.
- All comments, commit messages and docs are in English.
- User-facing changes get a CHANGELOG.md entry under `[Unreleased]`.

## Releasing (maintainers)

Releases are cut locally with [np](https://github.com/sindresorhus/np):

```bash
npm login
npx np
```

np bumps the version, runs the full `prepublishOnly` chain (lint →
typecheck → test → build → dist checks), creates and pushes the git tag,
publishes to npm and opens a GitHub Release draft. Copy the CHANGELOG
`[Unreleased]` section into the release draft and start a new
`[Unreleased]` heading afterwards.

npm provenance attestations require a supported CI, so they are not produced
by local releases.
