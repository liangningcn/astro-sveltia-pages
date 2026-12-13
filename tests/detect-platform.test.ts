import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

import { runInit } from "../src/cli.ts";
import { detectPlatform } from "../src/detect-platform.ts";

const WORKERS_TEMPLATE = fileURLToPath(
    new URL("../templates/workers-auth.js", import.meta.url),
);
const ASTRO_ENDPOINT_TEMPLATE = fileURLToPath(
    new URL("../templates/workers-astro-auth.ts", import.meta.url),
);

const tempDirs: string[] = [];

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

function makeProject(files: Record<string, string> = {}): string {
    const dir = mkdtempSync(join(tmpdir(), "sveltia-platform-"));
    tempDirs.push(dir);

    for (const [rel, content] of Object.entries(files)) {
        const path = join(dir, rel);

        mkdirSync(dirname(path), { recursive: true });
        writeFileSync(path, content, "utf-8");
    }

    return dir;
}

const ASTRO_CLOUDFLARE_SSR = `import { defineConfig } from 'astro/config';
import cloudflare from '@astrojs/cloudflare';

export default defineConfig({
  site: 'https://example.com',
  output: 'server',
  adapter: cloudflare(),
});
`;

const ASTRO_STATIC = `import { defineConfig } from 'astro/config';

export default defineConfig({ site: 'https://example.com' });
`;

describe("detectPlatform", () => {
    it("defaults to Cloudflare Pages when nothing identifies a platform", () => {
        expect(detectPlatform(makeProject()).platform).toBe("cloudflare");
    });

    it("detects Cloudflare Workers for the @astrojs/cloudflare adapter", () => {
        const result = detectPlatform(
            makeProject({
                "astro.config.mjs": ASTRO_CLOUDFLARE_SSR,
                "wrangler.jsonc": `{
  "name": "demo",
  // comment inside the config
  "main": "dist/_worker.js/index.js",
  "compatibility_date": "2026-08-04",
}`,
            }),
        );

        expect(result.platform).toBe("workers");
        expect(result.reason).toContain("@astrojs/cloudflare");
        expect(result.reason).toContain("wrangler.jsonc");
        // The same wrangler file is not a second (Pages) deployment.
        expect(result.alsoDeploysTo).toEqual([]);
    });

    it("detects Cloudflare Pages when wrangler declares pages_build_output_dir", () => {
        const result = detectPlatform(
            makeProject({
                "astro.config.mjs": ASTRO_CLOUDFLARE_SSR,
                "wrangler.toml": `name = "demo"\npages_build_output_dir = "dist"\n`,
            }),
        );

        expect(result.platform).toBe("cloudflare");
        expect(result.reason).toContain("pages_build_output_dir");
    });

    it("detects a plain Worker from a wrangler main entry without Astro", () => {
        const result = detectPlatform(
            makeProject({ "wrangler.json": `{"name":"demo","main":"src/index.ts"}` }),
        );

        expect(result.platform).toBe("workers");
        expect(result.reason).toContain("main Worker entry");
    });

    it("treats a wrangler file without main as Cloudflare Pages", () => {
        const result = detectPlatform(
            makeProject({
                "wrangler.toml": `name = "demo"\ncompatibility_date = "2026-08-04"\n`,
            }),
        );

        expect(result.platform).toBe("cloudflare");
    });

    it("falls back to Cloudflare Pages when a JSONC file cannot be parsed", () => {
        const result = detectPlatform(makeProject({ "wrangler.jsonc": "{ broken" }));

        expect(result.platform).toBe("cloudflare");
    });

    it("detects other platforms from their exclusive config files", () => {
        expect(detectPlatform(makeProject({ "vercel.json": "{}" })).platform).toBe(
            "vercel",
        );
        expect(
            detectPlatform(makeProject({ "netlify.toml": "[build]" })).platform,
        ).toBe("netlify");
        expect(detectPlatform(makeProject({ "deno.json": "{}" })).platform).toBe(
            "deno",
        );
        expect(detectPlatform(makeProject({ "edgeone.json": "{}" })).platform).toBe(
            "edgeone",
        );
    });

    it("detects other platforms from the Astro adapter", () => {
        const vercel = makeProject({
            "astro.config.mjs": `import vercel from '@astrojs/vercel/serverless';`,
        });
        const netlify = makeProject({
            "astro.config.mjs": `import netlify from "@astrojs/netlify";`,
        });

        expect(detectPlatform(vercel).platform).toBe("vercel");
        expect(detectPlatform(netlify).platform).toBe("netlify");
    });

    it("prefers the runtime adapter name over the static scan", () => {
        const dir = makeProject({ "astro.config.mjs": ASTRO_STATIC });

        expect(
            detectPlatform(dir, { adapterName: "@astrojs/cloudflare" }).platform,
        ).toBe("workers");
        expect(detectPlatform(dir, { adapterName: "@astrojs/node" }).platform).toBe(
            "cloudflare",
        );
    });

    it("keeps Cloudflare Pages for a static Astro site with a functions/ directory", () => {
        const dir = makeProject({
            "astro.config.mjs": ASTRO_STATIC,
            "functions/.keep": "",
        });

        expect(detectPlatform(dir).platform).toBe("cloudflare");
        expect(detectPlatform(dir).alsoDeploysTo).toEqual([]);
    });

    it("keeps Cloudflare Pages when the Cloudflare adapter sits next to functions/", () => {
        const result = detectPlatform(
            makeProject({
                "astro.config.mjs": ASTRO_CLOUDFLARE_SSR,
                "functions/auth.js": "",
            }),
        );

        expect(result.platform).toBe("cloudflare");
        expect(result.reason).toContain("functions/ directory");
    });

    it("treats a site pushed to Cloudflare Pages and EdgeOne Pages as Pages-first", () => {
        const result = detectPlatform(
            makeProject({
                "astro.config.mjs": ASTRO_STATIC,
                "functions/_middleware.js": "",
                "functions/auth.js": "",
                "edgeone.json": "{}",
            }),
        );

        expect(result.platform).toBe("cloudflare");
        expect(result.alsoDeploysTo).toEqual(["edgeone"]);
        expect(result.reason).toContain("functions/ directory found");
        expect(result.reason).toContain("edgeone.json (EdgeOne Pages)");
        expect(result.reason).toContain("Cloudflare Pages is primary");
    });

    it("still detects EdgeOne Pages when edgeone.json is the only signal", () => {
        const result = detectPlatform(makeProject({ "edgeone.json": "{}" }));

        expect(result.platform).toBe("edgeone");
        expect(result.alsoDeploysTo).toEqual([]);
    });

    it("ignores an empty functions/ directory", () => {
        const dir = makeProject({ "edgeone.json": "{}", "functions/.keep": "" });

        rmSync(join(dir, "functions", ".keep"));

        expect(detectPlatform(dir).platform).toBe("edgeone");
    });

    it("lets the Astro adapter outrank a leftover functions/ directory", () => {
        const dir = makeProject({
            "astro.config.mjs": `import vercel from '@astrojs/vercel/serverless';`,
            "functions/auth.js": "",
        });

        expect(detectPlatform(dir).platform).toBe("vercel");
    });

    it("lists every secondary platform once", () => {
        const result = detectPlatform(
            makeProject({
                "functions/auth.js": "",
                "edge-functions/auth.js": "",
                "vercel.json": "{}",
            }),
        );

        expect(result.platform).toBe("cloudflare");
        expect(result.alsoDeploysTo).toEqual(["edgeone", "vercel"]);
    });
});

describe("init — platform auto-detection", () => {
    it("generates src/pages/auth.ts for an Astro project on Workers", () => {
        const cwd = makeProject({
            "astro.config.mjs": ASTRO_CLOUDFLARE_SSR,
            "wrangler.jsonc": `{"name":"demo","main":"dist/_worker.js/index.js"}`,
        });

        runInit([], cwd);

        const target = join(cwd, "src", "pages", "auth.ts");

        expect(existsSync(target)).toBe(true);
        expect(readFileSync(target, "utf-8")).toBe(
            readFileSync(ASTRO_ENDPOINT_TEMPLATE, "utf-8"),
        );
        expect(existsSync(join(cwd, "functions", "auth.js"))).toBe(false);
        expect(existsSync(join(cwd, "workers-auth.js"))).toBe(false);
    });

    it("generates workers-auth.js for a plain Worker without Astro", () => {
        const cwd = makeProject({
            "wrangler.json": `{"name":"demo","main":"src/index.ts"}`,
        });

        runInit([], cwd);

        const target = join(cwd, "workers-auth.js");

        expect(existsSync(target)).toBe(true);
        expect(readFileSync(target, "utf-8")).toBe(
            readFileSync(WORKERS_TEMPLATE, "utf-8"),
        );
    });

    it("announces the detected platform and the evidence", () => {
        const cwd = makeProject({ "astro.config.mjs": ASTRO_CLOUDFLARE_SSR });
        const logs: string[] = [];
        const spy = vi
            .spyOn(console, "log")
            .mockImplementation((...args: unknown[]) => {
                logs.push(args.join(" "));
            });

        try {
            runInit([], cwd);

            const output = logs.join("\n");

            expect(output).toContain("Detected platform: Cloudflare Workers");
            expect(output).toContain("Pass --platform to override");
            expect(output).toContain("Settings -> Variables & Secrets");
        } finally {
            spy.mockRestore();
        }
    });

    it("does not print a detection line when --platform is explicit", () => {
        const cwd = makeProject({ "astro.config.mjs": ASTRO_CLOUDFLARE_SSR });
        const logs: string[] = [];
        const spy = vi
            .spyOn(console, "log")
            .mockImplementation((...args: unknown[]) => {
                logs.push(args.join(" "));
            });

        try {
            // An explicit flag wins over the Astro adapter detection.
            runInit(["--platform", "cloudflare"], cwd);

            expect(logs.join("\n")).not.toContain("Detected platform");
            expect(existsSync(join(cwd, "functions", "auth.js"))).toBe(true);
        } finally {
            spy.mockRestore();
        }
    });

    it("generates functions/auth.js for a site pushed to Cloudflare Pages and EdgeOne", () => {
        const cwd = makeProject({
            "functions/_middleware.js": "",
            "edgeone.json": "{}",
        });
        const logs: string[] = [];
        const spy = vi
            .spyOn(console, "log")
            .mockImplementation((...args: unknown[]) => {
                logs.push(args.join(" "));
            });

        try {
            runInit([], cwd);

            expect(existsSync(join(cwd, "functions", "auth.js"))).toBe(true);
            expect(existsSync(join(cwd, "edge-functions", "auth.js"))).toBe(false);
            expect(logs.join("\n")).toContain("Cloudflare Pages is primary");
        } finally {
            spy.mockRestore();
        }
    });

    it("refuses to overwrite an existing src/pages/auth.ts", () => {
        const cwd = makeProject({
            "astro.config.mjs": ASTRO_CLOUDFLARE_SSR,
            "src/pages/auth.ts": "EXISTING",
        });
        const exitSpy = vi.spyOn(process, "exit").mockImplementation(((
            code: number,
        ) => {
            throw new Error(`process.exit(${String(code)})`);
        }) as never);

        try {
            expect(() => runInit([], cwd)).toThrow(/process\.exit\(1\)/);
            expect(readFileSync(join(cwd, "src", "pages", "auth.ts"), "utf-8")).toBe(
                "EXISTING",
            );
        } finally {
            exitSpy.mockRestore();
        }
    });
});
