import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import type { AstroIntegration, AstroIntegrationLogger } from "astro";
import { dump } from "js-yaml";

import {
    DEFAULT_APP_TITLE,
    DEFAULT_SVELTIA_VERSION,
    buildCmsConfig,
} from "./build-config.js";
import { injectCollectionTypes, writeConfigToDisk } from "./codegen.js";
import { detectPlatform } from "./detect-platform.js";
import type { PlatformName } from "./functions/adapter.js";
import {
    I18N_UPGRADE_COMMAND,
    formatI18nUpgradeNotice,
    inspectI18nTemplates,
} from "./i18n-template-check.js";
import { LOG_PREFIX, validateOptions, type SveltiaPagesOptions } from "./options.js";

export type { BuildCmsConfigResult } from "./build-config.js";
export type { SveltiaCollection, SveltiaPagesOptions } from "./options.js";

const SCHEMA_COMMENT =
    "# yaml-language-server: $schema=https://unpkg.com/@sveltia/cms/schema/sveltia-cms.json";
const ADMIN_DIR = "admin";

/** Editor-only schema hint; Sveltia CMS does not depend on it at runtime. */
function buildConfigYaml(config: Record<string, unknown>): string {
    return `${SCHEMA_COMMENT}\n${dump(config, { lineWidth: -1, noRefs: true })}`;
}

/** Minimal HTML text escaping for values interpolated into element content. */
function escapeHtml(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}

/** URL-encodes a value embedded in a URL path segment. */
function encodePathSegment(value: string): string {
    return encodeURIComponent(value);
}

function buildIndexHtml(appTitle: string, sveltiaVersion: string): string {
    const safeTitle = escapeHtml(appTitle);
    // The version is interpolated into a URL; encode it so quotes, slashes and
    // other special characters cannot break out of the `src` attribute.
    const safeVersion = encodePathSegment(sveltiaVersion);

    return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <title>${safeTitle}</title>
    <link rel="cms-config-url" href="/${ADMIN_DIR}/config.yml" />
  </head>
  <body>
    <script src="https://unpkg.com/@sveltia/cms@${safeVersion}/dist/sveltia-cms.js"></script>
  </body>
</html>
`;
}

/** Renders an unknown config value as text; non-string values become "". */
function text(value: unknown): string {
    return typeof value === "string" ? value : "";
}

type CmsStructureOptions = {
    structure?: unknown;
    locales?: unknown;
    default_locale?: unknown;
};

function asLocaleList(locales: unknown): string[] {
    if (!Array.isArray(locales)) {
        return [];
    }

    return locales
        .map((entry) =>
            typeof entry === "string"
                ? entry
                : text((entry as { locale?: unknown }).locale),
        )
        .filter(Boolean);
}

/**
 * One-line summary of the generated CMS layout, logged on every build so the
 * structure (collections, i18n layout, media folders) is explicit instead of
 * something you have to open `config.yml` to find out.
 */
export function describeCmsStructure(config: Record<string, unknown>): string {
    const collections = Array.isArray(config.collections)
        ? (config.collections as Record<string, unknown>[])
        : [];
    const collectionList = collections
        .map((collection) => {
            const name = text(collection.name) || "(unnamed)";
            const folder = text(collection.folder);
            const i18n = collection.i18n as Record<string, unknown> | undefined;
            const initialLocales =
                i18n && typeof i18n === "object" && "initial_locales" in i18n
                    ? `, initial_locales: ${Array.isArray(i18n.initial_locales) ? i18n.initial_locales.join("/") : String(i18n.initial_locales)}`
                    : "";

            return folder ? `${name} (${folder}${initialLocales})` : name;
        })
        .join(", ");
    const i18n = config.i18n as CmsStructureOptions | undefined;
    const parts = [`collections: ${collectionList || "(none)"}`];

    if (i18n && typeof i18n === "object") {
        parts.push(
            `i18n: ${text(i18n.structure) || "single_file"} [${asLocaleList(i18n.locales).join(", ")}]` +
                `, default_locale: ${text(i18n.default_locale) || "(none)"}`,
        );
    }

    parts.push(`media: ${text(config.media_folder)} -> ${text(config.public_folder)}`);

    return parts.join("; ");
}

/** Human readable description of the deployment platform. */
const PLATFORM_DESCRIPTORS: Record<
    PlatformName,
    { label: string; functionDir: string; fileName: string }
> = {
    cloudflare: {
        label: "Cloudflare Pages",
        functionDir: "functions",
        fileName: "auth.js",
    },
    workers: {
        label: "Cloudflare Workers",
        functionDir: "src/pages",
        fileName: "auth.ts",
    },
    edgeone: {
        label: "EdgeOne Pages",
        functionDir: "edge-functions",
        fileName: "auth.js",
    },
    vercel: { label: "Vercel", functionDir: "api", fileName: "auth.js" },
    netlify: {
        label: "Netlify",
        functionDir: "netlify/edge-functions",
        fileName: "auth.js",
    },
    deno: { label: "Deno Deploy", functionDir: ".", fileName: "serve.js" },
};

function describePlatform(platform: PlatformName | undefined): {
    name: PlatformName;
    label: string;
    functionDir: string;
    functionPath: string;
} {
    const name = platform ?? "cloudflare";
    const descriptor = PLATFORM_DESCRIPTORS[name];
    return {
        name,
        label: descriptor.label,
        functionDir: descriptor.functionDir,
        functionPath:
            descriptor.functionDir === "."
                ? descriptor.fileName
                : `${descriptor.functionDir}/${descriptor.fileName}`,
    };
}

/**
 * Generates `admin/index.html` and `admin/config.yml` into the build output.
 * Any write failure aborts the build instead of degrading to a warning.
 */
function writeAdminFiles(
    outDir: URL,
    config: Record<string, unknown>,
    appTitle: string,
    sveltiaVersion: string,
    logger: AstroIntegrationLogger,
): void {
    try {
        const adminDirUrl = new URL(`${ADMIN_DIR}/`, outDir);
        const adminDir = fileURLToPath(adminDirUrl);

        mkdirSync(adminDir, { recursive: true });
        writeFileSync(
            fileURLToPath(new URL("config.yml", adminDirUrl)),
            buildConfigYaml(config),
        );
        writeFileSync(
            fileURLToPath(new URL("index.html", adminDirUrl)),
            buildIndexHtml(appTitle, sveltiaVersion),
        );
    } catch (cause) {
        const message = cause instanceof Error ? cause.message : String(cause);

        logger.error(`Failed to write the admin UI files: ${message}`);
        throw new Error(
            `${LOG_PREFIX} Failed to write the admin UI files: ${message}`,
            { cause },
        );
    }
}

/**
 * Warns when the committed `init:i18n` snapshots are older than the installed
 * package. This runs on every `astro dev` / `astro build` — which is exactly
 * what a user does right after `pnpm up` — so the upgrade notice reaches people
 * who never open the README. Silent when i18n was never initialised.
 */
function checkI18nTemplatesAtBuild(
    root: URL | undefined,
    mode: SveltiaPagesOptions["i18nTemplateCheck"],
    logger: AstroIntegrationLogger,
): void {
    if (mode === "off" || !root) {
        return;
    }

    let status;

    try {
        status = inspectI18nTemplates(fileURLToPath(root));
    } catch {
        // Virtual / non-file roots (e.g. unit-test configs): nothing to inspect.
        return;
    }

    if (!status.enabled || !status.outdated) {
        return;
    }

    const notice = `${LOG_PREFIX} ${formatI18nUpgradeNotice(status)}`;

    if (mode === "error") {
        logger.error(notice);
        throw new Error(
            `${LOG_PREFIX} i18n 模板已过期，请先运行 ${I18N_UPGRADE_COMMAND}。`,
        );
    }

    logger.warn(notice);
}

export default function sveltiaPages(options: SveltiaPagesOptions): AstroIntegration {
    validateOptions(options);

    const appTitle = options.appTitle ?? DEFAULT_APP_TITLE;
    const sveltiaVersion = options.sveltiaVersion ?? DEFAULT_SVELTIA_VERSION;
    // Resolved from the explicit option here and refined in
    // `astro:config:setup`, where the Astro adapter is known.
    let platform = describePlatform(options.platform);
    // Captured during `astro:config:setup` (when Astro's `site` is available)
    // and reused in `astro:build:done`, which has no config access.
    let cmsConfig: Record<string, unknown> | undefined;

    return {
        name: "astro-sveltia-pages",
        hooks: {
            "astro:config:setup": ({ config, createCodegenDir, logger }) => {
                checkI18nTemplatesAtBuild(
                    config.root as URL | undefined,
                    options.i18nTemplateCheck,
                    logger,
                );

                const {
                    config: generated,
                    conflicts,
                    warnings,
                } = buildCmsConfig(options, config.site);

                // Without an explicit `platform`, follow the Astro adapter and
                // the project config (wrangler file, functions/, ...) so the
                // build hint names the artifact `init` would actually create.
                if (options.platform === undefined) {
                    let rootPath: string | undefined;

                    try {
                        rootPath = config.root ? fileURLToPath(config.root) : undefined;
                    } catch {
                        // Virtual root: detection then relies on the adapter alone.
                    }

                    const adapterName = (config as { adapter?: { name?: string } })
                        .adapter?.name;

                    platform = describePlatform(
                        detectPlatform(rootPath ?? process.cwd(), { adapterName })
                            .platform,
                    );
                }

                for (const key of conflicts) {
                    logger.warn(
                        `extraConfig key "${key}" overrides the generated value.`,
                    );
                }

                for (const warning of warnings) {
                    logger.warn(`${LOG_PREFIX} ${warning}`);
                }

                cmsConfig = generated;
                writeConfigToDisk(createCodegenDir, generated);

                logger.info(
                    `CMS config generated for ${options.collections.length} ` +
                        `collection(s); the admin UI will be written to /${ADMIN_DIR}/ at build time.`,
                );
                logger.info(`CMS structure: ${describeCmsStructure(generated)}`);
            },

            "astro:config:done": ({ injectTypes }) => {
                const finalConfig =
                    cmsConfig ?? buildCmsConfig(options, undefined).config;

                injectCollectionTypes(injectTypes, finalConfig as never);
            },

            "astro:build:done": ({ dir, logger }) => {
                const finalConfig =
                    cmsConfig ?? buildCmsConfig(options, undefined).config;

                writeAdminFiles(
                    dir,
                    finalConfig as Record<string, unknown>,
                    appTitle,
                    sveltiaVersion,
                    logger,
                );
                logger.info(
                    `Sveltia CMS admin UI written to /${ADMIN_DIR}/. ` +
                        `Deploy the GitHub OAuth proxy to ${platform.label}: ` +
                        `run "astro-sveltia-pages init --platform ${platform.name}" ` +
                        `to create ${platform.functionPath}.`,
                );
            },
        },
    };
}
