# Releases

Releasing is a **maintainer action**: bump the version in a reviewed change, then push a matching `vX.Y.Z` tag on the default branch's history. The `Publish to npm` workflow (`.github/workflows/publish.yml`) validates the tag and version, builds one tarball, checks it in isolated consumers, records its SHA-512, and only then publishes. Local machines do **not** publish directly.

Adapted from the release runbook of `joknoll/astro-loader-sveltia-cms`. The registry publishing command runs in GitHub Actions with npm Trusted Publishing (OIDC), so no npm token is stored in the repository.

## One-time setup

1. In npmjs.com, configure **Trusted Publishing** for the package `astro-sveltia-pages`, pointing at this repository's `publish.yml` workflow. The `publish` job requests `id-token: write` and publishes with `--provenance`.
2. Ensure the tag pattern `v[0-9]+.[0-9]+.[0-9]+` is allowed to trigger workflows, and that `publish.yml` has `contents: read` (build job) and `id-token: write` (publish job).

## Version bump contract

`package.json` version, `I18N_TEMPLATE_VERSION` in `src/i18n-template-check.ts`, and the three committed i18n snapshot stamps must move together:

- `package.json` → `"version": "X.Y.Z"`
- `src/i18n-template-check.ts` → `I18N_TEMPLATE_VERSION = "X.Y.Z"`
- `.github/workflows/i18n-translate.yml`, `i18n/glossary.md`, `scripts/remap-translations.sh` → stamped `vX.Y.Z`

The reliable way to regenerate the snapshots is the CLI itself, after rebuilding:

```sh
pnpm run build
node dist/cli.mjs init:i18n --config example/astro.config.mjs --content-root example/src/content --no-backup
node dist/cli.mjs init:i18n --check   # must pass before tagging
```

This is the exact gate that failed in 0.6.6: the version constants were bumped but the three committed templates were left at the old stamp. `init:i18n --check` compares the stamp against `I18N_TEMPLATE_VERSION` and fails CI when they drift. **Always run it before tagging.**

Then update `CHANGELOG.md` / `CHANGELOG.zh-CN.md` and run the full local gate:

```sh
pnpm run check && pnpm test -- --run && pnpm run check:templates && pnpm run build
node dist/cli.mjs init:i18n --check
```

## Dry run (no credentials, no publish)

Dispatch the **Publish to npm** workflow manually with the `publish` flag **off**. The `build` job runs the full verification and the packed-consumer matrix but skips the `publish` job. This proves the tagged commit builds and is installable without touching the registry. The tag-verification step is skipped in dry run because `workflow_dispatch` has no git tag.

## Tagged release

Push the tag from the default branch's history:

```sh
git tag -a vX.Y.Z -m "vX.Y.Z"
git push origin vX.Y.Z
```

The build job verifies:

- `GITHUB_REF_NAME == "v$(package.json version)"` (tag matches package version)
- `git merge-base --is-ancestor HEAD origin/$DEFAULT_BRANCH` (tag is on the default branch)
- `check`, tests, template sync gate, build, `init:i18n --check`, and the example build
- the packed tarball in isolated npm / pnpm consumers at the Astro peer floor and workspace version

It then stores `astro-sveltia-pages.tgz` and its `.sha512` as a workflow artifact retained for 90 days, named by `GITHUB_RUN_ATTEMPT` so a failed publish can be retried by re-running only the failed job against the **same** bytes.

## How publishing works and how to recover

The publish job downloads (does not rebuild) the verified artifact and:

1. Checks the local SHA-512.
2. Runs `check-npm-release.mjs preflight` to detect whether this exact tarball is already published — this makes the job idempotent and lets a "command failed but registry accepted the upload" case recover.
3. Publishes with `vp pm publish --access public --provenance --no-git-checks` under a timeout. A publish-command failure is recorded but not treated as final (`continue-on-error`).
4. Runs `check-npm-release.mjs verify`, which compares both npm's recorded integrity **and the bytes downloaded from the tarball URL** against the local archive (with a cache-busting query string and a 5-minute polling window).
5. If the command failed but npm is serving the exact checked bytes, a warning is emitted and the release stands. If the bytes differ, the job fails — do **not** republish over a mismatched release; investigate.

Re-run **failed jobs only**, not all jobs, to reuse the retained artifact from the same run.

## Confirm publication

A successful command is not proof that npm serves the release. Download the tarball and checksum retained by the **tagged** workflow run (not a dry run or a local rebuild), then from the repository root:

```sh
(cd "$artifact_dir" && sha512sum --check astro-sveltia-pages.tgz.sha512)
node scripts/check-npm-release.mjs verify "$artifact_dir/astro-sveltia-pages.tgz"
npm view astro-sveltia-pages dist-tags.latest --prefer-online --registry=https://registry.npmjs.org/
```

If npm has not made the version visible yet, let `verify` retry. A checksum mismatch requires investigation, not a republish.
