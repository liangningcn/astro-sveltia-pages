# astro-sveltia-pages

English | [中文文档](README.zh-CN.md)

Sveltia CMS, wired into Astro with **zero hand-written CMS config**. Built for Cloudflare Pages, Cloudflare Workers, EdgeOne Pages, Vercel, Netlify and Deno Deploy.

- **One options object → CMS UI.** Generates `/admin/index.html` and `/admin/config.yml` into your build output from a single `sveltia({ ... })` call.
- **External media library.** Configures Sveltia's Cloudflare R2 media library, with the secret key entered in the CMS UI (never written to disk).
- **Production-ready OAuth.** Ships the exact GitHub OAuth edge function used in real deployments for Cloudflare Pages (`functions/auth.js`), EdgeOne Pages (`edge-functions/auth.js`), Cloudflare Workers (`src/pages/auth.ts` for Astro, `workers-auth.js` for a plain Worker), Vercel (`api/auth.js`), Netlify (`netlify/edge-functions/auth.js`) and Deno Deploy (`serve.js`), plus an `init` command that detects the platform and wires it up.
- **Typed content loader.** `astro-sveltia-pages/loader` reads the generated config and loads entries with automatic Zod schema generation.

## Contents

- [Installation](#installation)
- [Quick Start](#quick-start)
- [What gets generated](#what-gets-generated)
- [Configuration](#configuration)
    - [Options reference](#options-reference)
    - [Ejecting to manual config](#ejecting-to-manual-config)
    - [Authentication (GitHub OAuth)](#authentication-github-oauth)
    - [Cloudflare R2 Media Storage](#cloudflare-r2-media-storage)
- [Content Loader](#content-loader)
- [Guides](#guides)
    - [Multi-language (i18n)](#multi-language-i18n)
    - [Automated translation (i18n-translate)](#automated-translation-i18n-translate)
    - [Read-only mode](#read-only-mode)
    - [Singleton files](#singleton-files)
    - [Other promoted options](#other-promoted-options)
- [The generated `config.yml`](#the-generated-configyml)
- [Development](#development)
- [License](#license)

## Installation

```bash
pnpm add astro-sveltia-pages
```

> **⚠️ UPGRADING? READ THIS FIRST** — if you use the i18n auto-translation
> workflow, **every package upgrade requires re-running
> `pnpm exec astro-sveltia-pages init:i18n` in each site repository.** The three
> generated files (`.github/workflows/i18n-translate.yml`, `i18n/glossary.md`,
> `scripts/remap-translations.sh`) are committed snapshots: `pnpm up` does
> **not** replace them. Upgrading the dependency while running an old workflow
> makes translations fail silently and is extremely hard to diagnose.
>
> - Fix now: `pnpm exec astro-sveltia-pages init:i18n` (auto-upgrades, keeps `*.bak`)
> - CI gate: `pnpm exec astro-sveltia-pages init:i18n --check`
> - Since 0.3.6 the generated workflow checks its own template version against
>   the lockfile **inside CI** and fails with the exact fix command if they
>   diverge. Since 0.3.5 `astro dev` / `astro build` also print a prominent
>   warning when stale templates are detected. Pass
>   `i18nTemplateCheck: "error"` to the integration to fail the build instead,
>   or `"off"` to silence it.

## Quick Start

Register the integration in `astro.config.mjs`:

```js
import { defineConfig } from "astro/config";
import sveltia from "astro-sveltia-pages";

export default defineConfig({
    site: "https://example.com", // used as the CMS base_url when siteUrl is omitted
    integrations: [
        sveltia({
            repo: "my-org/my-site",
            branch: "main",
            mediaFolder: "public/images",
            publicFolder: "/images",
            collections: [
                {
                    name: "posts",
                    label: "Posts",
                    folder: "src/content/posts",
                    fields: [
                        { name: "title", widget: "string" },
                        { name: "date", widget: "datetime" },
                        { name: "draft", widget: "boolean", required: false },
                        { name: "body", widget: "markdown" },
                    ],
                },
            ],
        }),
    ],
});
```

Load the content with the bundled loader in `src/content.config.ts`:

```ts
import { defineCollection } from "astro:content";
import { sveltiaLoader } from "astro-sveltia-pages/loader";

const posts = defineCollection({ loader: sveltiaLoader("posts") });

export const collections = { posts };
```

## What gets generated

`astro build` produces the CMS from your options — you never edit the Sveltia config by hand:

```bash
astro build
# dist/admin/index.html   — CMS UI (loads Sveltia from unpkg)
# dist/admin/config.yml   — generated CMS config
```

Open `<your-site>/admin/` to use the CMS.

## Configuration

All configuration lives in the `sveltia({ ... })` options object. The integration turns it into a complete Sveltia `config.yml`.

### Options reference

| Option              | Type                                                                        | Default               | Description                                                                                                                                                                                                                                                           |
| ------------------- | --------------------------------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repo`              | `string`                                                                    | —                     | GitHub repository, `owner/name`. Required.                                                                                                                                                                                                                            |
| `branch`            | `string`                                                                    | `"main"`              | Branch CMS changes are committed to.                                                                                                                                                                                                                                  |
| `siteUrl`           | `string`                                                                    | Astro `site`          | Origin used as CMS `base_url`. Build fails when neither is set.                                                                                                                                                                                                       |
| `collections`       | `SveltiaCollection[]`                                                       | —                     | Mapped 1:1 into the CMS config. Required.                                                                                                                                                                                                                             |
| `r2`                | `object`                                                                    | —                     | Cloudflare R2 external media library (see [Media Storage](#cloudflare-r2-media-storage)).                                                                                                                                                                             |
| `mediaFolder`       | `string`                                                                    | `"public/images"`     | CMS `media_folder`.                                                                                                                                                                                                                                                   |
| `publicFolder`      | `string`                                                                    | `"/images"`           | CMS `public_folder`.                                                                                                                                                                                                                                                  |
| `appTitle`          | `string`                                                                    | `"Sveltia CMS"`       | Browser tab / login page title.                                                                                                                                                                                                                                       |
| `logo`              | `{ src, ... }`                                                              | —                     | CMS logo, forwarded as `logo`.                                                                                                                                                                                                                                        |
| `backendName`       | `string`                                                                    | `"github"`            | Git backend name.                                                                                                                                                                                                                                                     |
| `sveltiaVersion`    | `string`                                                                    | `"5.27.1"`            | Sveltia version loaded from unpkg, **pinned** for reproducibility (previously `"latest"`). Override only to upgrade deliberately.                                                                                                                                     |
| `extraConfig`       | `object`                                                                    | —                     | Escape hatch, shallowly merged into the generated config. Colliding keys override the generated value and emit one warning per key.                                                                                                                                   |
| `platform`          | `"cloudflare" \| "workers" \| "edgeone" \| "vercel" \| "netlify" \| "deno"` | auto-detected         | Deployment platform of the OAuth proxy. Only affects the deployment hint printed after `astro build`; the artifact is created by `astro-sveltia-pages init`, which detects the platform when `--platform` is omitted (see [Platform detection](#platform-detection)). |
| `singletons`        | `unknown[]`                                                                 | —                     | Singleton files, forwarded as `singletons`.                                                                                                                                                                                                                           |
| `assetCollections`  | `unknown[]`                                                                 | —                     | Asset collections, forwarded as `asset_collections`.                                                                                                                                                                                                                  |
| `i18n`              | `object`                                                                    | —                     | Global i18n options, forwarded as `i18n`.                                                                                                                                                                                                                             |
| `readonly`          | `boolean`                                                                   | `false`               | Make the whole CMS read-only, forwarded as `readonly`.                                                                                                                                                                                                                |
| `showPreviewLinks`  | `boolean`                                                                   | — (Sveltia: `true`)   | Show live/deploy-preview links; forwarded as `show_preview_links` **only when set**.                                                                                                                                                                                  |
| `displayUrl`        | `string`                                                                    | —                     | URL linked from the UI, forwarded as `display_url`.                                                                                                                                                                                                                   |
| `logoutRedirectUrl` | `string`                                                                    | —                     | Post-logout redirect URL, forwarded as `logout_redirect_url`.                                                                                                                                                                                                         |
| `editor`            | `object`                                                                    | —                     | Editor view options, forwarded as `editor`.                                                                                                                                                                                                                           |
| `publishMode`       | `string \| object`                                                          | — (Sveltia: `simple`) | Publish mode, forwarded as `publish_mode` **only when set**.                                                                                                                                                                                                          |
| `fieldDefaults`     | `object`                                                                    | —                     | Default field options, forwarded as `field_defaults`.                                                                                                                                                                                                                 |
| `output`            | `object`                                                                    | —                     | Data output options, forwarded as `output`.                                                                                                                                                                                                                           |
| `slug`              | `object`                                                                    | —                     | Slug options for entries and assets, forwarded as `slug`. Sveltia deprecated collection-level `slug_length`; use `slug: { maxlength }` instead.                                                                                                                       |
| `logoUrl`           | `string`                                                                    | —                     | Entrance page / favicon logo URL, forwarded as `logo: { src }` — Sveltia deprecated the `logo_url` key; the option name is unchanged.                                                                                                                                 |

`collections` entries require `name`, `folder` and `fields`; every other Sveltia collection option (`create`, collection-level `slug`, `i18n`, `media_folder`, …) is passed through unchanged.

**Promoted options.** The 13 options below the `platform` row were previously only reachable through `extraConfig`. They are now first-class, type-checked, and forwarded to their matching Sveltia config key. Each is emitted **only when you set it** — the integration never overrides Sveltia's own defaults — so `—` in the Default column means "not emitted; Sveltia's default applies". `extraConfig` still works and can override any of them (with one warning per colliding key).

**Removed in 0.3.1:** the integration `locale` option was dropped. Sveltia has no `locale` config key (the value was silently ignored), and the CMS UI language follows the browser. The `locale` parameter on the **loader** — `sveltiaLoader(name, { locale })` — is unrelated and remains.

**Sveltia behavior changes to know about** (not controlled by this package; relevant when bumping `sveltiaVersion`):

- Since Sveltia v0.105.0 the Markdown widget's preview sanitization (`sanitize_preview`) defaults to `true` to defend against XSS. If you relied on rendering raw HTML in previews, set `sanitize_preview: false` on the field.
- Sveltia deprecated collection-level `slug_length` (use the global `slug: { maxlength }`) and the top-level `logo_url` key (use `logo: { src }` — the `logoUrl` option here is already forwarded to the new key).
- **Sveltia 5.0 removed** the deprecated `save_all_locales`, `omit_default_locale_from_filename`, `multiple_folders_i18n_root`, `automatic_deployments`, `yaml_quote`, collection `slug_length` and `{{fields._slug}}` options — a config still using them fails to load. Use `initial_locales`, `omit_default_locale_from_file_path`, `multiple_root_folders`, `skip_ci`, `output.yaml.quote`, global `slug.maxlength` and `slug: { editable: true }` respectively. This package's default `sveltiaVersion` is `5.27.1`; if you keep an older CMS version via `sveltiaVersion`, those older options still work there.
- **Build-time compatibility gate (0.7.1):** `sveltia()` validates the generated config before writing `admin/`. Removed Sveltia 5 options abort the build with the exact option path and replacement; unknown top-level keys (`locale`, `site_name`, …) and deprecated `logo_url` emit warnings. Explicitly pin `sveltiaVersion: "0.270.0"` to keep pre-5.0 options.

### Ejecting to manual config

When you need deep Sveltia customization or want to inspect the exact generated output, `eject` writes editable copies of `public/admin/config.yml` and `public/admin/index.html` into your repository:

```bash
pnpm exec astro-sveltia-pages eject --dry-run   # print both files, write nothing
pnpm exec astro-sveltia-pages eject             # refuse if targets already exist
pnpm exec astro-sveltia-pages eject --force     # overwrite existing files
```

The command reads the authoritative `.astro/integrations/astro-sveltia-pages/config.json` plus build metadata written by `astro build`, so the output is **byte-for-byte identical** to the generated `dist/admin/` files. Run `astro build` first; if the metadata is missing, pass `--app-title` and `--sveltia-version` explicitly rather than silently falling back to defaults.

**After ejecting, remove `sveltia()` from `astro.config`.** Otherwise `astro:build:done` overwrites `public/admin/` on the next build. To return to automatic generation, delete the two files and re-add the integration. `init:i18n` still recognizes `public/admin/config.yml` as a config candidate.

### Authentication (GitHub OAuth)

The package does not host OAuth endpoints itself. Instead it ships the exact edge function used in production by real deployments. The OAuth logic (state signing, token exchange, `postMessage` handover) is platform agnostic; only the runtime accessors differ, so the same implementation runs on Cloudflare Pages, Cloudflare Workers, EdgeOne Pages, Vercel, Netlify and Deno Deploy. The `init` command copies the matching template for the deployment platform: pass `--platform`, or omit it to let `init` detect the platform from the project (see [Platform detection](#platform-detection)). Cloudflare Pages, Cloudflare Workers and EdgeOne share one runtime adapter.

> **Security:** Since 0.3.0 the GitHub token is posted back **only** to the configured `CMS_ORIGIN` (`https`, or `http://localhost` for local dev) — never to `"*"`. An attacker page that opens the auth popup cannot receive it. The receiving CMS must still verify `event.origin === CMS_ORIGIN`. `CMS_ORIGIN` is **required**; the auth endpoint returns `500` when it is missing or invalid. Since 0.7.2 the token handover page also sends its own `Content-Security-Policy` that allows its inline script, so a wrapper that adds security headers only when missing (for example `default-src 'none'`) no longer breaks the sign-in. Since 0.7.3 the page also declares `Cross-Origin-Opener-Policy: unsafe-none`: a restrictive policy on that response severs the popup from the CMS window and causes the same symptom.

#### Cloudflare Pages

1. Run the init command from your project root:

    ```bash
    pnpm exec astro-sveltia-pages init --site-url https://example.com
    ```

    This will:

    - copy the OAuth template to `functions/auth.js` (never overwrites an existing file; exits non-zero with a message);
    - append `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ENVIRONMENT`, `SITE_URL` and `CMS_ORIGIN` to `.env.example` (existing keys are skipped, never duplicated);
    - print the GitHub OAuth App setup steps and the required callback URL (`{siteUrl}/auth`).

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the authorization callback URL `{siteUrl}/auth`.

3. Set the environment variables in the **Cloudflare Pages dashboard** (Settings → Environment variables):

    - `GITHUB_CLIENT_ID`
    - `GITHUB_CLIENT_SECRET`
    - `ENVIRONMENT=production` (tightens the OAuth CORS origin to your site)
    - `SITE_URL` (full origin of the production site, e.g. `https://example.com`; the auth function prefers it over the request origin so the OAuth origin stays consistent across custom domains, `*.pages.dev` preview domains and local `wrangler pages dev`)
    - `CMS_ORIGIN` (**required since 0.3.0**) — the origin the token is posted back to, e.g. `https://example.com`. Must be `https` (or `http://localhost` for local dev). This is the only origin allowed as the `postMessage` target; the receiver must still verify `event.origin === CMS_ORIGIN`.

4. Redeploy. The CMS login button now uses GitHub OAuth; Sveltia receives the token via `authorization:github:success:` postMessage (with an `#access_token=` fallback). The generated config uses `base_url: {siteUrl}` and `auth_endpoint: auth`, which is the route served by `functions/auth.js`.

#### Cloudflare Workers

Cloudflare Workers run the OAuth proxy inside the Worker that already serves your site — there is no `functions/` directory. `init` picks the artifact from the project type:

| Project                                                             | `init` writes                    | How `/auth` is served                                             |
| ------------------------------------------------------------------- | -------------------------------- | ----------------------------------------------------------------- |
| Astro with the `@astrojs/cloudflare` adapter (SSR or static output) | `src/pages/auth.ts`              | Astro server endpoint (`prerender = false`) inside the SSR Worker |
| Plain Worker (`main` in the wrangler config, no Astro project)      | `workers-auth.js` (project root) | Module Worker with a `default { fetch }` handler                  |

1. Run the init command from your project root. The platform is detected from the Astro adapter and the wrangler config:

    ```bash
    pnpm exec astro-sveltia-pages init --site-url https://example.com
    ```

    The same five variables are appended to `.env.example`, with the Workers dashboard named as the place to configure them.

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the authorization callback URL `{siteUrl}/auth`.

3. Set the environment variables in the **Cloudflare dashboard** (Workers & Pages → your Worker → Settings → Variables & Secrets) or with `wrangler secret put <NAME>`:

    - `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ENVIRONMENT=production`, `SITE_URL`, `CMS_ORIGIN` (see the Cloudflare Pages section for the exact meaning).

    Secrets belong in the dashboard or in `wrangler secret put`; never write them into `wrangler.jsonc`.

4. Plain Workers only: forward `/auth` from your Worker's `fetch` handler, or deploy `workers-auth.js` as its own Worker with the route `example.com/auth`:

    ```js
    import auth from "./workers-auth.js";

    export default {
        async fetch(request, env, ctx) {
            if (new URL(request.url).pathname === "/auth") {
                return auth.fetch(request, env, ctx);
            }
            // ...the rest of your Worker
        },
    };
    ```

5. Redeploy (a push to the production branch triggers Workers Builds, or run `wrangler deploy`). The CMS login button uses GitHub OAuth exactly like on Cloudflare Pages.

The generated `src/pages/auth.ts` imports `env` from `cloudflare:workers`, the way the Cloudflare adapter exposes bindings. `astro check` needs the Worker types to type-check that import: run `wrangler types`, or install `@cloudflare/workers-types`.

#### Platform detection

When `--platform` is omitted, `init` inspects the project (read-only) and prints the evidence it used, for example `Detected platform: Cloudflare Workers (Astro adapter @astrojs/cloudflare + wrangler.jsonc)`. Pass `--platform` to override the result. `init` never overwrites an existing auth file.

| Signal in the project (strongest first)                                                      | Detected platform                           | Generated file                           |
| -------------------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| wrangler config with `pages_build_output_dir`                                                | Cloudflare Pages                            | `functions/auth.js`                      |
| `@astrojs/cloudflare` adapter next to a non-empty `functions/` directory                     | Cloudflare Pages                            | `functions/auth.js`                      |
| `@astrojs/vercel`, `@astrojs/netlify`, `@edgeone/astro` or `@astrojs/deno` adapter           | Vercel, Netlify, EdgeOne Pages, Deno Deploy | matching file                            |
| `@astrojs/cloudflare` adapter without `functions/`, or a wrangler config with a `main` entry | Cloudflare Workers                          | `src/pages/auth.ts` or `workers-auth.js` |
| Non-empty `functions/` directory                                                             | Cloudflare Pages                            | `functions/auth.js`                      |
| Non-empty `edge-functions/` directory                                                        | EdgeOne Pages                               | `edge-functions/auth.js`                 |
| `vercel.json`, `netlify.toml`, `edgeone.json`, `deno.json` / `deno.jsonc`                    | Vercel, Netlify, EdgeOne Pages, Deno Deploy | matching file                            |
| wrangler config without a `main` entry, or none of the above                                 | Cloudflare Pages                            | `functions/auth.js`                      |

Deployed code outranks config files. A site pushed to both Cloudflare Pages and EdgeOne Pages keeps its `functions/` directory, so it is detected as Cloudflare Pages and EdgeOne Pages is reported as a secondary target: `Detected platform: Cloudflare Pages (functions/ directory found; dual deployment: edgeone.json (EdgeOne Pages) too, Cloudflare Pages is primary)`. `init` writes the auth file for the primary platform only; run it again with `--platform <name>` to add the second platform.

The same detection selects the deployment hint printed after `astro build`; set the `platform` option to pin it.

#### EdgeOne Pages

The EdgeOne Pages deployment is the same flow with two differences: the function lives in `edge-functions/` and the environment variables are configured in the EdgeOne dashboard.

1. Run the init command with the platform flag:

    ```bash
    pnpm exec astro-sveltia-pages init --platform edgeone --site-url https://example.com
    ```

    This copies the EdgeOne template to `edge-functions/auth.js` and writes the same five variables to `.env.example`. Without the flag the platform is detected from the project (see [Platform detection](#platform-detection)); `--platform cloudflare` forces the Cloudflare Pages layout.

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the authorization callback URL of the **EdgeOne domain**: `https://{your-edgeone-domain}/auth`.

3. Set the environment variables in the **EdgeOne Pages dashboard** (Project settings → Environment variables):

    - `GITHUB_CLIENT_ID`
    - `GITHUB_CLIENT_SECRET`
    - `ENVIRONMENT=production`
    - `SITE_URL` (full origin of the production site, e.g. `https://example.com`)
    - `CMS_ORIGIN` (**required since 0.3.0**) — see the Cloudflare section for the exact meaning; it is the only allowed `postMessage` target origin.

    The EdgeOne edge function reads them from the runtime `env` object, so they are injected by the platform — do not inline them into the bundle.

4. Build with the EdgeOne Astro adapter in `astro.config.mjs`:

    ```js
    import { defineConfig } from "astro/config";
    import edgeone from "@edgeone/astro";
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        output: "server",
        adapter: edgeone(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "edgeone", // selects the EdgeOne guidance and template
                collections: [
                    /* ... */
                ],
            }),
        ],
    });
    ```

5. Redeploy. The CMS login button uses GitHub OAuth exactly like on Cloudflare Pages.

#### Differences from the Cloudflare Pages deployment

| Topic                 | Cloudflare Pages                           | EdgeOne Pages                                                        |
| --------------------- | ------------------------------------------ | -------------------------------------------------------------------- |
| Function directory    | `functions/auth.js`                        | `edge-functions/auth.js`                                             |
| Entry point           | `export async function onRequest(context)` | `export async function onRequest({ request, env })` (+ `default`)    |
| Environment variables | `context.env`                              | `context.env`, falling back to the global `env` object               |
| Client IP             | `CF-Connecting-IP` header                  | `request.eo.clientIp` only (no header fallback; unknown when absent) |
| Rate limiting         | per-isolate, in-memory, best effort        | per-isolate, in-memory, best effort                                  |
| Astro adapter         | `@astrojs/cloudflare`                      | `@edgeone/astro`                                                     |

Both platforms rate-limit the auth endpoint **per isolate**: the counters live in the memory of the single isolate that serves the request, so the limit is best effort and resets when a request lands on another isolate. The client IP is used only as the rate-limit key — when a platform hides it, the adapter falls back to `unknown` and every such request shares one bucket.

If the IP cannot be determined on EdgeOne, the limit therefore degrades to a global limit for those requests. Keep `ENVIRONMENT=production` so that the CORS preflight only answers your own origin.

#### Vercel

Vercel Edge Functions run on the V8 runtime and expose env through `process.env`. The auth function lives in `api/auth.js`.

1. Run the init command with the Vercel flag:

    ```bash
    pnpm exec astro-sveltia-pages init --platform vercel --site-url https://example.com
    ```

    This copies the Vercel template to `api/auth.js` and writes the same env variables to `.env.example`.

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the callback URL `https://{your-vercel-domain}/auth`.

3. Set the environment variables in the **Vercel dashboard** (Project → Settings → Environment Variables):

    - `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `ENVIRONMENT=production`, `SITE_URL`, `CMS_ORIGIN` (see the Cloudflare section for the exact meaning).

4. Build with the Vercel Astro adapter:

    ```js
    import { defineConfig } from "astro/config";
    import vercel from "@astrojs/vercel/serverless"; // or `@astrojs/vercel/edge`
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        adapter: vercel(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "vercel",
                collections: [
                    /* … */
                ],
            }),
        ],
    });
    ```

The Vercel adapter reads the client IP from the platform-set `x-vercel-forwarded-for` / `x-vercel-ip` headers (trusted, not forgeable by the client).

#### Netlify

Netlify Edge Functions run on the Deno runtime and expose env through `context.env`, the global `Netlify.env` object, and `process.env`. The auth function lives in `netlify/edge-functions/auth.js`.

1. Run the init command with the Netlify flag:

    ```bash
    pnpm exec astro-sveltia-pages init --platform netlify --site-url https://example.com
    ```

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the callback URL `https://{your-netlify-domain}/auth`.

3. Declare the edge function in `netlify.toml`:

    ```toml
    [[edge_functions]]
    path = "/auth"
    function = "auth"
    ```

4. Set the environment variables in the **Netlify dashboard** (Site → Site configuration → Environment variables): same five variables as Cloudflare.

5. Build with the Netlify Astro adapter:

    ```js
    import { defineConfig } from "astro/config";
    import netlify from "@astrojs/netlify";
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        adapter: netlify(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "netlify",
                collections: [
                    /* … */
                ],
            }),
        ],
    });
    ```

The Netlify adapter reads the client IP from `context.ip` / `context.geo.ip` (runtime-set, trusted); the `x-forwarded-for` header is deliberately ignored to prevent rate-limit key forgery.

#### Deno Deploy

Deno Deploy runs on the Deno runtime and exposes env through `Deno.env.get()`. The auth function lives in `serve.js` at the project root.

1. Run the init command with the Deno flag:

    ```bash
    pnpm exec astro-sveltia-pages init --platform deno --site-url https://example.com
    ```

    This copies the Deno template to `serve.js`. The template is a no-op on non-Deno runtimes, so it is safe to keep in a shared codebase.

2. Create a GitHub OAuth App at <https://github.com/settings/developers> with the callback URL `https://{your-deno-deploy-domain}/auth`.

3. Set the environment variables in the **Deno Deploy dashboard** (Project → Settings → Environment Variables): same five variables as Cloudflare.

4. Point Deno Deploy at `serve.js` (either via the dashboard entry setting or `deno run --allow-net --allow-env serve.js`).

> ⚠️ **Deno Deploy IP caveat:** Deno Deploy does not expose a trusted, runtime-set client IP. The adapter falls back to the `x-forwarded-for` header, which a client can forge. This is the same trade-off every Deno Deploy OAuth proxy makes, but it means the per-IP rate limit is weaker on this platform than on Cloudflare, EdgeOne, Vercel or Netlify. Consider tightening `rateLimit` (see `createAuthHandler`) if you need a stricter bound.

#### Hosting the auth endpoint yourself

The platform adapters and the OAuth handler are exported by the package, so you can host the auth endpoint yourself:

```js
// functions/auth.js (Cloudflare Pages)
import { onRequest } from "astro-sveltia-pages/functions/cloudflare";

export { onRequest };
```

```js
// edge-functions/auth.js (EdgeOne Pages)
import { onRequest } from "astro-sveltia-pages/functions/edgeone";

export { onRequest };
```

```js
// your Worker entry (Cloudflare Workers)
import auth from "astro-sveltia-pages/functions/workers";

export default {
    async fetch(request, env, ctx) {
        if (new URL(request.url).pathname === "/auth") {
            return auth.fetch(request, env, ctx);
        }
        // ...the rest of your Worker
    },
};
```

`astro-sveltia-pages/functions` (stable API) exports `createAuthHandler()`, `signState()`, `verifyState()` and the `PlatformAdapter` types. Pass `platform: "cloudflare" | "edgeone" | "vercel" | "netlify" | "deno" | "auto"` to pin or auto-detect the platform per request.

The lower-level pieces — the platform adapters (`cloudflareAdapter`, `edgeoneAdapter`, `vercelAdapter`, `netlifyAdapter`, `denoAdapter`, `autoAdapter`, `detectAdapter`), the crypto helpers (`hmacSha256Hex`, `timingSafeEqual`), `createRateLimiter()` and `normalizeContext()` — live in `astro-sveltia-pages/functions/internal`. They are **not** part of the stable API and may change in any release; only import them if you need to build a custom adapter or handler.

#### Rate limiting on platforms without trusted client IP

The OAuth handler rate-limits by the platform-resolved client IP (30 requests / minute, per isolate, best effort). Deno Deploy has no trusted IP — `x-forwarded-for` can be forged by the client — and EdgeOne falls back to the shared `unknown` bucket when `request.eo.clientIp` is absent. `astro-sveltia-pages init --platform deno` / `--platform edgeone` prints this caveat explicitly.

When self-hosting `createAuthHandler`, you can supply an alternative bucket dimension or tighten the unknown bucket:

```ts
import { createAuthHandler } from "astro-sveltia-pages/functions";

const handler = createAuthHandler({
    rateLimit: {
        limit: 30,
        windowMs: 60_000,
        keyResolver: (request) => request.headers.get("x-api-key") ?? "unknown",
        unknownBucketLimit: 5, // separate, stricter bucket for "unknown" keys
    },
});
```

`unknownBucketLimit` defaults to `limit`, so behaviour is unchanged unless you set it; when set lower, unknown keys get their own counter and do not consume named-client quotas. **This option only takes effect in handlers you control** — already-copied `auth.js` / `serve.js` templates are static files and must be regenerated with `init` or replaced by your own entry point.

### Cloudflare R2 Media Storage

Pass the `r2` option to generate Sveltia's external media library config (`media_libraries.cloudflare_r2`). All four fields are required and validated at startup:

```js
sveltia({
    repo: "my-org/my-site",
    r2: {
        accountId: "your-cloudflare-account-id",
        accessKeyId: "your-r2-access-key-id",
        bucket: "my-r2-bucket",
        publicUrl: "https://pub-xxx.r2.dev", // or a custom domain
    },
    collections: [
        /* ... */
    ],
});
```

> **Important Security Note:**
> The R2 **Secret Access Key is never written into the config**. Sveltia CMS prompts users to enter it in the CMS UI on first access to the media library, and it is stored only in the browser's local storage.

Additional required setup (documented here, not generated):

- **R2 CORS**: allow your site origin in the Cloudflare dashboard (bucket → Settings → CORS policy) for `GET`, `PUT`, `DELETE` and `OPTIONS` with the `authorization` and `content-type` headers.
- **`publicUrl`** must be publicly accessible: use the bucket's `r2.dev` development URL or bind a custom domain to the bucket.

If your host sends a strict `Content-Security-Policy`, allow at least the following for `/admin/*` (the package does **not** generate headers):

- Scripts: `unpkg.com` (or `cdn.jsdelivr.net` if you swap the CDN)
- Connect: `api.github.com`, `github.com`, `raw.githubusercontent.com`, your R2 public domain, `unpkg.com`, `data:` and `blob:` (Sveltia fetches its inline default logo and generated PWA manifest)
- Images: `data:`, `blob:`, `https:` (media previews)

## Content Loader

`astro-sveltia-pages/loader` loads your CMS content into Astro with an automatically generated Zod schema, so you get type-safe entries without writing a schema by hand.

```ts
import { defineCollection } from "astro:content";
import { sveltiaLoader } from "astro-sveltia-pages/loader";

export const collections = {
    posts: defineCollection({ loader: sveltiaLoader("posts") }),
};
```

You can also pass a collection object directly instead of its name:

```ts
import { sveltiaLoader } from "astro-sveltia-pages/loader";

const posts = sveltiaLoader({
    name: "posts",
    label: "Posts",
    folder: "src/content/posts",
    fields: [{ name: "title", widget: "string" }],
});

export const collections = { posts: defineCollection({ loader: posts }) };
```

**Name-based lookup** reads the integration's generated `config.json` (inside Astro's `.astro/integrations/` directory) relative to the working directory. Run Astro from the site root with its default generated-files directory, or pass a collection object directly to the loader.

**Supported entry formats.** The loader supports every entry storage format Sveltia CMS can configure — not just Markdown folders:

| Collection type | `format`                                | Default extension | Notes                                                                   |
| --------------- | --------------------------------------- | ----------------- | ----------------------------------------------------------------------- |
| folder          | `frontmatter` (default when omitted)    | `md`              | Markdown with `---` / `+++` frontmatter.                                |
| folder          | `yaml-frontmatter` / `toml-frontmatter` | `md`              | Markdown with an explicit frontmatter delimiter.                        |
| folder          | `yaml` / `yml`                          | `yml`             | One YAML file per entry.                                                |
| folder          | `json`                                  | `json`            | One JSON file per entry.                                                |
| folder          | `toml`                                  | `toml`            | One TOML file per entry.                                                |
| folder          | `raw`                                   | `txt`             | One whole plain-text file per entry, loaded into a single `body` field. |
| file            | (any, except `raw`)                     | —                 | A single JSON array; each item is one entry, ID = 0-based array index.  |

The Zod schema is generated from the CMS `fields` either way; the `body` field is excluded only for frontmatter formats. An explicit `format` takes precedence and determines how files are parsed; `extension` only overrides the file suffix used to find them (and is used to infer a format when `format` is omitted). They should agree — see Sveltia's own format/extension rules.

A JSON folder collection — one `.json` file per entry:

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "notes",
            label: "Notes",
            folder: "src/content/notes",
            format: "json",
            fields: [
                { name: "title", widget: "string" },
                { name: "tags", widget: "list", required: false },
            ],
        },
    ],
});
```

```ts
const notes = defineCollection({ loader: sveltiaLoader("notes") });
```

A file collection — a single JSON array holding all entries:

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "links",
            label: "Links",
            file: "src/data/links.json",
            fields: [
                { name: "label", widget: "string" },
                { name: "url", widget: "string" },
            ],
        },
    ],
});
```

```ts
// Each array item becomes an entry whose ID is its 0-based index.
// The `locale` option is not supported for file collections.
const links = defineCollection({ loader: sveltiaLoader("links") });
```

A `raw` folder collection — one whole plain-text file per entry (e.g. an
`.astro` snippet or a `.json` config file edited as text). Define a single
`body` field, as Sveltia requires for `raw`:

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "snippets",
            label: "Snippets",
            folder: "src/snippets",
            format: "raw",
            extension: "astro",
            fields: [{ name: "body", widget: "code" }],
        },
    ],
});
```

```ts
// Each file's full text is available as entry.data.body; the entry ID is the
// file path relative to the folder, without the extension.
const snippets = defineCollection({ loader: sveltiaLoader("snippets") });
```

**Limitations:**

- Collections must have a non-empty `folder` or `file` plus a `fields` array. `files`-style collections (a list of unrelated files, each with its own fields), `{{locale}}` folder placeholders, and top-level list/key-value storage (`root: true`) are rejected.
- The `json-frontmatter` format is not supported: Astro's built-in glob parser only recognizes `---` and `+++` delimiters, not `{ }`. If you need JSON data, use a `json` folder collection (one `.json` file per entry) — that path is fully supported.
- File collections load each array item as an entry whose ID is the 0-based array index, matching Sveltia's position-based slugs. The `locale` option is not supported for file collections (all locales live in the same JSON array) and throws when passed.
- The `raw` format is supported for folder collections only: each file's full text becomes the single `body` field (default extension `txt`, override with `extension`). It requires a collection with a single `body` field, as Sveltia defines for `raw`. `raw` on a file collection is rejected (a file collection is a JSON array, not raw text).
- When `extension` is omitted, the loader uses `yml` for YAML (the `yml` and `yaml` format values are the same), `json` for JSON, `toml` for TOML, and `md` otherwise. Astro must have an entry parser registered for the selected extension; inferring an extension does not add a parser.
- Relations are converted to Astro references assuming the stored value matches the target entry ID and the CMS collection name matches the Astro collection key. Custom `value_field` mappings are not resolved.
- i18n structures other than `multiple_folders` are not supported.

Unsupported shapes fail with a stable error code (`E_UNSUPPORTED_COLLECTION_SHAPE`, `E_JSON_FRONTMATTER_FORMAT`, `E_UNEXPANDED_LOCALE_PLACEHOLDER`, `E_LOCALE_ON_FILE_COLLECTION`, `E_RAW_FORMAT_ON_FILE_COLLECTION`, `E_UNSUPPORTED_I18N_STRUCTURE`, `E_MISSING_LOCALE`, …), naming what was detected, a concrete replacement and a link to this section. If a relation field uses a custom Sveltia 5 `value_field` (other than `id`), the loader prints a one-time `W_RELATION_VALUE_FIELD` warning: stored values are still treated as entry IDs.

## Guides

### Multi-language (i18n)

Pass Sveltia's i18n options via the `i18n` option (or `extraConfig`, or per collection):

```js
sveltia({
    repo: "my-org/my-site",
    i18n: {
        structure: "multiple_folders",
        locales: ["en", "zh"],
        default_locale: "en",
    },
    collections: [
        /* ... */
    ],
});
```

Then load content per locale with the loader:

```ts
export const collections = {
    blog_en: defineCollection({ loader: sveltiaLoader("blog", { locale: "en" }) }),
    blog_zh: defineCollection({ loader: sveltiaLoader("blog", { locale: "zh" }) }),
});
```

#### Reference structure

Every multi-language deployment built with this package generates the same `config.yml` layout. Use it as the checklist when you compare your project against a reference site:

| Aspect           | Generated `config.yml`                                                                                                 | Set through                   |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| Collections      | One folder collection per content type, e.g. `folder: src/content/products`                                            | `collections`                 |
| Global i18n      | `i18n.structure: multiple_folders`, `i18n.locales: [en, …]`, `i18n.default_locale: en`                                 | `i18n`                        |
| Locale switcher  | Sveltia's locale switcher; every locale — **including the default locale** — is saved to `{folder}/{locale}/{slug}.md` | Sveltia (runtime)             |
| Field-level i18n | `i18n: duplicate` copies a shared field to every locale; `i18n: true` marks a translatable field                       | Field definitions             |
| Save behaviour   | Collection `i18n.initial_locales: [en]`: saving writes only the locale being edited                                    | Collection `i18n`             |
| Media            | Global and per-collection `media_folder` / `public_folder`                                                             | `mediaFolder`, `publicFolder` |

The options that produce it:

```js
sveltia({
    repo: "owner/site",
    mediaFolder: "public/images",
    publicFolder: "/images",
    i18n: {
        structure: "multiple_folders",
        locales: ["en", "es", "ar"],
        default_locale: "en",
    },
    collections: [
        {
            name: "products",
            folder: "src/content/products", // en/, es/ and ar/ each hold the same slugs
            media_folder: "../../public/images/products",
            public_folder: "/images/products",
            i18n: { initial_locales: ["en"] },
            fields: [
                { name: "title", widget: "string", i18n: true }, // translated
                { name: "slug", widget: "string", i18n: "duplicate" }, // shared
                { name: "body", widget: "markdown", i18n: true },
            ],
        },
    ],
});
```

Every build logs the generated layout as `CMS structure: collections: products (src/content/products, initial_locales: [en]); i18n: multiple_folders [en, es, ar], default_locale: en; media: public/images -> /images`, so the structure can be checked without opening `config.yml`.

**Notes:**

- If the CMS config uses `multiple_folders` but you forget to pass `{ locale: "..." }`, the loader throws an explicit error to prevent loading the wrong data.
- If a specific collection has `i18n: false` in its CMS config, it opts out of localization and loads from the root folder regardless of the global i18n settings.

### Automated translation (i18n-translate)

The three committed files are stamped with an **i18n template version that is independent of the package version**. Upgrading `astro-sveltia-pages` no longer marks your workflow as stale unless the i18n templates themselves changed; `init:i18n --check` only fails when the template version actually advances (or a file is missing/unstamped).

Once the CMS edits only the English source (see the Sveltia settings below), you can let CI translate every other locale automatically. The package ships a ready-to-use
[`pelikhan/action-continuous-translation`](https://github.com/pelikhan/action-continuous-translation) workflow (DeepSeek-driven) plus a glossary and a remap helper, and the `init:i18n` command wires them into your repo with zero manual path editing.

1.  From your project root, run:

            ```bash
            pnpm exec astro-sveltia-pages init:i18n
            ```

            It auto-detects `sveltia-cms.config.mjs` / `sveltia.config.mjs`,
            classic YAML configs such as `public/admin/config.yml` (unquoted
            `locales: [en, fr]` works too), and since 0.4.7 an inline
            `sveltia({...})` in `astro.config.{mjs,js,mts,ts}` — including renamed
            default imports. When the integration is configured in a separate
            module (`sveltia(options)` with `options` imported from a relative
            path), `init:i18n` follows that import and gives it priority over
            generic `config.yml` / `public/admin/config.yml` files. An argument
            whose source cannot be resolved statically still fails with a hint
            to use `--config <path>` instead of guessing. It reads
            `i18n.default_locale`, `i18n.locales` and `i18n.structure`, fills the
            template placeholders, and writes three files. Since 0.4.0 it **no longer
            parses collections** — each Markdown file decides for itself:

            - `.github/workflows/i18n-translate.yml`
            - `i18n/glossary.md`
            - `scripts/remap-translations.sh`

            `TARGET_LANGS` is resolved in this order, and the run logs which source
            won: explicit `--locales` first, otherwise `i18n.locales` **merged with**
            the languages actually found under
            `<content-root>/<collection>/<lang>/` (or frontmatter `locale` for
            non-`multiple_folders` structures). Empty folders, `.gitkeep`-only
            folders and dot-directories are ignored; region variants such as
            `zh-CN` stay distinct from `zh`; both kinds of config/disk mismatch are
            logged. A top-level `locale` (the CMS UI language, e.g. `locale: 'zh'`)
            and `default_locale` are never target languages. If nothing beyond the
            source locale can be found, the command fails with fix hints rather
            than writing a workflow that translates zero languages.

            Useful flags:

            - `--locales <list>` — comma-separated target locales; overrides both
              the config and on-disk detection
            - `--content-root <path>` — content root for detection (default `src/content`)
            - `--default-locale <lang>` — source locale (default `en`, wins over the config)
            - `--project-name <name>` — used in the glossary heading
            - `--commit-author "Name <email>"` — fix the author of translated commits
            - `--force` — overwrite files that already exist
            - `--check` — verify generated files are current (exits non-zero if stale; use in CI)
            - `--no-backup` — skip `*.bak` copies (git history is the backup)
            - `--postinstall` — hook mode: silent no-op when i18n is unused, upgrades
              only stale snapshots, no `.bak`, never breaks `pnpm install`

            A successful run is **never silent**: it logs one `已写入 …` (or
            `⬆ 已升级 …`) line per file, then the
            `i18n 自动翻译已初始化（模板 …，源语言 … → …）` summary and a setup
            checklist. `--check` prints `✅ i18n 模板均为最新版本 …` (exit 0) or a
            `STALE i18n TEMPLATES` notice (exit 1). Unknown subcommands and unknown
            flags print `Unknown command: <name>` plus usage and exit 1 (they no
            longer have side effects); `--help` lists both commands and
            `--version` / `-v` prints the package version.
            If a command produces **no output at all**, the CLI never ran. This
            affected 0.3.6 and earlier under pnpm; upgrade to 0.3.7+, or use
            `node node_modules/astro-sveltia-pages/dist/cli.mjs init:i18n` as a
            temporary workaround.

            Generated files carry a version stamp. Re-running `init:i18n` **automatically
            upgrades** outdated generated files (the previous copy is kept as `*.bak`);
            the user-editable `i18n/glossary.md` is never auto-overwritten. `--force`
            overwrites everything.

> ⚠️ **After upgrading `astro-sveltia-pages`, always re-run `init:i18n`.** The three
> files are generated snapshots committed to your repo — bumping the dependency
> alone does **not** update them, so the workflow keeps running the old (possibly
> broken) version. Since 0.3.5 the integration also warns during `astro dev` /
> `astro build`; since 0.3.6 the workflow itself fails inside CI when its
> template stamp does not match the installed package. Add
> `pnpm exec astro-sveltia-pages init:i18n --check` to your CI to catch stale
> templates at build time (or set `i18nTemplateCheck: "error"`).

**Upgrade automation (0.4.5, recommended)**: make the manual re-run unnecessary
with one line in `package.json`:

```json
"scripts": {
    "postinstall": "node ./node_modules/astro-sveltia-pages/dist/cli.mjs init:i18n --postinstall"
}
```

> **Local `pnpm add` / `pnpm install` runs postinstall automatically; the change
> rides along in the same upgrade commit.**

The hook is idempotent (writes nothing when the snapshots are current), a silent
no-op in repositories that never enabled i18n, creates no `.bak` files, and
degrades every error to a warning so install never fails. Pointing at
`dist/cli.mjs` avoids the pnpm/Windows timing where lifecycle scripts run before
the `.bin` shim is linked.

> ⚠️ postinstall also runs in CI and will "repair" the runner's copies, which can
> make a later `--check` pass while the committed snapshots are still stale. Use
> `git diff --exit-code -- .github/workflows/i18n-translate.yml i18n/glossary.md scripts/remap-translations.sh`
> as the CI gate instead. Do **not** put this command in a Cloudflare / EdgeOne
> Pages build command: that checkout is read-only and discarded, so nothing lands
> in the repository and the version gate still fails.

**Translation commit author (0.4.5)**: releases up to 0.4.4 hardcoded a fixed
bot identity, so GitHub attributed every translated commit to that bot account.
By default commits are now attributed to whoever triggered the run
(`github.actor` + the push author's email). To pin your own account:

```bash
pnpm exec astro-sveltia-pages init:i18n --commit-author "Your Name <you@users.noreply.github.com>"
```

You can also edit `env.COMMIT_AUTHOR_NAME` / `COMMIT_AUTHOR_EMAIL` in the generated
workflow directly; later upgrades preserve those values. Use an email associated
with the GitHub account (preferably `username@users.noreply.github.com`), otherwise
the name is shown without an account link.

2.  Add the GitHub repository secret
    (**Settings → Secrets and variables → Actions → New repository secret**):

    - `BAIDU_TRANSLATE_APPID` / `BAIDU_TRANSLATE_SECRET` — Baidu General
      Translation API credentials from <https://fanyi-api.baidu.com>.
      **0.6.8: Baidu is preferred** for the 28 common languages available to all
      accounts (no LLM tokens, lower cost, fixed per-request byte limit). The
      workflow splits target locales in `Split target languages by engine`, sends
      Baidu-supported ones through `Translate with Baidu API` (frontmatter keys,
      code fences, links and inline code are protected with opaque tokens;
      incremental cache lives in `i18n-translations/baidu-<lang>.json`), and
      delegates unsupported locales — plus any language Baidu rejects at runtime
      (`58001`, auth/quota errors) — to DeepSeek via the retry path.
      `env.TRANSLATION_ENGINE: "deepseek"` forces the 0.6.7 behavior;
      `env.BAIDU_LANGS` (e.g. `"tr=tur,uk=ukr"`) lets enterprise accounts add
      Baidu's 200+ languages; `BAIDU_MAX_BYTES` / `BAIDU_REQUEST_INTERVAL_MS`
      tune chunk size and rate limiting.
    - `DEEPSEEK_API_KEY` — a DeepSeek API key (`sk-…`) from
      <https://platform.deepseek.com>, required for locales Baidu does not
      support and for DeepSeek fallback. The workflow calls DeepSeek's OpenAI-compatible
      endpoint `env.OPENAI_API_BASE` (`https://api.deepseek.com`) with the model in
      `env.TRANSLATION_MODEL` (default `deepseek-flash`; the old
      `deepseek-v4-flash` name has been retired). The translate step injects the
      key as `OPENAI_API_KEY` and the aliases as `GENAISCRIPT_MODEL_TRANSLATION` /
      `GENAISCRIPT_MODEL_VALIDATION` — those exact variable names are required by
      GenAIScript; action `with:` inputs alone (`openai_api_key`, `model_alias`)
      are not enough and cause a silent fallback to `github:openai/gpt-4o`.
      A **Preflight translation credentials** step validates the key and prints
      the provider's available model ids before any translation starts.

        **Since 0.4.2**: verification is non-fatal on the first pass. If a locale
        produced nothing because the model did not honour the ` ```Tnnn ` fenced
        output format, the workflow clears the poisoned response cache and retries
        that locale once in a fresh process. If it is still missing,
        `ALLOW_PARTIAL_TRANSLATIONS` (default `"true"`) publishes the successful
        locales with a warning instead of discarding all of them; set it to
        `"false"` for strict all-or-nothing behaviour. **Verify destination
        layout** then asserts every translation landed in
        `<content-root>/<collection>/<lang>/<slug>.md` (e.g.
        `src/content/blog/fr/<slug>.md`).

        **Translation cache (0.4.4+):** `i18n-translations/<lang>.json` maps
        source fragments to translations; unchanged source text means no model
        call and no extra cost. It exists in three places: the run's working
        directory, the GitHub Actions cache, and the per-shard artifact
        `translation-logs-<run_id>-<shard>` uploaded with `if: always()` (always
        present after a failure, retained 90 days by default). 0.4.4 splits the
        cache into `actions/cache/restore@v4` + `actions/cache/save@v4`, so
        **the cache is saved even when publishing fails** and a rerun does not
        pay for the model again. If the log starts with `Cache not found` and
        has no `Cache saved` at the end, download the artifact from that run,
        put the `*.json` files back into `i18n-translations/`, and rerun.
        Actions cache entries unused for 7 days are evicted (10 GB, LRU); only
        commit the directory if you need persistence beyond that window (not
        recommended by default — every translation adds 15 JSON diffs).

3.  Add an **auto-translate toggle** to every CMS collection's `fields` (and to
    `_template.md`, so new entries default to off):

    ```js
    { label: 'Auto-translate', name: 'autoTranslate', widget: 'boolean',
      default: false, i18n: 'duplicate' }
    ```

    **Flag semantics (0.4.0+):**

    - `autoTranslate: true` in an EN file's frontmatter → translate it and
      overwrite all target-locale files;
    - absent / `false` → an ordinary edit, CI leaves that entry alone;
    - editing any non-EN locale file (`fr`, `de`, …) → never triggers the
      workflow, so CMS-side translation edits are safe.

    The workflow uses one wildcard,
    `on.push.paths: <content-root>/**/en/**`, covering every collection; products,
    blog posts and pages are treated identically. Keep untranslatable fields
    (`slug`, image paths, …) marked `i18n: duplicate`, and make sure the backend
    does **not** set `skip_ci: true`.

    > **Deleting a post (0.4.3+):** `on.push.paths` also matches deleted files,
    > so removing an EN post still starts the workflow. detect now filters out
    > paths that no longer exist, and translate / publish show Skipped instead
    > of failing with "source file not found" and opening a bogus issue.
    > Deleting the EN source does **not** remove the already published
    > translations in other locale folders — commit those deletions too if the
    > post should disappear entirely.

> **Protecting human translations:** the default `OVERWRITE_MODE: "all"` means
> every EN change on a flagged entry regenerates and overwrites all target
> locales. To keep CMS-edited translations, either set `OVERWRITE_MODE: "missing"`
> (only write files that do not exist yet) or add `translateLock: true` to a
> translated file's frontmatter — that locale is never overwritten.

4.  ⚠️ **Commit-message rule (critical):** never include a bracketed CI-skip marker such
    as `[skip ci]` / `[ci skip]` / `skip-checks` in a commit message. On GitHub
    Actions + Cloudflare Pages that marker skips the entire push's workflow **and**
    the Cloudflare deployment, so a translation push (or any deploy) would silently
    not run.

5.  Pushing an EN file (e.g. `src/content/blog/en/my-post.md`) **with
    `autoTranslate: true`** to `main` triggers `i18n-translate`, which translates
    the change into every target locale, self-checks the output, and commits it
    back to `main` (`PUBLISH_MODE: "commit"`). EN edits without the flag are
    ordinary edits: detect logs the skip reason and `translate` / `publish` show
    Skipped.
    Set `PUBLISH_MODE: "pr"` in the generated workflow to require a human merge
    instead. The English source goes live immediately; all target locales are
    published together in one follow-up commit. Since 0.3.5 the workflow explicitly
    **fails** (and opens an issue) when no translations were produced instead of
    reporting a green run.

> **Incremental & manual backfill:** the workflow caches pelikhan's per-locale
> translation JSON (`i18n-translations/<lang>.json`) via `actions/cache`, so reruns
> only re-translate changed nodes — that saves API calls, but the file written back
> is still a full regeneration. pelikhan does **not** read existing translated
> markdown, so under `OVERWRITE_MODE: "all"` manual edits are overwritten on the
> next flagged EN change (protect them with `translateLock: true` or `"missing"`).
> To backfill an existing site, first set `autoTranslate: true` on the target EN
> files, then run the workflow manually (`workflow_dispatch`) with `force` and a
> `scope` regex (e.g. `posts`) in batches. Only flagged files enter the list.
> To bootstrap an already-populated site, run the workflow manually
> (`workflow_dispatch`) with `force` + a `scope` regex (e.g. `posts`).

### Read-only mode

Flip the CMS to read-only during deploys, content migrations, or incident mitigation. Editors can still browse and search, but saving and publishing are disabled:

```js
sveltia({
    repo: "my-org/my-site",
    readonly: true,
    collections: [
        /* ... */
    ],
});
```

`readonly` maps to Sveltia's top-level `readonly` flag; the default is `false`. Revert to `false` when maintenance is done.

### Singleton files

Use `singletons` for single-file config pages (site settings, navigation, SEO) that are not a list of entries. Each singleton targets one file and is forwarded to Sveltia's `singletons` key:

```js
sveltia({
    repo: "my-org/my-site",
    singletons: [
        {
            name: "site",
            label: "Site Settings",
            file: "src/data/site.json",
            fields: [
                { name: "title", widget: "string" },
                { name: "description", widget: "text" },
            ],
        },
    ],
    collections: [
        /* ... */
    ],
});
```

The declared `singletons` appear verbatim in the generated `config.yml` and behave like a single-entry settings page in the CMS. This option is passed through unchanged; refer to the Sveltia `singletons` reference for the full field schema.

### Other promoted options

The remaining promoted options are forwarded to their Sveltia config keys verbatim. Common shapes:

```js
sveltia({
    repo: "my-org/my-site",
    assetCollections: [{ name: "images", label: "Images", folder: "src/assets" }],
    editor: { preview: false },
    publishMode: "editorial_workflow", // or { mode: "editorial_workflow" }
    fieldDefaults: { name: { widget: "string" } },
    output: { dateFormat: "YYYY-MM-DD" },
    slug: { encoding: "unicode" },
    displayUrl: "https://example.com",
    logoutRedirectUrl: "https://example.com/bye",
    showPreviewLinks: true,
    logoUrl: "https://example.com/logo.svg",
    collections: [
        /* ... */
    ],
});
```

Each is emitted only when set; see the [Options reference](#options-reference) for the exact Sveltia key each maps to.

## The generated `config.yml`

The first line is an editor-only schema hint; Sveltia CMS does not depend on it at runtime:

```yaml
# yaml-language-server: $schema=https://unpkg.com/@sveltia/cms/schema/sveltia-cms.json
```

Both `<link rel="cms-config-url" href="/admin/config.yml">` in the generated `index.html` and Sveltia's default config discovery (a `config.yml` next to the admin page) resolve to the same file, so the config is picked up regardless of which mechanism the CMS version prefers.

## Development

```bash
vp install
vp check
vp test
vp pack
```

`vp run build:templates` regenerates the deployable function templates (`templates/auth.js`, `templates/vercel-auth.js`, `templates/netlify-auth.js` and `templates/deno-auth.js`) from `src/functions`, and copies the i18n workflow templates from `templates/i18n/` into `dist/templates/i18n/`; `vp run build` runs it before packaging.

Use `vp run format` to format code and `vp run format:check` to verify formatting. See [Code style](docs/code-style.md) for the formatter profile and unsupported rules.

See the `example` directory for a complete Astro setup.

## License

MIT — forked from [`astro-loader-sveltia-cms`](https://github.com/joknoll/astro-loader-sveltia-cms) by Johannes Knoll.
