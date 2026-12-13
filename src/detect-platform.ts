/**
 * Deployment-platform detection for the GitHub OAuth proxy.
 *
 * `init` uses it to decide which artifact to generate when `--platform` is
 * omitted, and the Astro integration uses it to print the matching deployment
 * hint at the end of `astro build`.
 *
 * Detection is static and read-only: it only looks at well-known config files
 * and at the Astro adapter. An explicit `--platform` / `platform` option
 * always wins.
 */
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/** Platforms the OAuth proxy can be generated for. */
export type DeployPlatform =
    | "cloudflare"
    | "workers"
    | "edgeone"
    | "vercel"
    | "netlify"
    | "deno";

export type DetectedPlatform = {
    platform: DeployPlatform;
    /** What the decision is based on; printed so the user can verify it. */
    reason: string;
};

/** Platform-exclusive config files, checked before anything else. */
const PLATFORM_CONFIGS: [DeployPlatform, string][] = [
    ["vercel", "vercel.json"],
    ["netlify", "netlify.toml"],
    ["deno", "deno.json"],
    ["deno", "deno.jsonc"],
    ["edgeone", "edgeone.json"],
];

const WRANGLER_FILES = ["wrangler.jsonc", "wrangler.json", "wrangler.toml"];

const ASTRO_CONFIG_FILES = [
    "astro.config.mjs",
    "astro.config.js",
    "astro.config.mts",
    "astro.config.ts",
    "astro.config.cjs",
];

/**
 * Astro adapters that identify a platform. `"cloudflare"` is the
 * `@astrojs/cloudflare` adapter, which is used by both Cloudflare Pages and
 * Cloudflare Workers — the wrangler file decides between them.
 */
type AdapterPlatform = Exclude<DeployPlatform, "workers">;

const ASTRO_ADAPTERS: {
    platform: AdapterPlatform;
    /** npm package the integration is imported from. */
    pkg: string;
    pattern: RegExp;
}[] = [
    {
        platform: "cloudflare",
        pkg: "@astrojs/cloudflare",
        pattern: /["']@astrojs\/cloudflare["']/,
    },
    {
        platform: "vercel",
        pkg: "@astrojs/vercel",
        pattern: /["']@astrojs\/vercel(?:\/[^"']+)?["']/,
    },
    {
        platform: "netlify",
        pkg: "@astrojs/netlify",
        pattern: /["']@astrojs\/netlify["']/,
    },
    { platform: "deno", pkg: "@astrojs/deno", pattern: /["']@astrojs\/deno["']/ },
    { platform: "edgeone", pkg: "@edgeone/astro", pattern: /["']@edgeone\/astro["']/ },
];

function readIfPresent(cwd: string, file: string): string | undefined {
    const path = join(cwd, file);

    if (!existsSync(path)) {
        return undefined;
    }

    try {
        return readFileSync(path, "utf-8");
    } catch {
        return undefined;
    }
}

/**
 * Lenient JSONC reader: strips `//` and block comments plus trailing commas so
 * hand-edited wrangler files (which Cloudflare allows) do not fail detection.
 * Returns `undefined` when the file cannot be parsed.
 */
function parseJsonc(text: string): Record<string, unknown> | undefined {
    let inString = false;
    let inLine = false;
    let inBlock = false;
    let out = "";

    for (let i = 0; i < text.length; i += 1) {
        const char = text[i];
        const next = text[i + 1];

        if (inLine) {
            if (char === "\n") {
                inLine = false;
                out += char;
            }
            continue;
        }

        if (inBlock) {
            if (char === "*" && next === "/") {
                inBlock = false;
                i += 1;
            }
            continue;
        }

        if (inString) {
            out += char;

            if (char === "\\") {
                out += next ?? "";
                i += 1;
            } else if (char === '"') {
                inString = false;
            }
            continue;
        }

        if (char === '"') {
            inString = true;
            out += char;
        } else if (char === "/" && next === "/") {
            inLine = true;
            i += 1;
        } else if (char === "/" && next === "*") {
            inBlock = true;
            i += 1;
        } else {
            out += char;
        }
    }

    try {
        const parsed = JSON.parse(out.replace(/,\s*([}\]])/g, "$1")) as unknown;

        return parsed && typeof parsed === "object"
            ? (parsed as Record<string, unknown>)
            : undefined;
    } catch {
        return undefined;
    }
}

type WranglerInfo = {
    file: string;
    /** Worker script entry (`main`) — only set for Workers, never for Pages. */
    hasMain: boolean;
    /** Pages project: the build output directory is declared explicitly. */
    isPages: boolean;
};

/** Reads the two wrangler keys that tell Workers and Pages apart. */
function readWrangler(cwd: string): WranglerInfo | undefined {
    for (const file of WRANGLER_FILES) {
        const text = readIfPresent(cwd, file);

        if (text === undefined) {
            continue;
        }

        if (file.endsWith(".toml")) {
            return {
                file,
                hasMain: /^\s*main\s*=\s*["'][^"']+["']/m.test(text),
                isPages: /^\s*pages_build_output_dir\s*=\s*["']/m.test(text),
            };
        }

        const parsed = parseJsonc(text);

        if (!parsed) {
            return { file, hasMain: false, isPages: false };
        }

        return {
            file,
            hasMain: typeof parsed.main === "string" && parsed.main.length > 0,
            isPages: typeof parsed.pages_build_output_dir === "string",
        };
    }

    return undefined;
}

type AstroInfo = {
    /** `true` when an `astro.config.*` exists, even without an adapter. */
    isAstro: boolean;
    /** Adapter package found through the static import scan. */
    adapter: (typeof ASTRO_ADAPTERS)[number] | undefined;
};

/** Statically finds the Astro adapter import; no config code is executed. */
function readAstro(cwd: string): AstroInfo {
    for (const file of ASTRO_CONFIG_FILES) {
        const text = readIfPresent(cwd, file);

        if (text === undefined) {
            continue;
        }

        const adapter = ASTRO_ADAPTERS.find((entry) => entry.pattern.test(text));

        return { isAstro: true, adapter };
    }

    return { isAstro: false, adapter: undefined };
}

export type DetectHints = {
    /** `AstroConfig.adapter.name`, when the integration runs inside Astro. */
    adapterName?: string;
};

/** Maps an integration name (`@astrojs/vercel/serverless`) to its adapter. */
function adapterFromName(name: string): (typeof ASTRO_ADAPTERS)[number] | undefined {
    return ASTRO_ADAPTERS.find((entry) => name.includes(entry.pkg));
}

/**
 * Resolves the deployment platform of the project in `cwd`.
 *
 * Priority:
 *  1. Platform-exclusive config files (`vercel.json`, `netlify.toml`, …).
 *  2. Cloudflare: a wrangler file with `pages_build_output_dir` is Pages; the
 *     `@astrojs/cloudflare` adapter or a wrangler `main` entry is Workers.
 *  3. Other Astro adapters (`@astrojs/vercel`, `@astrojs/netlify`, …).
 *  4. An existing `functions/` directory (Cloudflare Pages).
 *  5. Fallback: Cloudflare Pages.
 *
 * `hints.adapterName` (the runtime value Astro hands to the integration) is
 * preferred over the static import scan.
 */
export function detectPlatform(cwd: string, hints: DetectHints = {}): DetectedPlatform {
    for (const [platform, file] of PLATFORM_CONFIGS) {
        if (existsSync(join(cwd, file))) {
            return { platform, reason: `${file} found` };
        }
    }

    const astro = readAstro(cwd);
    const hinted = hints.adapterName ? adapterFromName(hints.adapterName) : undefined;
    const adapter = hinted ?? astro.adapter;
    const wrangler = readWrangler(cwd);

    if (adapter?.platform === "cloudflare") {
        if (wrangler?.isPages) {
            return {
                platform: "cloudflare",
                reason: `${wrangler.file} declares pages_build_output_dir (Cloudflare Pages)`,
            };
        }

        return {
            platform: "workers",
            reason: `Astro adapter ${adapter.pkg}${wrangler ? ` + ${wrangler.file}` : ""}`,
        };
    }

    if (adapter) {
        return { platform: adapter.platform, reason: `Astro adapter ${adapter.pkg}` };
    }

    if (wrangler?.isPages) {
        return {
            platform: "cloudflare",
            reason: `${wrangler.file} declares pages_build_output_dir (Cloudflare Pages)`,
        };
    }

    if (wrangler?.hasMain) {
        return {
            platform: "workers",
            reason: `${wrangler.file} declares a main Worker entry`,
        };
    }

    if (existsSync(join(cwd, "functions"))) {
        return { platform: "cloudflare", reason: "functions/ directory found" };
    }

    if (wrangler) {
        return {
            platform: "cloudflare",
            reason: `${wrangler.file} found without a Worker entry`,
        };
    }

    return { platform: "cloudflare", reason: "no platform config found (default)" };
}

/** Whether `cwd` is an Astro project (an `astro.config.*` file exists). */
export function isAstroProject(cwd: string): boolean {
    return ASTRO_CONFIG_FILES.some((file) => existsSync(join(cwd, file)));
}
