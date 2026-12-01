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
import { existsSync, readFileSync, readdirSync } from "node:fs";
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
    /** Other platforms the project also carries deployment evidence for. */
    alsoDeploysTo: DeployPlatform[];
};

const PLATFORM_LABELS: Record<DeployPlatform, string> = {
    cloudflare: "Cloudflare Pages",
    workers: "Cloudflare Workers",
    edgeone: "EdgeOne Pages",
    vercel: "Vercel",
    netlify: "Netlify",
    deno: "Deno Deploy",
};

/**
 * Platform config files. On their own they select the platform; next to code
 * that runs on another platform (a `functions/` directory, an Astro adapter,
 * a wrangler entry) they mark a secondary deployment target.
 */
const PLATFORM_CONFIGS: [DeployPlatform, string][] = [
    ["vercel", "vercel.json"],
    ["netlify", "netlify.toml"],
    ["deno", "deno.json"],
    ["deno", "deno.jsonc"],
    ["edgeone", "edgeone.json"],
];

/**
 * Directories whose code only runs on one platform. Deployed code outranks
 * config files: a site pushed to both Cloudflare Pages and EdgeOne Pages keeps
 * its `functions/` directory, so Cloudflare Pages stays the primary platform.
 */
const PLATFORM_CODE_DIRS: [DeployPlatform, string][] = [
    ["cloudflare", "functions"],
    ["edgeone", "edge-functions"],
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

/** Whether a directory exists and holds at least one entry. */
function hasEntries(cwd: string, dir: string): boolean {
    const path = join(cwd, dir);

    if (!existsSync(path)) {
        return false;
    }

    try {
        return readdirSync(path).length > 0;
    } catch {
        return false;
    }
}

type Signal = {
    platform: DeployPlatform;
    /** Why this platform was detected; printed for the primary platform. */
    reason: string;
    /** Short name of the evidence, listed for secondary platforms. */
    source: string;
};

/**
 * Every deployment signal found in the project, strongest first. The first
 * entry decides the platform; later entries with a different platform are
 * reported as secondary deployment targets.
 *
 * Priority:
 *  1. Cloudflare Pages: `pages_build_output_dir` in the wrangler file, or a
 *     non-empty `functions/` directory next to the `@astrojs/cloudflare`
 *     adapter (Workers projects have no `functions/` directory).
 *  2. Other Astro adapters or a wrangler `main` entry: these decide what the
 *     build produces.
 *  3. Code directories that only run on one platform (`functions/`,
 *     `edge-functions/`). Cloudflare Pages wins a tie.
 *  4. Platform config files (`vercel.json`, `edgeone.json`, …).
 *  5. The `@astrojs/cloudflare` adapter alone (Workers), a wrangler file
 *     without a Worker entry, then the Cloudflare Pages default.
 *
 * `hints.adapterName` (the runtime value Astro hands to the integration) is
 * preferred over the static import scan.
 */
function collectSignals(
    cwd: string,
    adapter: (typeof ASTRO_ADAPTERS)[number] | undefined,
    wrangler: WranglerInfo | undefined,
): Signal[] {
    const signals: Signal[] = [];
    const cloudflareAdapter = adapter?.platform === "cloudflare" ? adapter : undefined;

    if (wrangler?.isPages) {
        signals.push({
            platform: "cloudflare",
            reason: `${wrangler.file} declares pages_build_output_dir (Cloudflare Pages)`,
            source: `${wrangler.file} (pages_build_output_dir)`,
        });
    } else if (cloudflareAdapter && hasEntries(cwd, "functions")) {
        signals.push({
            platform: "cloudflare",
            reason: `functions/ directory found next to the ${cloudflareAdapter.pkg} adapter (Cloudflare Pages)`,
            source: "functions/ directory",
        });
    }

    if (adapter && !cloudflareAdapter) {
        signals.push({
            platform: adapter.platform,
            reason: `Astro adapter ${adapter.pkg}`,
            source: `Astro adapter ${adapter.pkg}`,
        });
    }

    if (cloudflareAdapter) {
        signals.push({
            platform: "workers",
            reason: `Astro adapter ${cloudflareAdapter.pkg}${wrangler ? ` + ${wrangler.file}` : ""}`,
            source: `Astro adapter ${cloudflareAdapter.pkg}`,
        });
    }

    if (wrangler?.hasMain) {
        signals.push({
            platform: "workers",
            reason: `${wrangler.file} declares a main Worker entry`,
            source: `${wrangler.file} (main entry)`,
        });
    }

    for (const [platform, dir] of PLATFORM_CODE_DIRS) {
        if (hasEntries(cwd, dir) && !(platform === "cloudflare" && wrangler?.isPages)) {
            signals.push({
                platform,
                reason: `${dir}/ directory found`,
                source: `${dir}/ directory`,
            });
        }
    }

    for (const [platform, file] of PLATFORM_CONFIGS) {
        if (existsSync(join(cwd, file))) {
            signals.push({ platform, reason: `${file} found`, source: file });
        }
    }

    if (wrangler && !wrangler.isPages && !wrangler.hasMain) {
        signals.push({
            platform: "cloudflare",
            reason: `${wrangler.file} found without a Worker entry`,
            source: wrangler.file,
        });
    }

    return signals;
}

/** Resolves the deployment platform of the project in `cwd`. */
export function detectPlatform(cwd: string, hints: DetectHints = {}): DetectedPlatform {
    const astro = readAstro(cwd);
    const hinted = hints.adapterName ? adapterFromName(hints.adapterName) : undefined;
    const adapter = hinted ?? astro.adapter;
    const signals = collectSignals(cwd, adapter, readWrangler(cwd));

    const [primary, ...rest] =
        signals.length > 0
            ? signals
            : [
                  {
                      platform: "cloudflare" as DeployPlatform,
                      reason: "no platform config found (default)",
                      source: "",
                  },
              ];
    const secondary = rest.filter((signal) => signal.platform !== primary.platform);

    return {
        platform: primary.platform,
        reason:
            secondary.length > 0
                ? `${primary.reason}; dual deployment: ${secondary
                      .map(
                          (signal) =>
                              `${signal.source} (${PLATFORM_LABELS[signal.platform]})`,
                      )
                      .join(", ")} too, ${PLATFORM_LABELS[primary.platform]} is primary`
                : primary.reason,
        alsoDeploysTo: [...new Set(secondary.map((signal) => signal.platform))],
    };
}

/** Whether `cwd` is an Astro project (an `astro.config.*` file exists). */
export function isAstroProject(cwd: string): boolean {
    return ASTRO_CONFIG_FILES.some((file) => existsSync(join(cwd, file)));
}
