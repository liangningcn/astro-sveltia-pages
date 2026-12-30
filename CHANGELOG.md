# Changelog

All notable changes to this project are documented here. The project follows
[Semantic Versioning](https://semver.org/).

中文文档见 [CHANGELOG.zh-CN.md](CHANGELOG.zh-CN.md).

Version-to-version migration guides live in each release's **Migration**
section below.

---

## 0.8.0

### Added

- **`astro-sveltia-pages eject` and `--dry-run`.** `eject` reads the authoritative `.astro/integrations/astro-sveltia-pages/config.json` and build metadata (`meta.json`) written by `astro build`, producing editable `public/admin/config.yml` and `public/admin/index.html` **byte-for-byte identical** to the generated output. `--dry-run` prints both files without writing; existing targets are refused unless `--force`. After ejecting, remove `sveltia()` from `astro.config` so `astro:build:done` does not overwrite `public/admin/`.
- **Custom rate-limit bucket keys and a stricter unknown bucket.** `createAuthHandler`'s `rateLimit` now accepts `keyResolver(request, context)` and `unknownBucketLimit`. The latter enables a separate, tighter limiter for `unknown` keys on platforms without a trusted client IP; omitting it preserves the existing behaviour. `init --platform deno` / `--platform edgeone` now prints an explicit IP-trust warning.

### Changed

- **The i18n template version is now independent of the package version.** Core releases no longer mark committed `init:i18n` snapshots as stale; `init:i18n --check` only fails when the i18n templates themselves change. The template version stays at `0.7.3`, so existing stamps need no migration.
- **Structured loader errors.** Unsupported collection shapes now report stable `E_...` codes with the detected shape, a concrete replacement and a docs link. Custom Sveltia 5 relation `value_field` values emit a one-time `W_RELATION_VALUE_FIELD` warning.

---

## 0.7.3

### Fixed

- **GitHub sign-in no longer aborts on sites whose security headers include `Cross-Origin-Opener-Policy`.** The token handover page runs inside the sign-in popup and passes the token to the CMS window through `window.opener`. A restrictive policy on that response (`same-origin` or `same-origin-allow-popups`) makes the browser sever the popup from the CMS window, so the token is never posted, the popup stays open and the sign-in ends with `Authentication aborted`. The page now declares `Cross-Origin-Opener-Policy: unsafe-none` itself; a wrapper that adds security headers only when missing leaves it in place.

---

## 0.7.2

### Fixed

- **GitHub sign-in no longer aborts on sites that wrap the OAuth endpoint with security headers.** The token handover page runs an inline script; it now ships its own `Content-Security-Policy` (`default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline' …`). A wrapper that adds headers only when missing used to apply `default-src 'none'`, the browser blocked the script, the token never reached the CMS and the sign-in ended with `Authentication aborted` once the popup was closed.

### Changed

- **Pinned Sveltia CMS upgraded to `5.27.1`** in `package.json`, `pnpm-workspace.yaml`, `DEFAULT_SVELTIA_VERSION` and the docs, which removes the "A new version (5.27.1) is available" notice. 5.27.1 only updates localizations; no configuration changes are required.

---

## 0.7.1

### Changed

- **Pinned Sveltia CMS upgraded to `5.26.2`** in `package.json`,
  `DEFAULT_SVELTIA_VERSION`, `pnpm-workspace.yaml`, `docs/compatibility.md` and
  both READMEs. Freshly generated admin pages no longer show the
  "A new version (5.26.2) is available" notice.

### Added

- **Build-time Sveltia configuration compatibility check** (`src/config-compat.ts`).
  `buildCmsConfig()` now validates the final config, including `extraConfig`,
  collections, collection files, singletons and collection groups:
    - Options removed in Sveltia CMS 5.0 (`save_all_locales`,
      `omit_default_locale_from_filename`, `structure: multiple_folders_i18n_root`,
      `automatic_deployments`, collection `slug_length`, `yaml_quote`,
      `{{fields._slug}}` slug tags) now abort the build with the exact option
      path, replacement and migration link instead of failing in the browser with
      "Errors found in configuration".
    - Unknown top-level keys (`locale`, `site_name`, `search`, `local_backend`)
      and deprecated `logo_url` emit build warnings naming the concrete fix
      (`app_title`, browser-driven locale, `logo.src`, …).
    - Projects explicitly pinned to a 0.x `sveltiaVersion` are allowed to keep
      pre-5.0 options.
- Both READMEs now document the `connect-src data:` / `blob:` CSP directives
  required by Sveltia 5's inline default logo and generated PWA manifest.

### Notes

- Browser extension logs (Immersive Translate, Chrome Built-In AI), PWA
  `beforeinstallpromptevent` warnings and user-cancelled OAuth
  (`AbortError: Authentication aborted`) are unrelated to this package.
  A `404` on `/admin/config.yml` means the host did not deploy
  `dist/admin/config.yml` — some hosts then 301 the extensionless path to a
  trailing slash — so inspect the deployment output.

---

## 0.7.0

### Fixed

- **`init:i18n` now follows imported options modules from `astro.config.*`.**
  When the integration is configured as `sveltia(options)` / `sveltiaPages(sveltiaOptions)`
  with `options` imported from a relative module, `init:i18n` now resolves that
  import and gives it priority over generic `config.yml` / `public/admin/config.yml`
  candidates. Previously those generated YAML files often held stale example
  locale lists, silently producing a wrong `TARGET_LANGS` in the generated
  workflow. The resolved options module path is emitted as `CONFIG_FILE`, and
  the CI validator uses the same shared parser.
- **`parseI18nConfig` now scopes locale parsing to the `i18n: {...}` block that
  actually declares `locales`.** Standalone options files commonly contain
  collection-level `i18n` objects (`initial_locales`), which previously could
  be mistaken for the global i18n config.
- Unresolvable variable arguments still fail loudly with `--config` guidance
  instead of guessing a config file.

### Changed

- Extracted the shared i18n parsing helpers into `src/i18n-config.ts`, injected
  verbatim into the CI validator so the CLI and CI never drift apart.
- Updated both READMEs to document imported options module detection.

---

## 0.6.9

### Changed

- **The publish workflow's registry verification window is extended from 5 to
  10 minutes.** npm's publish-time malware scanning (announced 2026-07-28)
  delays a freshly published version's availability by ~5 minutes, up to 15+
  at peak; the `Verify registry integrity` step now outwaits that window
  instead of timing out on a healthy release.

### Notes

- This is the first release intended to go out through the CI `publish` job
  via npm **Trusted Publishing** (OIDC). Configure the trusted publisher in
  the npmjs.com package settings first (`liangningcn/astro-sveltia-pages`,
  workflow `publish.yml`, no environment); local `pnpm publish` remains the
  fallback while that is not configured.
- The npmjs.com package page may take a while to render the README of a
  freshly published version; the README is present in the published tarball.

---

## 0.6.8

### Added

- **Baidu Translate API support in the auto-translation workflow (Baidu-first).**
  The generated `i18n-translate.yml` now splits target locales in
  `Split target languages by engine`: the 28 common languages available to every
  Baidu account go through `Translate with Baidu API` using
  `BAIDU_TRANSLATE_APPID` / `BAIDU_TRANSLATE_SECRET`, while unsupported locales
  and languages Baidu rejects at runtime (`58001`, auth/quota errors) are
  delegated to DeepSeek via the existing `pelikhan/action-continuous-translation`
  fallback. The translator (`src/baidu-translate.ts`, transpiled into the
  workflow at build time) protects frontmatter keys, code fences, inline code,
  Markdown links and HTML with opaque tokens, chunks requests within
  `BAIDU_MAX_BYTES` (default 4500 bytes), respects `BAIDU_REQUEST_INTERVAL_MS`
  (default 1200 ms for 1 QPS), and keeps a separate incremental cache at
  `i18n-translations/baidu-<lang>.json`. `env.TRANSLATION_ENGINE: "deepseek"`
  restores the previous behavior; `env.BAIDU_LANGS` (`locale=baiduCode`) lets
  enterprise accounts enable Baidu's 200+ language list.
- **Zod schemas for Sveltia 5's `seo` and `video` widgets** in `fieldToZod`,
  covered by the JSON Schema exhaustiveness canary and dedicated tests.

### Changed

- **Pinned Sveltia CMS upgraded from `0.270.0` to `5.26.0`** in `package.json`,
  `DEFAULT_SVELTIA_VERSION` and `sveltiaVersion` docs. The unpkg CMS UI and the
  `@sveltia/cms` types/schema stay in lockstep.
- The `CMS structure` build log now reports collection `initial_locales` instead
  of the removed `save_all_locales` option.
- `init:i18n` next-step guidance lists both Baidu and DeepSeek secrets.

### Migration

- **Sveltia 5.0 breaking changes:** seven deprecated options were removed and
  now raise configuration errors — `automatic_deployments` → `skip_ci`,
  `save_all_locales` → `initial_locales` (`save_all_locales: false` ≡
  `initial_locales: all`), `omit_default_locale_from_filename` →
  `omit_default_locale_from_file_path`, `multiple_folders_i18n_root` →
  `multiple_root_folders`, `{{fields._slug}}` slug tags →
  `slug: { editable: true }`, collection `slug_length` → global `slug.maxlength`,
  and `yaml_quote` → `output.yaml.quote`. This package's own generated config
  never emitted those options; the example config, docs and tests now use
  `i18n: { initial_locales: ["en"] }` instead of `save_all_locales: false`.
  Sites that must stay on 0.x can pass `sveltiaVersion: "0.270.0"`.
- **Re-run `pnpm exec astro-sveltia-pages init:i18n`** in consumer repositories
  to pick up the Baidu-first workflow (the three committed snapshots are stamped
  `v0.6.8`). Add `BAIDU_TRANSLATE_APPID` and `BAIDU_TRANSLATE_SECRET` secrets to
  use Baidu; keep `DEEPSEEK_API_KEY` for unsupported locales and fallback.
  Existing `i18n-translations/<lang>.json` caches and `ALLOW_PARTIAL_TRANSLATIONS`
  / retry behavior are unchanged.

---

## 0.6.7

### Added

- **Trusted publishing workflow** (`.github/workflows/publish.yml`): a `vX.Y.Z`
  tag is checked against `package.json` and the default branch, the package is
  built and verified once into a single tarball, its SHA-512 is recorded for
  90 days, and the publish job downloads (never rebuilds) that artifact. npm
  Trusted Publishing with provenance handles the upload.
- **Post-publish registry verification** (`scripts/check-npm-release.mjs`):
  compares npm's recorded integrity _and_ the actually downloaded tarball bytes
  against the local artifact, with an idempotent preflight and a retry window —
  a command failure alone is no longer treated as authoritative.
- **Packed-consumer verification** (`scripts/check-packed-consumer.sh`): installs
  the tarball into a throwaway Astro project at the peer floor and workspace
  version, under both npm and isolated pnpm, and checks the public type surface
  plus the generated `/admin` output.
- **Engineering docs**: a compatibility matrix (`docs/compatibility.md`) and a
  release runbook (`docs/releases.md`), adapted from the original project's
  practices.

### Fixed

- **CI no longer fails on stale i18n template stamps.** 0.6.5 and 0.6.6 bumped
  `I18N_TEMPLATE_VERSION` (and the package version) but did not regenerate the
  three committed i18n snapshot files, which were still stamped `v0.6.4`. As a
  result the dogfooded `init:i18n --check` CI gate failed with
  `i18n 模板不是最新版本（需要 0.6.6）` even though every test passed. All three
  snapshots — `.github/workflows/i18n-translate.yml`, `i18n/glossary.md` and
  `scripts/remap-translations.sh` — are now restamped to `v0.6.7` through the
  same `init:i18n` path users run, so the checked-in snapshots, the shipping
  templates and the runtime version constant agree again.
- **Declaration build no longer uses the experimental `tsgo` backend.** The
  native preview binary writes `.d.ts` files into `os.tmpdir()`, which fails
  with "Access is denied" on locked-down Windows temp folders. `vite.config.ts`
  now builds declarations with the regular TypeScript compiler (`tsgo: true`
  removed), matching what the CI verifier job actually needs.

### Included from upstream (0.6.5 + 0.6.6)

This release builds on the 0.6.6 baseline and therefore also contains the
unreleased 0.6.5 work: Cloudflare Workers support, `init` platform
auto-detection, the build hint following the Astro adapter, the `CMS structure`
build log, the `workers` platform value, and the platform-detection ranking
fix for dual Cloudflare Pages / EdgeOne deployments (0.6.6). See the 0.6.5 and
0.6.6 sections below for details.

### Migration

- No action required for consumers: dependency upgrades are unaffected.
- If you are upgrading a site that commits the three i18n files, re-run
  `pnpm exec astro-sveltia-pages init:i18n` as usual so its stamp matches
  `0.6.7`.

---

## 0.6.6

0.6.5 was tagged in git but never published to npm, so this release contains
everything listed under 0.6.5 plus the fix below.

### Fixed

- **Platform detection puts deployed code before config files.** A site pushed
  to both Cloudflare Pages and EdgeOne Pages keeps its `functions/` directory
  and its `edgeone.json`. Earlier releases matched `edgeone.json` first and
  detected EdgeOne Pages, so `init` suggested the wrong auth file. Signals are
  now ranked, strongest first:
    1. `pages_build_output_dir` in the wrangler file, or a non-empty
       `functions/` directory next to the `@astrojs/cloudflare` adapter:
       Cloudflare Pages.
    2. Other Astro adapters, then the `@astrojs/cloudflare` adapter alone or a
       wrangler `main` entry: the adapter's platform, Cloudflare Workers for
       Cloudflare.
    3. A non-empty `functions/` (Cloudflare Pages) or `edge-functions/`
       (EdgeOne Pages) directory. Cloudflare Pages wins when both exist.
    4. `vercel.json`, `netlify.toml`, `edgeone.json`, `deno.json`, `deno.jsonc`.
    5. A wrangler file without `main`, then the Cloudflare Pages default.

- **Dual deployments are reported.** When the project carries signals for more
  than one platform, `init` names the secondary platforms and the primary one,
  for example `Detected platform: Cloudflare Pages (functions/ directory found;
dual deployment: edgeone.json (EdgeOne Pages) too, Cloudflare Pages is
primary)`. The auth file is still generated for the primary platform; run
  `init` again with `--platform <name>` to add another platform.

- **Cloudflare Pages projects using the `@astrojs/cloudflare` adapter are
  detected as Pages** when they have a `functions/` directory. The 0.6.5 note
  about the build hint pointing at the Workers endpoint now only applies to
  projects without a `functions/` directory.

### Migration

- No action needed for single-platform projects.
- Sites deployed to Cloudflare Pages and EdgeOne Pages: `init` (no flag)
  generates `functions/auth.js`. Add `edge-functions/auth.js` with
  `pnpm exec astro-sveltia-pages init --platform edgeone` when the EdgeOne
  deployment needs its own copy.
- Re-running `init:i18n` is recommended so the i18n template stamp matches
  `0.6.6`.

---

## 0.6.5

### Added

- **Cloudflare Workers support.** Sites deployed as a Worker (Astro SSR with
  `@astrojs/cloudflare`, or a plain module Worker) can now run the GitHub OAuth
  proxy without a `functions/` directory:
    - Astro projects get a server endpoint, `src/pages/auth.ts`
      (`prerender = false`), that reads the Worker bindings through
      `import { env } from "cloudflare:workers"` and forwards `/auth` to the
      package's Cloudflare handler. `GET`, `POST` and `OPTIONS` are exported.
    - Plain Workers get `workers-auth.js`, a self-contained module Worker with a
      `default { fetch(request, env, ctx) }` handler to call from (or deploy as)
      your own Worker.
    - `astro-sveltia-pages/functions/workers` exports the same module handler
      for projects that import the package instead of copying the template.
- **`init` detects the deployment platform.** When `--platform` is omitted,
  `init` inspects the project read-only and prints the evidence it used:
  the `@astrojs/cloudflare` adapter or a wrangler `main` entry means Workers,
  a wrangler `pages_build_output_dir` or a `functions/` directory means
  Cloudflare Pages, and `vercel.json`, `netlify.toml`, `edgeone.json`,
  `deno.json` and the matching Astro adapters select the other platforms.
  An explicit `--platform` always wins. The detection table is documented in
  both READMEs.
- **The build-time deployment hint follows the Astro adapter.** Without an
  explicit `platform` option, the hint printed after `astro build` names the
  artifact `init` would create for the detected platform.
- **The build log states the generated CMS structure.** A new
  `CMS structure: …` line lists every collection (folder and
  `save_all_locales`), the i18n structure, locales and default locale, and the
  media folders, so the layout can be verified without opening `config.yml`.
  Both READMEs document this layout as the reference structure for
  multi-language sites.
- **`workers` platform value.** Accepted by the `platform` option and by
  `init --platform`.

### Fixed

- **CORS preflight responses are no longer cacheable.** The `204` answer to
  `OPTIONS` requests now carries `Cache-Control: no-store` like every other
  OAuth response, as the 0.6.4 notes already described.

### Migration

- **Astro on Cloudflare Workers:** run `pnpm exec astro-sveltia-pages init`
  (no flag needed). It creates `src/pages/auth.ts`; an existing auth file is
  never overwritten, so a hand-written endpoint can stay in place. The
  endpoint imports `cloudflare:workers`, so `astro check` needs the Worker
  types (`wrangler types` or `@cloudflare/workers-types`).
- **Cloudflare Pages with the `@astrojs/cloudflare` adapter:** the build hint
  now points at the Workers endpoint. Keep your `functions/auth.js` and pass
  `platform: "cloudflare"` (or `init --platform cloudflare`) to get the Pages
  hint back.
- Re-running `init:i18n` is recommended after upgrading so the i18n template
  stamp matches `0.6.5`.

---

## 0.6.4

### Fixed

- **Auto-detected OAuth handlers no longer re-detect the platform on every
  request.** `adapterFor("auto")` returns an adapter object, so the previous
  `adapter === "auto"` comparison in the generated handler was dead code and
  `detectAdapter()` ran about five times per request (`getEnv` ×3,
  `getClientIp`, `getOrigin`). The check now compares `adapter.name === "auto"`;
  both the source handler and all four bundled entry templates are corrected.
- **Build-time deployment hints now match the actual output path for every
  platform.** `describePlatform` previously treated anything other than
  EdgeOne as Cloudflare, so Vercel/Netlify/Deno users were told to create
  `functions/auth.js` when the CLI actually writes `api/auth.js`,
  `netlify/edge-functions/auth.js` and `serve.js` respectively.
- **Generated admin HTML is now escaped.** `appTitle` is HTML-escaped and
  `sveltiaVersion` is URL-encoded before being interpolated into `<title>` and
  the CMS script `src`, so option values containing quotes or script-breaking
  characters can no longer corrupt the page.
- **`extraConfig` is validated more strictly.** `null` and arrays are now
  rejected, and entries whose value is `undefined` are skipped instead of
  silently overriding required generated fields such as `backend`.
- **Dev watcher handlers are no longer leaked on reload.** The raw collection
  loader tracked registered handlers per watcher and removes them before
  re-registering, preventing duplicate listeners during HMR.
- **CMS config lookup respects the Astro project root.** `readCmsConfig()`
  accepts an optional root (string or `file://` URL), and the loader passes
  `context.config?.root` instead of assuming `process.cwd()`; running from a
  subdirectory no longer fails to find `config.yml`.
- **Token exchange has a 10-second timeout and OAuth responses are not cached.**
  The GitHub token `fetch` now uses an `AbortController` and every handler
  response carries `Cache-Control: no-store`.

### Changed

- **The dogfooded i18n workflow, glossary and remap script are upgraded to the
  `0.6.4` template.** The workflow gains a per-file `autoTranslate` switch and
  a staging-directory translation flow. CI now runs `init:i18n --check` after
  the build so committed templates cannot drift, and `pnpm/action-setup` is
  pinned to the exact lockfile version (`11.10.0`).
- **Documentation drift corrected** in both READMEs and the image-optimization
  guide: import paths, schema-context API names, the unsupported remote-image
  claim, and the environment-variable count now match the code.

### Migration

No action required. Re-running `init:i18n` is recommended after upgrading so
the i18n template stamp matches `0.6.4`.

---

## 0.6.3

### Fixed

- **`siteUrl` now validated as a URL at build time.** Previously the option was
  only trimmed, so a typo such as `"not a url"` silently produced an invalid
  CMS `base_url`/`site_url` that broke the OAuth redirect at runtime. An
  explicit `siteUrl` is now parsed with `new URL()` and required to be an
  absolute `http`/`https` URL (e.g. `http://localhost:4321` is accepted for
  local development); invalid values fail the build with a prefixed error.
- **Script-breaking characters in the OAuth token handover are escaped.** The
  inline `<script>` string literal now escapes `U+2028` (line separator) and
  `U+2029` (paragraph separator) in addition to `<`, `>` and `&`. These
  characters are valid inside JSON strings but act as line terminators in some
  JavaScript engines when embedded in a `<script>` block, which could break the
  handover script or create an injection surface. All five are emitted as
  unicode escape sequences (`\u003c`, `\u003e`, `\u0026`, `\u2028`, `\u2029`).
- **Test race fix in raw-loader watcher test.** The `unlink` handler call was
  missing `await`, so assertions could run before the async deletion settled.

### Migration

No action required. Re-running `init:i18n` is recommended after upgrading so
the i18n template stamp matches `0.6.3`.

---

## 0.6.2

### Added

- **OAuth proxy support for Vercel, Netlify and Deno Deploy.** The auth
  function now ships platform-specific entry templates for all five supported
  runtimes. The `init` command gains three new `--platform` values:

    - `vercel` → `api/auth.js` (Vercel Edge Function, `process.env`, client IP
      from `x-vercel-forwarded-for` / `x-vercel-ip`).
    - `netlify` → `netlify/edge-functions/auth.js` (Netlify Edge Function,
      `context.env` / `Netlify.env` / `process.env`, client IP from
      `context.ip` / `context.geo.ip`; `x-forwarded-for` is deliberately
      ignored).
    - `deno` → `serve.js` at the project root (Deno Deploy, `Deno.env.get()`,
      client IP from `x-forwarded-for` with the documented caveat that Deno
      Deploy exposes no trusted runtime IP).

    The auto-detecting `auth.js` template (Cloudflare + EdgeOne) is unchanged.
    Platform detection priority (most specific first): EdgeOne (`request.eo`)
    → Netlify (`Netlify` global / `context.site` / `context.ip` / `context.geo`)
    → Deno (`Deno` global) → Vercel (`x-vercel-*` headers) → Cloudflare
    (`CF-Connecting-IP`) → Cloudflare fallback.

    The `PlatformAdapter.getClientIp` signature now accepts an optional
    `PlatformContext` so Netlify can read the IP from the runtime context
    instead of a forgeable header. Existing adapters ignore the new parameter.

### Migration

- No breaking changes for existing Cloudflare / EdgeOne deployments. The
  `auth.js` template and its `onRequest(context, env)` entry shape are
  unchanged; only the new platform templates (`vercel-auth.js`,
  `netlify-auth.js`, `deno-auth.js`) are added.
- The `platform` option / `--platform` flag now accepts `vercel`, `netlify`
  and `deno` in addition to `cloudflare` and `edgeone`.
- The i18n template version stamp is bumped to `0.6.2`; re-run
  `pnpm exec astro-sveltia-pages init:i18n` in each consumer repo and commit
  the three regenerated snapshots.

## 0.6.1

### Fixed

- **Raw collections no longer react to watcher events from other collections.**
  Astro shares one dev-server watcher across all collections; the `raw` loader
  previously accepted any changed file with a matching extension, regardless
  of directory. With two collections sharing an extension (e.g. `.txt`), a
  change in one could be written into the other's store under a `../`-prefixed
  id. Events are now filtered to paths actually inside the collection's base
  folder, matching `glob()`'s behavior. Build-time loads were never affected.
- Corrected the documented `format` / `extension` precedence: an explicit
  `format` wins and determines how files are parsed; `extension` only overrides
  the file suffix (and infers the format when `format` is omitted).

### Migration

- No breaking changes. Bump and reinstall; the version stamp used by
  `init:i18n --check` moves to `0.6.1`, so re-run
  `pnpm exec astro-sveltia-pages init:i18n` in each site repository and commit
  the three regenerated snapshots.

## 0.6.0

### Added

- **The `raw` format is now supported** for folder collections. Sveltia's
  `raw` format stores each entry as a whole plain-text file (`.astro`, `.txt`,
  `.json`, `.xml`, `.csv`, …) with no frontmatter; the entire file content is
  loaded into the single `body` field. A dedicated loader reads these files as
  UTF-8 and injects `{ body: content }` through the normal `parseData` path, so
  field transforms and the Zod schema still apply. It supports nested folders,
  extension filtering, digest-based change detection, dev-server hot reload,
  deletion cleanup, and i18n `multiple_folders` locales just like other folder
  collections. The default extension for `raw` is `txt` (override with
  `extension`). `raw` on a file collection is rejected, since a file collection
  is a JSON array rather than raw text.
- `logoUrl` is now forwarded as `logo: { src }`: Sveltia deprecated the
  top-level `logo_url` config key (superseded by `logo.src`). The public option
  name is unchanged; setting both `logo` and `logoUrl` is now rejected as
  mutually exclusive.

### Changed

- The `json-frontmatter` format now fails fast with a clear, actionable error
  pointing to a `json` folder collection (previously it reached the parser and
  failed less helpfully). It remains unsupported — Astro's built-in glob parser
  only recognizes `---` and `+++`, not `{ }`.
- Documented Sveltia behavior changes to be aware of when bumping
  `sveltiaVersion`: `sanitize_preview` defaults to `true` since Sveltia
  v0.105.0, and collection-level `slug_length` is deprecated in favor of the
  global `slug: { maxlength }`.
- The i18n template version is bumped to **0.6.0** per the project convention
  of tracking the package version, so site repositories get an unambiguous
  upgrade signal (no i18n template content changed).

### Migration

- **No breaking changes.** Existing collections continue to work unchanged.
  To use `raw`, set `format: "raw"` on a folder collection (and optionally
  `extension` for the text file suffix); define a single `body` field in the
  collection's `fields`, as Sveltia requires for `raw`.
- After upgrading, re-run `pnpm exec astro-sveltia-pages init:i18n` in every
  site repository and commit the three regenerated snapshots; the template
  version stamp moves to `0.6.0`, so `init:i18n --check` gates stale templates.

## 0.5.0

### Added

- **Multi-format content loader.** `sveltiaLoader` now supports every entry
  storage format Sveltia CMS can configure, not just Markdown folders:
    - folder collections with plain data files — `json`, `yaml`/`yml`, `toml`
      (one file per entry);
    - folder collections with frontmatter Markdown — `frontmatter` (the
      default), `yaml-frontmatter`, `toml-frontmatter`;
    - file collections (`file`) — a single JSON array holding all entries,
      loaded as entries whose ID is the 0-based array index (matching Sveltia's
      position-based slugs).
      The Zod schema is still generated from the CMS `fields` regardless of
      format; the `body` field is excluded only for frontmatter formats, as
      before. Existing Markdown folder collections behave exactly as before —
      zero change for current users.
- `resolveFormat()` normalizes the `yml` format alias (`yml` and `yaml` are
  the same format) and infers the format from the extension when it is
  omitted, matching Sveltia's own semantics.

### Changed

- **`@sveltia/cms` pinned to `0.270.0`** (was `^0.256.1`), and
  `DEFAULT_SVELTIA_VERSION` raised from `0.256.1` to `0.270.0`. The CMS UI
  loaded from unpkg now matches the `@sveltia/cms` type definitions used at
  build time, removing the previous type/runtime drift.
- Same-major dependency bumps that stay within each package's current major:
  `astro` `^7.4.13`, `vitest` `^4.1.12`, `js-yaml` `^4.3.2`,
  `zod-to-ts` `^2.1.0`, `@types/node` `^26.6.6`. `typescript` 6.0.3 is
  already the latest 6.x; `bumpp` and `@typescript/native-preview` are
  unchanged (higher-major / preview risk).
- `SveltiaCollection` now accepts `folder` **or** `file` (plus `fields`);
  the integration's startup validation no longer rejects file-backed entry
  collections. The `glob()` loader is reused for folder collections and
  Astro's built-in `file()` loader is reused (with a parser that keys the
  array by index) for file collections, so no parsing logic is duplicated.
- The i18n template version is bumped to **0.5.0** so site repositories get
  an unambiguous upgrade signal, even though no i18n template content
  changed in this release.

### Limitations (documented in both READMEs)

- `json-frontmatter` is **not** supported: Astro's built-in glob parser only
  recognizes `---` and `+++` delimiters, not `{ }`. Use a `json` folder
  collection (one `.json` file per entry) instead — that path is fully
  supported.
- The `raw` format throws: Astro has no built-in parser for raw text files.
  Register a custom content entry type for the extension first if you need it.
- The `locale` option is not supported for file collections (all locales live
  in the same JSON array) and throws when passed.
- `files`-style collections (a list of unrelated files, each with its own
  fields), `{{locale}}` folder placeholders, and top-level list/key-value
  storage (`root: true`) remain rejected.

### Migration

- **No CMS config, frontmatter or secret changes are required.** Existing
  Markdown folder collections continue to work unchanged — this release is
  additive.
- To use a new format, set `format` (and optionally `extension`) on the
  collection, or point it at `file` for a single JSON array. See the
  "Content Loader" section of either README for a format table and examples.
- After upgrading, re-run `pnpm exec astro-sveltia-pages init:i18n` in every
  site repository and commit the three regenerated snapshots; the template
  version stamp moves to `0.5.0`, so `init:i18n --check` gates stale templates
  in CI. The template content itself is unchanged — this is the standard
  post-upgrade step, not a workflow migration.

## 0.4.9

### Changed

- **Housekeeping release: clean up `package.json` and enforce pnpm.** `package.json` carries no `pnpm` field (removed in 0.4.8 because pnpm 11 no longer reads it; `overrides` now live in `pnpm-workspace.yaml`). `devEngines.packageManager: pnpm` remains the single enforced package-manager constraint. No functional or breaking changes.
- Version and i18n template version bumped to **0.4.9** so site repositories get an unambiguous upgrade signal and a fresh template snapshot.

### Migration

- After upgrading, re-run `pnpm exec astro-sveltia-pages init:i18n` in every site repository and commit the three regenerated snapshots; `init:i18n --check` gates stale templates in CI.

## 0.4.8

### Fixed

- **Comprehensive dependency security upgrade.** Pinned `zod` to `4.6.6` and `source-map-js` to `1.2.2`, clearing both high advisories that actually reach the published tarball's runtime dependency graph (`zod-to-ts → zod` and `@sveltia/cms → svgo/csso → css-tree → source-map-js`). `svgo` is pinned to `^4.0.1` (already resolved to `4.1.0`). No functional or breaking changes.
- Overrides now live in `pnpm-workspace.yaml` instead of `package.json`: pnpm 11 no longer reads the `pnpm` field in `package.json` and silently ignores `pnpm.overrides`, so an override written there has no effect at all.

### Migration

- The i18n template version moves to **0.4.8**. After upgrading the dependency, **re-run `pnpm exec astro-sveltia-pages init:i18n` in every site repository** and commit the three regenerated snapshots; `init:i18n --check` gates stale templates in CI. Skipping this step makes the workflow's `TEMPLATE_VERSION` disagree with the installed package version.
- `tinypool` and `vite` were deliberately **not** overridden. `tinypool@^1.1.0` resolves to `1.1.1`, which is still inside the critical advisory range (`<2.1.2`, patched in `>=2.1.2`), and would downgrade the `2.1.0` that Vitest 4 requires. `vite@^7.0.3` resolves to `7.3.7` and would replace the catalog-pinned `@voidzero-dev/vite-plus-core@0.2.2` behind `vp test` / `vp pack`. Neither fixes an advisory; both break the toolchain.

### Dependency audit

- After this upgrade `pnpm audit --prod --registry=https://registry.npmjs.org` no longer reports `zod` or `source-map-js`. Remaining `--prod` findings resolve to the workspace `example/` demo app (`sharp`, `nanoid`, `postcss`, `undici`) and `packageManagerDependencies>pnpm`; none of them ship in the tarball, which contains only `dist/` and three runtime dependencies.

## 0.4.7

### Added

- **`init:i18n` falls back to an inline `sveltia({...})` in `astro.config.{mjs,js,mts,ts}`** (plan C). Repositories whose CMS config is only produced at build time no longer get "config not found". Renamed default imports are detected from the package's import statement, and parsing is scoped to the integration's options object so an unrelated `locales` array (for example a sitemap integration) cannot be mistaken for CMS locales. Anything that cannot be resolved statically — a variable argument (`sveltia(options)`), a spread, or a non-literal `locales` — fails with an actionable `--config <path>` hint instead of guessing. A dedicated CMS config file still wins over the Astro config.
- **Real language detection.** `TARGET_LANGS` now follows an explicit priority, logged on every run: `--locales` first, otherwise `i18n.locales` merged with languages actually present under `<content-root>/<collection>/<lang>/` (frontmatter `locale` is also read for non-`multiple_folders` structures). Empty / `.gitkeep`-only / dot-directories are ignored, region variants such as `zh-CN` stay distinct from `zh`, and casing is compared case-insensitively. Both mismatch directions (`declared but missing on disk`, `on disk but undeclared`) are logged. If nothing beyond the source locale can be found, the command fails with fix hints rather than writing a workflow that translates zero languages. `--content-root` now drives detection as well as the workflow placeholder.
- **One shared parser for the CLI and the CI validator.** `src/i18n-config.ts` is the single source of truth; `scripts/build-templates.mjs` compiles it to dependency-free JS and injects it between generated markers in the workflow's `Validate TARGET_LANGS` step. The two hand-written copies that had to be kept in sync manually are gone; `pnpm check:templates` fails on drift. The workflow carries `DETECTED_LANGS`, `LANGS_OVERRIDE` and `DEFAULT_LOCALE` snapshots so the validator recomputes the same union and compares it with `TARGET_LANGS`.
- **`--version` / `-v`** prints the package version and exits 0.

### Fixed

- `--version` was previously treated as an unknown flag (it exited 1). Unknown flags still exit 1 with usage and no file writes; only the two version flags are now accepted.
- The CI validator used to **silently skip** (`exit 0`) when a config could not be parsed. It now fails with the same error text as the CLI, including for an `astro.config.mjs` that contains `sveltia(options)` but no statically readable locales.
- `--default-locale` was ignored whenever the config declared its own `default_locale`; explicit CLI flags now win as documented.
- "Config file not found" and "config file exists but cannot be parsed" are now two distinct errors with different fix hints.
- Documentation that claimed only `i18n.locales` feeds `TARGET_LANGS` was updated in both READMEs.

### Migration

- The i18n template version moves to **0.4.7**. After upgrading the dependency, **re-run `pnpm exec astro-sveltia-pages init:i18n` in every site repository** and commit the three regenerated snapshots. The CLI auto-upgrades stale files and keeps `*.bak` copies; `init:i18n --check` gates stale snapshots in CI. Skipping this step makes the workflow's `TEMPLATE_VERSION` disagree with the installed package version and the detect job terminates early.
- Existing repositories with `sveltia-cms.config.mjs`, `sveltia.config.mjs` or `public/admin/config.yml` are unaffected in how the config is found. `TARGET_LANGS` may now additionally include languages found on disk that the config did not declare — the run logs them so you can add them to `i18n.locales` (or pass `--locales` to force an exact list).

### Dependency audit

- `pnpm audit --registry=https://registry.npmjs.org` reports 31 advisories (3 critical / 16 high / 11 moderate / 1 low) for the whole workspace. The published tarball contains only `dist/` with three runtime dependencies (`@sveltia/cms`, `js-yaml`, `zod-to-ts`). All three critical advisories are dev-chain (`@vitest/browser`, `tinypool`); `sharp`, `nanoid`, `postcss`, `undici` and `pnpm` resolve to the workspace `example/` app's Astro/Vite chain and are not shipped. Two high advisories do enter the runtime dependency graph as transitive deps: `zod@4.6.5` (peer of `zod-to-ts`, fixed in 4.6.6) and `source-map-js@1.2.1` (via `@sveltia/cms → svgo → csso → css-tree`, fixed in 1.2.2). Neither is on this package's runtime code path — the CMS is browser-only and `zod-to-ts` is build-time only. Upgrading them requires upstream releases or `pnpm overrides`; no dependency upgrade was bundled into 0.4.7.

## 0.4.6

### Changed

- **Privacy hardening (no functional change).** Removed every reference to private
  consumer repositories and personal identities from the README, CHANGELOG, source
  comments, tests, the generated workflow template and the published Release notes.
  Commit-author examples now use the generic placeholder
  `Your Name <you@users.noreply.github.com>`. A build-time privacy scan in
  `scripts/build-templates.mjs` now rejects any future leak of a private project
  name or personal email before the package is published.

## 0.4.5

### Added

- **`init:i18n --postinstall` keeps the committed snapshots in sync automatically.**
  With one `postinstall` line in `package.json`, local `pnpm add` / `pnpm install`
  runs the hook and the change rides along in the same upgrade commit. The hook
  is idempotent, a silent no-op when i18n is unused, creates no `.bak` files,
  and degrades errors to warnings so install never fails. A standalone
  `--no-backup` flag is available too. CI should gate with `git diff --exit-code`
  instead, because postinstall repairs the runner copies and can make a later
  `--check` pass while the committed snapshots are still stale.
- **Configurable translation commit author.** Up to 0.4.4 a fixed bot identity
  was hardcoded, so GitHub linked every translated commit to that bot account.
  Commits now default to whoever triggered the run (`github.actor` + the push
  author's email), and can be pinned with
  `--commit-author "Name <email>"` or the workflow's `COMMIT_AUTHOR_NAME` /
  `COMMIT_AUTHOR_EMAIL` env (preserved across upgrades). Commit mode and PR mode
  share the same identity.
- **Classic YAML CMS configs are supported.** `init:i18n` auto-detects
  `public/admin/config.yml` and understands unquoted `locales: [en, fr]`,
  `default_locale: en`, `structure: multiple_folders` and `#` comments; the CI
  `Validate TARGET_LANGS` step uses the same algorithm (verified against a classic YAML CMS config).

### Fixed

- **The CMS UI language `locale: 'zh'` was parsed as the locale list.** Both
  `init:i18n` and the workflow's `Validate TARGET_LANGS` step scanned the whole
  config for `/locale:/`. A top-level `locale: 'zh'` short-circuited that scan,
  so the real `i18n.locales` array was ignored and `TARGET_LANGS` became `zh`
  while the other 14 locales were silently skipped (reproduced with a real multi-locale config).
  Parsing now happens **only inside the `locales: [...]` block** (bracket
  balanced, both array and object-array forms), after stripping comments. The
  CLI and the CI validator use the same algorithm, guarded by static checks.
- A parsed locale list that does not contain `default_locale` now fails loudly
  in both the CLI and CI instead of producing a bogus language list.
- `init:i18n` also auto-detects `sveltia.config.mjs` / `.js` and
  `public/admin/config.yml`; those projects previously had to pass `--config`.
- **Windows paths could produce invalid YAML.** `relative()` returned
  `public\admin\config.yml`, and `\a` inside a double-quoted YAML scalar is an
  unknown escape, so the whole workflow failed to parse. Paths are now emitted
  with POSIX separators and every placeholder value is YAML-escaped.

### Migration

- No Sveltia config change is needed: `locale: 'zh'` is a legitimate CMS UI
  option and no longer needs the constant workaround (the `CMS_LOCALE` constant hack
  can be reverted).
- After upgrading to 0.4.5, rerun `pnpm exec astro-sveltia-pages init:i18n` once
  and commit the three generated files; then configure the `postinstall` hook so
  future upgrades sync themselves.
- To attribute translated commits to your own account, rerun with
  `--commit-author "Your Name <your GitHub-linked email>"`; otherwise the
  triggerer is used.
- The CI version gate compares `TEMPLATE_VERSION` with the installed package, so
  **every consumer must rerun `init:i18n` once** or the next translation fails.

## 0.4.4

### Fixed

- **All 15 locales were translated, then every one of them was lost.** In run
  `<run-id>` each locale produced 13/13 strings, `remap` wrote 15 files and
  the destination-layout check passed; the final `Self-check & commit to batch
branch` step failed with "push batch branch failed" / `exit 1`, `publish`
  failed and opened an issue, and the 15 translations died with the runner.
  Root cause: `i18n/batch-<run_id>` is a **brand-new** branch on every run. The
  retry loop always called `git rebase origin/$BR`, which does not exist yet, so
  all 5 attempts produced `fatal: couldn't find remote ref i18n/batch-...`.
- The loop now checks whether the remote branch exists: if not, it uses
  `git push -u` to create it; otherwise it rebases and pushes with
  `--force-with-lease`. A shard that loses the first-push race switches to the
  rebase path on its next `fetch`, and a failed rebase is cleaned up with
  `git rebase --abort`. Both the "first run" and "branch already exists
  (concurrent shard)" cases were exercised against a real local git remote.
- **The incremental translation cache no longer disappears on a failed
  publish.** The combined `actions/cache@v4` saves only in a post step that runs
  on successful jobs, so the failure above discarded every
  `i18n-translations/<lang>.json` and a rerun would pay for the model again.
  It is now split into `actions/cache/restore@v4` + `actions/cache/save@v4`
  with `if: always()`. A guard step only saves when `*.json` files actually
  exist, so an empty directory can never become the "most recent cache" and
  poison `restore-keys`.
- The failure issue now names the first-push symptom and the cache recovery
  path.

### Where the translation cache lives / how to handle it

- Three copies: (1) the run's working directory `i18n-translations/` (gone when
  the runner is destroyed); (2) GitHub Actions cache (0.4.4 saves it even on
  failure; entries unused for 7 days are evicted, 10 GB total, LRU); (3) the
  per-shard artifact `translation-logs-<run_id>-<shard>` uploaded with
  `if: always()` — always present after a failure, retained 90 days by default.
- For run `<run-id>`: the log starts with `Cache not found` and has no
  `Cache saved` at the end, so (2) is empty. But artifact
  `translation-logs-<run-id>-0` (16 files / 28.7 KB) uploaded successfully
  and contains all 15 `<lang>.json` files.
- To recover: download that artifact, put the `*.json` files into
  `i18n-translations/` at the repo root, then rerun the workflow (or use
  Actions → i18n-translate → Run workflow with `force`). With the cache hit,
  the 15 translations are rebuilt and published with virtually no model calls.
- Do not commit the cache directory by default: every translation would add 15
  JSON diffs. Only do it if you need persistence beyond the Actions cache
  eviction window.

### Migration

- Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repo and
  commit the three regenerated files (template `0.4.4`). No Secret, CMS config
  or frontmatter changes are needed.
- After upgrading, trigger `Run workflow` once with `force` to publish the
  translations that the previous failed run could not deliver.

## 0.4.3

### Fixed

- **Deleting an EN post triggered a bogus translation failure.** GitHub's
  `on.push.paths` also matches _deleted_ paths: removing
  `src/content/blog/en/xxx.md` still starts the workflow, but 0.4.2's detect
  only handled the "file exists → read frontmatter" branch. For a missing file
  `reason` stayed empty, so the path was queued for translation, `Stage EN
sources` failed with "source file not found" / `exit 1`, and `publish`
  reported failure and opened a `ci-failure` issue.
- detect now explicitly excludes EN paths that no longer exist in the working
  tree (deleted paths and the old side of a rename) **before** reading
  frontmatter. It emits `has_files=false`, so translate / publish show
  Skipped. Skip counters gain "deleted/renamed" and a notice explains that
  this is an expected no-op.
- Two extra detect edge cases: a first push to a new branch
  (`github.event.before` is all zeroes, so `git diff 000…0 AFTER` fails with
  `fatal: bad object`) now falls back to `git ls-files`; and a repository with
  zero EN files no longer crashes when `grep` finds no match.
- The "source file not found" error in `Stage EN sources` now carries
  troubleshooting guidance: 0.4.3 should never reach it, and if it does the
  message says to re-run `init:i18n` to upgrade the workflow.
- Clarified behaviour: deleting an EN source does **not** delete the already
  published translations in the other locale folders. To remove a post
  entirely, commit the deletions of the same slug in every locale folder too.

### Migration

- Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repo and
  commit the three regenerated files (template `0.4.3`). No Secret, CMS config
  or frontmatter changes are needed.

## 0.4.2

### Fixed

- **A flaky "0 translations for a couple of locales" failure discarded the
  whole batch.** With the 0.4.1 credential fix working, a real consumer run
  produced 13 of 15 locales successfully; `de` and `pl` failed, `publish`
  reported `2 missing translations`, and all 13 finished translations were
  thrown away too. Root cause is upstream
  `pelikhan/action-continuous-translation@v0.2.11`: it wraps each node in
  `┌T000┐…└T000┘` markers and requires one ` ```T000 … ``` ` fenced code region
  per HASH. DeepSeek occasionally echoes those input markers back instead
  (the German / Polish logs contain only `┌T000┐`), and the engine parses
  translations exclusively from `fences` → `translations: 0` /
  `No translations found`. Its 5 built-in retries then replay the same cached
  bad response (`runPrompt({ cache: true })`; `usage.jsonl` shows four
  `total: 0` entries), so it can never recover by itself.
- `instructions` now state the output format as mandatory: one ` ```Tnnn `
  fenced region per HASH, never echo `┌` / `└` / `┐` / `┘`, never merge all
  HASHes into one code block, never wrap the whole response.
- `Verify translations were produced` is now two-phase: a **non-fatal** first
  pass emits the missing locale list; `Prepare clean retry for missing
languages` removes the `.genaiscript` response cache and the affected
  `<lang>.json` caches, then `Retry missing languages once` re-runs the action
  for those locales only (fresh process + fresh prompt hash, not a replay).
  A hard pass afterwards closes the gate. The verifier lives in
  `$RUNNER_TEMP`, so no fourth generated file is added.
- New `env.ALLOW_PARTIAL_TRANSLATIONS` (default `"true"`): if a locale is still
  missing after the retry, publish the successful locales with a warning
  instead of losing all of them because of one locale. Set `"false"` for strict
  all-or-nothing behaviour; both modes print the missing list and write it to
  the Step Summary.
- New **`Verify destination layout`**: after remap, every staged content file
  must live in `<content_root>/<collection>/<lang>/<slug>.md` (e.g.
  `src/content/blog/fr/<slug>.md`). `remap-translations.sh` also asserts the
  destination directory name equals the target locale before writing, ruling
  out `.../blog/<slug>.fr.md`.
- The failure issue now mentions the `┌T000┐` echo / `No translations found`
  signature and the destination-layout check.

### Migration

- Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repo and
  commit the three regenerated files (template `0.4.2`). No Secret, CMS config
  or frontmatter changes are needed.
- The `<lang>.json` files in the `translation-logs-*` artifact are translation
  caches (source fragment → translation), useful for completeness and
  phrase-level quality checks; `{}` means zero strings for that locale. The
  final markdown files live in the per-locale folders, not in the artifact.

## 0.4.1

### Fixed

- **The translation engine never received the DeepSeek credentials and silently
  fell back to GitHub Models.** `pelikhan/action-continuous-translation@v0.2.11`
  exposes `openai_api_key`, `openai_api_base` and `model_alias` as action inputs,
  which GitHub injects into the container as `INPUT_OPENAI_API_KEY`, etc. The
  bundled GenAIScript 2.3.9, however, reads the OpenAI provider from
  **unprefixed** `OPENAI_API_KEY` / `OPENAI_API_BASE` and model aliases from
  `GENAISCRIPT_MODEL_<ID>`. With only `with:` inputs present,
  `host.resolveLanguageModel('translation')` found no usable provider and
  `genaisrc/src/models.mts` fell back to its hard-coded default
  `github:openai/gpt-4o`. No `github_token` was supplied either, so all 15
  locales logged `GitHub authentication required`, zero translated files were
  written, and genaiscript still printed `success` with exit code 0 — the
  workflow only failed later at `Verify translations were produced` with a
  misleading "15 missing translations / check the API key" message.
  Real symptom (a consumer repo, 2026-11-06): `Error connecting to translation model
github:openai/gpt-4o: GitHub authentication required`.
- The translate step now injects `OPENAI_API_KEY`, `OPENAI_API_BASE`,
  `GENAISCRIPT_DEFAULT_MODEL`, `GENAISCRIPT_MODEL_TRANSLATION` and
  `GENAISCRIPT_MODEL_VALIDATION` through step-level `env:` (which Docker actions
  do forward verbatim). The `with:` inputs remain for forward compatibility but
  are no longer the source of truth.
- Added `env.TRANSLATION_MODEL` (default `deepseek-flash`) and
  `env.OPENAI_API_BASE` so a retired model name can be changed in one place.
- Added a **Preflight translation credentials** step: fails immediately on a
  missing/invalid `DEEPSEEK_API_KEY` (HTTP 401/403 from `/models`), logs the
  configured model and endpoint, and warns when the model is absent from the
  provider's model list — instead of discovering a provider misconfiguration
  only after 15 failed locale runs.
- Failure output in `Verify translations were produced` and the auto-created
  issue now point at the preflight step and the `github:openai/gpt-4o` fallback
  signature first, rather than suggesting the API key as the default suspect.

### Migration

- Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repository
  and commit the three regenerated files (template version `0.4.1`). No CMS
  config, frontmatter or secret changes are required: `DEEPSEEK_API_KEY` stays
  exactly where it is.
- If DeepSeek renames its models, change `env.TRANSLATION_MODEL` and re-run the
  workflow; the preflight step prints the available model ids.

## 0.4.0

### Breaking changes

- **Translation is now opted into per file, not per collection.** The workflow
  no longer inspects CMS collections at all: `on.push.paths` is a single
  wildcard (`<content-root>/**/en/**`) covering every collection, and detect
  keeps only EN files whose frontmatter contains `autoTranslate: true`. An EN
  edit without that flag is an ordinary edit — no translation runs. Edits to
  non-EN locale files never trigger the workflow, so CMS-side translation
  edits are safe.
- `env.SKIP_COLLECTIONS` is gone from the generated workflow, and the
  `--collections` / `--skip-collections` CLI flags are removed. Collections no
  longer need `i18n: { save_all_locales: false, ... }` for this integration.
- **The default flipped to opt-in.** Files that used `autoTranslate: false`
  (an opt-out flag in 0.3.x) are now skipped unless the value is `true`.

### Added

- `env.OVERWRITE_MODE`: `all` (default) overwrites existing target-language
  files on every flagged EN change; `missing` only writes files that do not
  exist yet.
- A target-language file with `translateLock: true` in its frontmatter is never
  overwritten in either mode — that locale stays with the CMS.
- detect logs a concrete reason for every skipped EN file (no flag / draft /
  template) and prints the counts in `::warning::` annotations when nothing is
  left, so a zero-file run is never silent.

### Fixed

- The entire class of 0.3.7/0.3.8 collection-parsing bugs is gone: phantom
  `media_folder:` entries, a translated collection's name leaking into the skip
  list, and a trailing global `i18n` block (or a comment mentioning
  `initial_locales`) misclassifying the last collection. There is no collection
  parsing left in the CLI.

### Migration

1. Upgrade and re-run `pnpm exec astro-sveltia-pages init:i18n` in every
   consumer repository; commit the three regenerated files (template `0.4.0`).
2. Add a boolean field to every CMS collection's `fields` — and to
   `_template.md`, so new entries default to off — so editors can toggle it:
   `{ label: 'Auto-translate', name: 'autoTranslate', widget: 'boolean', default: false, i18n: 'duplicate' }`.
3. Existing EN files are **not** translated until `autoTranslate: true` is set
   on them. Do not enable the flag repository-wide in one go; batch backfills
   with `workflow_dispatch` + `force` + `scope`.
4. If some locales are human-maintained, use `OVERWRITE_MODE: "missing"` or add
   `translateLock: true` to those files. Otherwise every EN edit on a flagged
   file regenerates and overwrites all target locales.

---

## 0.3.7

### Fixed

- **CLI exited silently (status 0, no output) under pnpm.** `dist/cli.mjs` guarded
  its dispatch block with
  `fileURLToPath(import.meta.url) === process.argv[1]`. pnpm installs packages
  through a symlink (a junction on Windows), so Node resolves the ESM main module
  to its real `.pnpm` store path while `process.argv[1]` keeps the
  `node_modules/<pkg>` shim path. The strict string comparison failed, the whole
  dispatch block was skipped, and every command — including `init:i18n` —
  returned immediately with no log, no error and no generated files. The entry
  check now compares canonical real paths (case-insensitively on Windows), which
  also covers `..` segments and drive-letter differences.
- **Unknown subcommands were silently handled as `init`.** They now print
  `Unknown command: <name>`, list the available commands and exit 1. Added
  `--help` / `-h` usage output; `init:i18n` (and `init --i18n`) is documented as
  a first-class command. This satisfies the "never fail silently" requirement
  independently of the symlink bug.
- README (EN / zh-CN) now documents the expected output of a successful
  `init:i18n` run, of `--check`, and the "no output means the CLI never ran"
  diagnostic.
- Regression tests spawn the built CLI through a symlinked `dist` path and assert
  it is no longer silent.

### Migration

- **Re-run `pnpm exec astro-sveltia-pages init:i18n` after upgrading to 0.3.7.**
  `I18N_TEMPLATE_VERSION` follows the package version, so the three generated
  files committed by 0.3.6 consumers are now stamped `0.3.6` and
  `init:i18n --check` reports them as stale. The workflow content itself is
  unchanged; this is the standard post-upgrade step.
- Consumers still on 0.3.6 who hit the silent exit can work around it with
  `node node_modules/astro-sveltia-pages/dist/cli.mjs init:i18n`. Note that
  `Already up to date` printed around a `pnpm exec` call comes from pnpm's
  dependency check, not from the CLI.

---

## 0.3.6

Bug-fix release for the _upgrade detection_ introduced in 0.3.5. A real CI log
from a consumer repository (run `<run-id>`, 2026-11-06) showed
that a site can install 0.3.5 and still run the committed **0.3.4** workflow
snapshot. The resulting failure was indistinguishable from an API-key problem.

### Diagnosis (from the supplied logs)

- `detect` found 1 English source and produced 1 shard.
- `translate` passed `src/content/blog/en/<slug>.md` straight to
  `pelikhan/action-continuous-translation@v0.2.11`. That action filters out any
  path containing a two-letter locale directory (`/\/[a-z]{2,2}(-[a-zA-Z]{2,3})?\//`),
  so it logged `No files or not matching languages selected.` and
  `genaiscript: cancelled` (exit code 0).
- `remap` moved 0 files, the self-check saw no translation changes and skipped
  the commit, then the host-side `mkdir -p .genaiscript/cache` failed with
  `mkdir: Permission denied` because the Docker action created that directory as
  root. `publish` found no batch branch and opened an issue that only suggested
  checking `DEEPSEEK_API_KEY`, rate limits and the self-check.
- None of the 0.3.5 steps were present (no `Verify i18n template version`, no
  staging, no `Verify translations were produced`, no ownership reclaim, no
  publish-side failure gate). **Root cause: upgrading the npm dependency does not
  replace the committed workflow snapshot.** 0.3.5 only detected this on channels
  the user has to invoke locally (`astro dev` / `astro build`, `init:i18n --check`)
  — a CMS-driven content push never runs either of them.

### Fixed

- **CI-side stale-template gate.** The generated workflow now carries a
  `TEMPLATE_VERSION` env value and a `Verify i18n template version` step in
  `detect`. It resolves the actually installed package version from
  `pnpm-lock.yaml` / `package-lock.json` / `yarn.lock`, then
  `node_modules/astro-sveltia-pages/package.json`, then `package.json`, and fails
  immediately with an `::error::` plus the exact fix command when it does not
  match the workflow's template stamp. A bare `^0.3.x` range falls back to a
  non-fatal `major.minor` comparison so it cannot produce false positives.
- **Actionable failure issue.** The automatic issue now prints the template
  version and names the two symptoms from the stale-workflow log, so the next
  failure points at the snapshot rather than at the API credentials.
- **`init:i18n --check` no longer fails on repositories that never enabled
  i18n.** `inspectI18nTemplates` reports `outdated: true` when all three files
  are missing; the build-time check already guards on `status.enabled`, but the
  CLI gate did not, so it was unusable as a blanket CI check.
- **Per-shard translation cache.** The `actions/cache` key and `restore-keys`
  prefix now include `${{ matrix.i }}`. Previously all parallel shards restored
  the same cache and each saved a cache containing only its own translation
  records, so the next run recovered just one shard's incremental state and
  re-translated the rest.
- `check:templates` and the template tests guard all of the above, plus the
  0.3.5 invariants.

### Migration (from 0.3.5)

- **Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repository
  and commit the three regenerated files.** This is mandatory — the log above
  proves that a dependency bump alone leaves the broken workflow in place. From
  0.3.6 onwards, forgetting this step fails the next translation run with an
  explicit version mismatch instead of a silent zero-translation run.
- No CMS config or secret changes are required.

---

## 0.3.5

Critical fix release for the shipped i18n translation workflow. 0.3.4 shipped a
workaround for the upstream file filter but it was never validated in a real CI
run; several defects meant that even a freshly generated workflow could produce
zero translations.

### Fixed

- **Hidden staging directory.** The staging directory used by the workflow was
  `.i18n-staging` (dot-prefixed). GenAIScript's file glob ignores dot directories,
  so `pelikhan/action-continuous-translation` received no files and aborted with
  `No files or not matching languages selected.` The generated workflow now uses
  a plain `i18n-staging/` directory, plus a pre-flight check that rejects any
  staged path containing a two-letter locale segment or a `.{lang}.md` suffix.
- **Docker root ownership.** The translation action runs as root and creates
  `.genaiscript/`; the following `mkdir -p .genaiscript/cache` step failed with
  `mkdir: Permission denied`, failing the whole translate job. Ownership of all
  generated directories is now reclaimed with `sudo chown` and cleanup uses a
  `sudo` fallback. No host-side `mkdir` remains.
- **Silent green runs.** `genaiscript: cancelled` exits 0, so a run with zero
  translations previously finished successfully. A `Verify translations were
produced` step now asserts that every (source file × target language) output
  exists and is non-empty, and a `Fail when no translations were published` gate
  fails the publish job. Failures still open an issue, now with an actionable
  checklist.
- **`remap-translations.sh` used `git mv` on untracked staging files**, which
  fails with `not under version control`. It now uses plain `mv` (the workflow's
  `git add -A` picks the files up), excludes English sources via a `.sources`
  manifest, validates languages against `TARGET_LANGS` instead of a loose regex,
  and fails when nothing was mapped.
- **Wrong translation cache path.** The cache restored `.genaiscript/cache`,
  while pelikhan writes its incremental caches to `<translations_dir>/<lang>.json`.
  The workflow now sets `translations_dir: i18n-translations` explicitly and
  caches that directory.
- **Unpinned upstream action / retired model.** `pelikhan/...@v0` is now pinned
  to `@v0.2.11`; `filename_template` is set explicitly so remap cannot drift.
  The model id is now `deepseek-flash` (`deepseek-v4-flash` has been retired by
  DeepSeek).
- **`init:i18n` locale parsing.** The object-form regex `/locale:/` also matched
  the tail of `default_locale: "en"`, so an array-form `locales: ["en","fr"]`
  resolved to just `["en"]` and the command aborted with "no target languages".
  Both the CLI and the workflow validator now require a token boundary and match
  only the standalone `locales:` key.
- **The generated workflow's detect step** read frontmatter of deleted files
  without checking existence, which could crash `sh()` on a removal-only push.
  It now guards with `fs.existsSync`.
- **Pre-seeded staging files defeated the failure gate.** The staging step copied
  existing translations into the staging directory. pelikhan never reads target
  markdown (its incremental state lives in `translations_dir/<lang>.json`), so
  those copies made `Verify translations were produced` pass even on a run that
  produced nothing — reintroducing the silent green run. Staging now contains only
  English sources.
- **Locale codes with uppercase region segments.** pelikhan renders `{{lang}}`
  with `to.toLowerCase()`, so `zh-CN` produces `{slug}.zh-cn.md`. Verification and
  `remap-translations.sh` compared against the raw `TARGET_LANGS` string and could
  not find those files. Both now normalize case for matching, and remap maps the
  lowercased code back to the exact locale string from the Sveltia config when
  writing into `multiple_folders` directories.

### Added

- **Generated-file version stamping and upgrade detection.** All three generated
  files carry an `astro-sveltia-pages i18n template vX.Y.Z` marker. Re-running
  `init:i18n` now automatically upgrades outdated generated files (backing the
  previous copy up as `*.bak`) instead of silently skipping them; the
  user-editable `i18n/glossary.md` is never auto-overwritten. This fixes the
  root cause of "I upgraded the package but translation is still broken": the
  generated workflow in the consumer repo is a committed snapshot and a
  dependency bump never updates it.
- **`init:i18n --check`** — a CI-friendly guard that exits non-zero when any
  generated file is missing or older than the current package.
- `check:templates` now asserts the presence of every 0.3.5 workflow fix and
  rejects known-broken 0.3.4 constructs (hidden staging dir, retired model id,
  host-side `.genaiscript` mkdir).
- **Build-time upgrade warning.** `astro dev` / `astro build` now compare the
  installed package version with the stamps on the three committed i18n files
  and print a prominent upgrade notice when they are stale. This is exactly
  what a user runs right after `pnpm up`, so the notice reaches people who never
  open the README. New option `i18nTemplateCheck: "warn" | "error" | "off"`
  (default `warn`); `"error"` fails the build and doubles as a CI gate. The
  check stays silent when i18n was never initialised.
- **Self-reporting workflow.** Every run logs the template version it was
  generated from (`Report i18n template version`), so a stale workflow is
  obvious in the Actions log. `init:i18n --check` now renders the same canonical
  notice with the exact fix command instead of a generic error.
- **pnpm-first commands.** All user-facing examples, generated file headers and
  CLI output use `pnpm exec astro-sveltia-pages ...`.

### Migration (from 0.3.4)

- **Re-run `pnpm exec astro-sveltia-pages init:i18n` in every consumer repository.**
  This is mandatory: upgrading the dependency alone does not replace the
  committed `.github/workflows/i18n-translate.yml`, `i18n/glossary.md` or
  `scripts/remap-translations.sh`. The command detects the old files, upgrades
  them and leaves `*.bak` backups for review (delete them or add to
  `.gitignore`).
- Optionally add `pnpm exec astro-sveltia-pages init:i18n --check` to CI so a future
  dependency upgrade cannot leave stale templates unnoticed.
- No CMS config changes are required. Commit messages must still avoid
  bracketed CI-skip markers (`[skip ci]` etc.).

---

## 0.3.4

### Added

- Productized the i18n auto-translation workflow so consumers no longer copy files
  by hand. The three artifacts (`.github/workflows/i18n-translate.yml`,
  `i18n/glossary.md`, `scripts/remap-translations.sh`) are now shipped as templates
  under `templates/i18n/` and copied into `dist/templates/i18n/` by
  `vp run build:templates`, so they are included in the npm tarball.
- Added the `init:i18n` CLI command (also `init --i18n`). It reads the consumer's
  Sveltia CMS config (`sveltia-cms.config.mjs` by default; override with
  `--config`), extracts `i18n.default_locale`, `i18n.locales` (both
  `["en","fr"]` and `[{locale:"en"}]` forms) and each collection's `folder`,
  auto-fills the template placeholders (`__CONTENT_ROOT__`, `__COLLECTION_EN_PATH__`,
  `__TARGET_LANGS__`, `__CONFIG_FILE__`, `__SKIP_COLLECTIONS__`, `__I18N_STRUCTURE__`,
  `__PROJECT_NAME__`), and writes the three files. Existing files are skipped unless
  `--force` is passed, and the command prints the required `DEEPSEEK_API_KEY` secret
  and the mandatory Sveltia CMS settings.
- Worked around a `pelikhan/action-continuous-translation` compatibility bug in the
  shipped workflow: the action silently drops any file whose path contains a
  two-letter language directory (e.g. `/en/`) or a `.{lang}.` filename suffix, so
  Sveltia's `multiple_folders` English sources were being filtered out ("No files or
  not matching languages selected"). The workflow now stages English sources into a
  flat `.i18n-staging/` directory (no `/xx/` segment) before translation, seeds
  existing translations for incremental reuse, and remaps results back to the
  `multiple_folders` layout via `remap-translations.sh`.
- Documented the hard requirement that commit messages must never contain bracketed
  CI-skip markers (`[skip ci]`, `[ci skip]`, etc.): on GitHub Actions + Cloudflare
  Pages such a marker skips the entire push's workflow **and** the CF deployment.

### Changed

- `check:templates` now validates that each i18n template still carries its required
  placeholders before the package is built.

---

## 0.3.3

Maintenance release that bundled the i18n translation-workflow hardening that
followed 0.3.2 and pinned the correct DeepSeek model alias:

- Pinned `model_alias: "translation: openai:deepseek-v4-flash"` and documented the
  `DEEPSEEK_API_KEY` secret and the DeepSeek OpenAI-compatible endpoint.
- Change detection now skips draft entries (`draft: true`) and template files, and
  preserves existing human-edited translations (only updating segments whose English
  source changed).
- Added a CMS-toggleable `autoTranslate` field and a `workflow_dispatch` `scope` input
  for batched, incremental bootstrap of existing (pre-populated) sites.
- Hardened the publish flow: `.genaiscript/cache` restore, failure alerting via
  auto-created issues, single-source-of-truth locale validation, `authors` excluded
  from translation, and `force-with-lease` push retries.

---

## 0.3.2

### Added

- Added an opt-in GitHub Actions workflow (`.github/workflows/i18n-translate.yml`)
  that automates multilingual translation so Sveltia CMS editors maintain only the
  English source. It reuses `pelikhan/action-continuous-translation` (remark AST
  parsing, incremental translation, caching, quality validation) to translate
  changed English Markdown into the 15 target languages and opens a translation
  pull request.
- Added `i18n/glossary.md` (brand/product terms kept untranslated across locales)
  and `scripts/remap-translations.sh` (maps the action's default
  `content/{collection}/en/{slug}.{lang}.md` output to Sveltia's
  `multiple_folders` layout `content/{collection}/{lang}/{slug}.md`).

### Changed

- Documented the recommended Sveltia CMS setup for this workflow in the workflow
  header and supporting files: set `i18n.save_all_locales: false` (or
  `initial_locales: [en]`) so the CMS commits only the English source, and mark
  `slug`/image-path fields as `i18n: duplicate` so they are never sent for
  translation.
- Enabled the bundled `example` as an end-to-end dogfood for this workflow:
  added a 16-locale Sveltia `i18n` config (`multiple_folders`,
  `default_locale: en`, 15 target locales), set `save_all_locales: false` and
  `initial_locales: [en]` on the `authors`/`posts` collections, marked
  non-translatable fields (`name`, `avatar`, `date`, `author`, `draft`, `cover`)
  as `i18n: duplicate`, moved sample content under `en/` folders, and pointed
  `sveltiaLoader` at `locale: "en"`. Pushing to `main` on an `en/` file now
  triggers the translation workflow.
- Enabled Sveltia Editorial Workflow on the `posts` collection in the example
  (`publish_mode: "editorial_workflow"`): a CMS save opens a
  `cms/posts/[slug]` pull request without touching `main`, so deployment and the
  translation workflow only run after the entry is published. `authors` and
  singletons remain in the default `simple` mode.
- Reworked the translation workflow's publish flow so it self-checks and publishes
  **directly to `main`** (`PUBLISH_MODE: "commit"`, the new default) instead of
  only opening a PR. Translations now go live automatically on publish with no
  second CMS action; set `PUBLISH_MODE: "pr"` to keep a human merge gate. Added a
  serial `concurrency` lock (`cancel-in-progress: false`) so rapid multi-post
  publishes queue and run one at a time, avoiding translation-API rate-limit
  storms and mid-run cancellations. The publish step verifies no target-locale
  file is empty before committing.
- Added two opt-out switches for translations: a global `AUTO_TRANSLATE` env
  (`false` pauses all translation) and a per-entry frontmatter flag
  `autoTranslate: false` (set in the CMS) that excludes a single entry from
  translation. Both are applied during change detection so a skipped entry still
  publishes in English but is not auto-translated; it can be back-filled later via
  `workflow_dispatch` (force). The translate step is skipped entirely when no
  files remain.
- Added a `scope` input to `workflow_dispatch` so an existing (pre-populated) site
  can be translated incrementally in batches (e.g. `scope: posts` then
  `scope: products`) instead of one giant run. Existing EN files in `main` never
  auto-trigger translation; bootstrap them via the manual dispatch with `force` +
  `scope`. Runs resume incrementally (existing translations in the repo are read and
  only gaps are filled), so an interrupted batch can be re-run safely.
- Added an `autoTranslate` boolean field to the `posts` and `authors` collections
  in the example so the opt-out is toggleable from the CMS UI (defaults to `true`).
- The change-detection step now also skips **draft** entries (frontmatter
  `draft: true`) and **template** files (`_template.md`, `template.md`, or files
  under `templates/` / `_templates/`) so they are published in English but never
  sent for translation. Added an instruction telling the translation model to
  preserve existing human-edited translations and only update segments whose
  English source changed (prevents CI from clobbering manual fixes to translations).
- Switched the translation workflow's default engine to **DeepSeek** (OpenAI-compatible
  endpoint `https://api.deepseek.com`) via `openai_api_key`/`openai_api_base` and
  `model_alias: "translation: openai:deepseek-v4-flash"`. `deepseek-v4-flash` is the
  non-thinking tier (cheapest, low latency, 128K context) and the right fit for
  bulk Markdown translation; `deepseek-v4-pro`/`reasoner` are excluded as they add
  cost/latency with no translation benefit. GitHub Models remains a commented
  fallback. Credentials live in repo Secrets (`DEEPSEEK_API_KEY`); Baidu Translate
  is documented as a non-LLM fallback that cannot drive pelikhan directly.
- Hardened and optimized the translation workflow (0.3.2 follow-up):
    - **Detect → matrix-translate → publish** pipeline. The translate stage now runs
      in parallel **matrix shards** of `CHUNK_SIZE` files, so a large `force` bootstrap
      no longer risks the 6-hour timeout or a single oversized parameter set; disjoint
      shards commit to one shared `i18n/batch-<run>` branch and are merged once.
    - **(1) Cache restored**: `.genaiscript/cache` is now restored via `actions/cache`
      so incremental translation state persists across runs (faster, cheaper tokens).
    - **(2) Failure alerting**: if any translate/publish step fails, an issue is
      auto-created (`labels: i18n, ci-failure`) so silent failures are surfaced
      instead of going unnoticed in the Actions log.
    - **(3) Single-source-of-truth validation**: the Sveltia config's `locales` must
      match the workflow's `TARGET_LANGS`; a mismatch fails the run with a clear diff
      (point `CONFIG_FILE` at your config). Set once, never drift.
    - **(4) `authors` excluded from translation**: the push trigger now watches only
      `posts/**/en/**`, and `SKIP_COLLECTIONS: authors` guards force-mode too. Removed
      the misleading `autoTranslate` field from `authors` (kept on `posts`).
    - **(5) Fixed the remap script's `multiple_files` handling**: pelikhan always emits
      under `en/`, so both layouts now move the translation out of `en/` (folders →
      `{lang}/`, files → collection root). The previous "no move needed" comment was wrong.
    - **(6) Hardened publish**: `git push --force-with-lease` + retry loop against
      `origin/main` (and per-shard against the batch branch) prevents rebase/push races
      when `main` moves while a run is in flight.

---

## 0.3.1

### Added

- Promoted 13 commonly used Sveltia CMS options to first-class integration
  options, so they no longer need `extraConfig`: `singletons`,
  `assetCollections`, `i18n`, `readonly`, `showPreviewLinks`, `displayUrl`,
  `logoutRedirectUrl`, `editor`, `publishMode`, `fieldDefaults`, `output`,
  `slug`, and `logoUrl`. Each is type-checked and forwarded to the matching
  Sveltia config key.
- Documented `readonly`, `singletons`, and `i18n` usage with examples in both
  `README.md` and `README.zh-CN.md`.

### Changed

- Pinned the default Sveltia CMS version to `0.256.1` (previously `latest`)
  via `DEFAULT_SVELTIA_VERSION`, so the admin UI is reproducible instead of
  tracking the latest unpkg release. Override with `sveltiaVersion` only to
  upgrade deliberately.
- Bumped the `@sveltia/cms` type dependency from `^0.248.1` to `^0.256.1` to
  match the pinned runtime version and remove the type/runtime drift.

### Removed

- Dropped the `locale` option. It was forwarded to Sveltia's `config.yml` but
  Sveltia has no `locale` config key (the value was silently ignored); the CMS
  UI language follows the browser. The `DEFAULT_LOCALE` constant and the
  `config.locale` generation were also removed.

### Migration (from 0.2.x)

- If you used the `locale` option, remove it — the CMS UI language now follows
  the browser automatically.
- No other action required; the 13 promoted options are additive and the
  pinned Sveltia version is a safe default.

---

## 0.3.0

Security and consistency release.

### Security

- **Token handover is now bound to a fixed origin.** The success page posts the
  GitHub token only to the configured `CMS_ORIGIN` via
  `window.opener.postMessage(message, cmsOrigin)` — never to `"*"`. An attacker
  page that opens the auth popup can no longer receive the token. The receiving
  CMS must still verify `event.origin === CMS_ORIGIN`.

### Behavior changes

- **`CMS_ORIGIN` is now required.** It must be an `https` origin (or
  `http://localhost` for local dev). The auth endpoint returns `500` when it is
  missing or invalid. Set it in the platform dashboard and re-run
  `astro-sveltia-pages init`.
- **EdgeOne client IP now trusts only `request.eo.clientIp`.** The previous
  `x-forwarded-for` / `eo-client-ip` header fallbacks were removed because they
  can be client-spoofed, which let an attacker rotate the per-IP rate-limit key
  and bypass throttling. When the runtime does not expose the IP, the bucket
  falls back to `unknown`.

### Features / refactor

- **Single auto-detecting template.** `astro-sveltia-pages init` now copies one
  self-contained `auth.js` (using `autoAdapter`, which detects Cloudflare vs
  EdgeOne per request) into `functions/` or `edge-functions/` based on
  `--platform`. The old per-platform templates are gone. A fallback to the old
  path is kept for packages built before 0.3.0.
- **Rate limiter bounds memory.** `createRateLimiter` now evicts the
  soonest-to-expire bucket when it exceeds `MAX_TRACKED_CLIENTS`, so a
  key-rotating client cannot grow memory without bound.
- **Narrower public API.** `astro-sveltia-pages/functions` exports only the
  stable surface (`createAuthHandler`, `signState`, `verifyState`, the
  `Platform*` types). Adapters, crypto and rate-limit helpers moved to
  `astro-sveltia-pages/functions/internal` (not stable; may change in any
  release).

### Tooling

- Added `check:templates` (rebuild templates, fail on drift) and a CI workflow
  that runs check + test + `check:templates` + build.

### Migration (from 0.2.x)

| 0.2.x / 0.2.6                                             | 0.3.0                                                                                                                                                                                                                        |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Token posted to `window.opener` with `targetOrigin:"*"`   | Token is posted **only** to the configured `CMS_ORIGIN` (`https`/`localhost`). `CMS_ORIGIN` is now **required** — the auth endpoint returns `500` if it is missing or invalid. Re-run `astro-sveltia-pages init` and set it. |
| EdgeOne client IP read from `x-forwarded-for` fallback    | EdgeOne now trusts only `request.eo.clientIp`; the `x-forwarded-for` fallback was removed (it could be spoofed, bypassing rate limiting).                                                                                    |
| Two generated templates (`functions/`, `edge-functions/`) | A single self-contained `auth.js` is generated and copied to the right directory by `init --platform`.                                                                                                                       |
| `astro-sveltia-pages/functions` exposed many internals    | Only stable APIs (`createAuthHandler`, `onRequest`, `signState`, `verifyState`) and a few public types are top-level exports; crypto/rate-limit/detect helpers moved to `astro-sveltia-pages/functions/internal`.            |

After upgrading, re-run `pnpm exec astro-sveltia-pages init` to refresh the template and set `CMS_ORIGIN` in the platform dashboard.

---

## 0.2.6

### Added

- Added EdgeOne Pages support.
- Split the OAuth runtime into a platform adapter layer
  (`PlatformAdapter`, `cloudflareAdapter`, `edgeoneAdapter`, `autoAdapter`).
- Replaced random CSRF state with a signed, timestamped state
  (`signState`/`verifyState`).
- Added a per-isolate rate limiter.

### Migration (from 0.2.x)

| 0.2.x                                      | 0.2.6                                                                                                                                                                       |
| ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `functions/auth.js` (hand-maintained copy) | Still the Cloudflare entry point, but generated from `src/functions` by `vp run build:templates`. Run `pnpm exec astro-sveltia-pages init` again to refresh it.             |
| —                                          | New: `edge-functions/auth.js` for EdgeOne Pages, created by `astro-sveltia-pages init --platform edgeone`.                                                                  |
| —                                          | New: `platform` option (`"cloudflare"` \| `"edgeone"`) and `astro-sveltia-pages/functions*` exports.                                                                        |
| CSRF `state` was a random value            | The state is now `timestamp.HMAC-SHA256(timestamp, clientSecret)` with a 10 minute TTL, verified with a timing-safe comparison. The OAuth App callback URL does not change. |
| No rate limiting                           | The auth endpoint is rate limited per client IP (30 requests per minute per isolate).                                                                                       |

Existing Cloudflare deployments keep working: the callback URL stays `{siteUrl}/auth` and the environment variables are unchanged. Copy the new template over `functions/auth.js` to pick up the signed state and the rate limit.

---

## 0.2.5

### Changed

- Removed the built-in OAuth routes and the injected admin page in favor of
  generated static files plus an auth template.

### Migration (from 0.2.x)

| 0.2.x                                                               | 0.2.5                                                                                                                                  |
| ------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| `oauth: true/false` (Astro API routes `/api/auth`, `/api/callback`) | Removed. Run `pnpm exec astro-sveltia-pages init` and host `functions/auth.js` on Cloudflare Pages.                                    |
| `./routes/auth`, `./routes/callback`, `./admin.astro` exports       | Removed. Nothing to import; the admin UI is generated at build time.                                                                   |
| `route: "/cms"`                                                     | Removed. The admin UI is always generated at `/admin/`. Add a `_redirects` rule (`/cms/* /admin/:splat 301`) if you need the old path. |
| `title: "..."`                                                      | Renamed to `appTitle`.                                                                                                                 |
| `config: { backend, media_folder, ..., collections }`               | Split into top-level options (`repo`, `branch`, `mediaFolder`, ...) plus `extraConfig` for anything else.                              |
| —                                                                   | New: `r2` option generates `media_libraries.cloudflare_r2`.                                                                            |
| —                                                                   | New: `sveltiaVersion` controls the unpkg version of the CMS script.                                                                    |
