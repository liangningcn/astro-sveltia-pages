# Compatibility matrix

This matrix describes **astro-sveltia-pages 0.6.7**. The workspace baseline is Astro **7.0.0** (declared peer floor) / **7.4.x** (workspace), Sveltia CMS **0.270.0** (pinned), Node **22**, and pnpm **11.10.0**.

Status meanings:

- **Verified** — covered by the automated gates in CI or the packed-consumer matrix.
- **Conditional** — works within a documented contract; verify your configuration.
- **Unsupported** — rejected with an explicit error or needs a different API.
- **Unverified** — not covered by an automated gate (e.g. live credentials).

The release gates are `pnpm run check`, `pnpm test`, `pnpm run check:templates`, `pnpm run build`, `node dist/cli.mjs init:i18n --check`, plus `scripts/check-packed-consumer.sh` in the publish workflow. The packed-consumer matrix installs the tarball with `file:` into a throwaway project at the Astro peer floor and the workspace version, under both npm and isolated pnpm.

## Deployment platforms (GitHub OAuth proxy)

The integration generates `/admin` (index.html + config.yml) at build time; the OAuth endpoint is a **separately generated** edge function via `astro-sveltia-pages init`. The runtime adapter is shared; only the deployment layout differs.

| Platform                   | `--platform` value | Generated auth artifact          | Status      | Contract                                                                                                                                                                                           |
| -------------------------- | ------------------ | -------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cloudflare Pages           | `cloudflare`       | `functions/auth.js`              | Verified    | `functions/` directory; five env vars (`GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ENVIRONMENT`, `SITE_URL`, `CMS_ORIGIN`). Template self-containment and no wildcard `postMessage` are CI-gated. |
| Cloudflare Workers (Astro) | `workers`          | `src/pages/auth.ts`              | Verified    | `@astrojs/cloudflare` adapter without `functions/`, or a wrangler `main` entry. Type-check needs `wrangler types` or `@cloudflare/workers-types`.                                                  |
| Cloudflare Workers (plain) | `workers`          | `workers-auth.js`                | Verified    | Self-contained module Worker; forward `/auth` to its `fetch`.                                                                                                                                      |
| EdgeOne Pages              | `edgeone`          | `edge-functions/auth.js`         | Conditional | `edge-functions/` directory or `@edgeone/astro`; env vars set in the EdgeOne dashboard. Shares the Cloudflare runtime adapter.                                                                     |
| Vercel                     | `vercel`           | `api/auth.js`                    | Conditional | `@astrojs/vercel` adapter or `vercel.json`; serverless function layout.                                                                                                                            |
| Netlify                    | `netlify`          | `netlify/edge-functions/auth.js` | Conditional | `@astrojs/netlify` adapter or `netlify.toml`; edge-function layout.                                                                                                                                |
| Deno Deploy                | `deno`             | `serve.js`                       | Conditional | `@astrojs/deno` adapter or `deno.json(c)`; Deno runtime globals.                                                                                                                                   |

`init` auto-detects the primary platform from the project and reports secondary targets. **Deployed code outranks config files** — a site pushed to two platforms keeps the deployed layout as primary. An explicit `--platform` always wins. `init` never overwrites an existing auth file. See [Platform detection](../README.md#platform-detection).

## i18n structures

Sveltia's three `i18n.structure` values interact with the loader's locale option. The generated admin config and the `sveltiaLoader(..., { locale })` call must agree.

| Structure          | Content layout                            | Loader contract                                                                                                 | Status                        |
| ------------------ | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| `multiple_folders` | `content/{collection}/{locale}/{slug}.md` | `locale` is **required**; the loader resolves `folder/{locale}`.                                                | Verified                      |
| `single_file`      | one file holds all locales                | Do not pass `locale`. Use `sveltiaLoader` for folder collections; file-backed collections store a JSON array.   | Conditional                   |
| `multiple_files`   | `content/{collection}/{slug}.{locale}.md` | One file per locale with a locale suffix; not the `folder/{locale}` shape. Use a native Astro loader if needed. | Unsupported by locale loading |

Collections can opt out of global i18n with `i18n: false` or `i18n: { save_all_locales: false, initial_locales: [...] }`; see the example config. The CI translation workflow (`i18n-translate.yml`) owns the non-default locales for `multiple_folders` collections — it is dogfooded by `init:i18n --check`.

## Content collections and formats

| Surface                                                  | Status      | Contract                                                                                                                          |
| -------------------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Folder collections with Markdown front matter            | Verified    | Default `yaml-frontmatter` (`---`); `toml-frontmatter` (`+++`) supported. Body is `entry.body`.                                   |
| One object per `.json` / `.yaml` / `.yml` / `.toml` file | Verified    | Format inferred from extension or explicit `format`; the whole file is ordinary data.                                             |
| `raw` format for folder collections                      | Verified    | Body loaded verbatim via the raw loader; default extension `.txt` (overridable). Not supported for file collections.              |
| File collections (one JSON array per collection)         | Verified    | Parsed into a keyed object so the array index becomes the entry ID. `locale` and `raw` are rejected for file collections.         |
| `json-frontmatter` (`{ }` delimiters)                    | Unsupported | Astro's parser only recognizes `---` and `+++`; use a `json` folder collection instead.                                           |
| `{{locale}}` folder placeholder                          | Unsupported | Rejected with an explicit error; use the `locale` option with `multiple_folders`.                                                 |
| Schema overrides via `defineCollection({ schema })`      | Verified    | An explicit schema takes precedence over generated types.                                                                         |
| Collection names in `sveltiaLoader("name")`              | Verified    | Generated `types.d.ts` narrows the argument to declared collection names; unknown names fail `tsc`.                               |
| Native `file()` / `glob()` loaders alongside the admin   | Conditional | The admin and the loaders are independent; register native loaders in `astro.config.mjs` with a schema matching the stored shape. |

## Admin generation and media

| Surface                                   | Status   | Contract                                                                                                                                 |
| ----------------------------------------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| `/admin/index.html` + `/admin/config.yml` | Verified | Written into the build output at build time (`dist/admin/`); the config carries a YAML schema hint.                                      |
| Cloudflare R2 external media library      | Verified | `r2` option generates `media_libraries.cloudflare_r2`; the secret key is entered in the CMS UI, never written to disk.                   |
| Sveltia CMS version                       | Verified | Pinned to `0.270.0` by default; override with `sveltiaVersion`. Upgrades are a reviewed change, not an automatic one.                    |
| `init:i18n --check` dogfood gate          | Verified | The committed workflow/glossary/remap stamps must match `I18N_TEMPLATE_VERSION`; a version bump without regenerating templates fails CI. |

## Validation boundaries

- The loader checks value shapes, required fields and collection/config structure. It does not reimplement the CMS editor's validation (patterns, min/max, uniqueness).
- Astro's generated JSON Schema describes data **after** loader transforms, not the bytes stored in CMS files.
- After `astro sync`, the injected ambient declaration narrows `sveltiaLoader("name")` to declared collection names. In that state the `astro-sveltia-pages/loader` subpath exposes only `sveltiaLoader`; import the other public types (`SveltiaLoader`, `SveltiaConfig`, `SveltiaEntryCollection`, `SveltiaField`) before sync, or widen the injected declaration. The packed-consumer gate checks the full type surface via its standalone (pre-sync) type check.
- Live Git-provider sign-in, editorial workflows and cloud-media writes are **Unverified** by automated gates; the OAuth template gates cover the token handover, not live provider accounts.

## Reproducing the checks

```sh
pnpm install --frozen-lockfile
pnpm run check && pnpm test -- --run && pnpm run check:templates && pnpm run build
node dist/cli.mjs init:i18n --check
# After packing a tarball:
bash scripts/check-packed-consumer.sh /path/to/astro-sveltia-pages.tgz
```
