import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { buildCmsConfig } from "../src/build-config.ts";
import sveltiaPages from "../src/index.ts";
import type { SveltiaPagesOptions } from "../src/options.ts";

const tempDirs: string[] = [];

afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
        rmSync(dir, { recursive: true, force: true });
    }
});

function makeTempDir(): URL {
    const dir = mkdtempSync(join(tmpdir(), "sveltia-opt-"));
    tempDirs.push(dir);
    return pathToFileURL(`${dir}/`);
}

describe("buildIndexHtml escaping", () => {
    async function buildAdminHtml(
        options: Partial<SveltiaPagesOptions>,
    ): Promise<{ html: string; logs: string[] }> {
        const dir = makeTempDir();
        const logs: string[] = [];
        const integration = sveltiaPages({
            repo: "owner/repo",
            siteUrl: "https://example.com",
            collections: [
                {
                    name: "posts",
                    label: "Posts",
                    folder: "src/content/posts",
                    fields: [{ name: "title", widget: "string" }],
                },
            ],
            ...options,
            i18nTemplateCheck: "off",
        });
        await integration.hooks["astro:build:done"]?.({
            dir,
            logger: {
                info: (msg: string) => logs.push(msg),
                warn: (msg: string) => logs.push(msg),
                error: (msg: string) => logs.push(msg),
                options: {},
            },
        } as never);
        return { html: readFileSync(new URL("admin/index.html", dir), "utf-8"), logs };
    }

    it("escapes HTML metacharacters in appTitle", async () => {
        const { html } = await buildAdminHtml({
            appTitle: `A & B <script>alert(1)</script>`,
        });

        expect(html).toContain(
            "<title>A &amp; B &lt;script&gt;alert(1)&lt;/script&gt;</title>",
        );
        expect(html).not.toContain("<script>alert(1)</script>");
    });

    it("URL-encodes sveltiaVersion in the script src", async () => {
        const { html } = await buildAdminHtml({ sveltiaVersion: '1" onload="evil()' });

        expect(html).not.toContain('@1" onload=');
        expect(html).toContain("%22%20onload%3D%22");
        expect(html).not.toContain('cms@1"');
    });

    it.each([
        ["vercel", "Vercel", "api/auth.js"],
        ["netlify", "Netlify", "netlify/edge-functions/auth.js"],
        ["edgeone", "EdgeOne Pages", "edge-functions/auth.js"],
        ["deno", "Deno Deploy", "serve.js"],
        ["cloudflare", "Cloudflare Pages", "functions/auth.js"],
        ["workers", "Cloudflare Workers", "src/pages/auth.ts"],
    ] as const)(
        "reports the correct %s platform in the build log",
        async (platform, label, path) => {
            const { logs } = await buildAdminHtml({ platform });
            const message = logs.join("\n");

            expect(message).toContain(`Deploy the GitHub OAuth proxy to ${label}`);
            expect(message).toContain(path);
        },
    );
});

describe("extraConfig validation", () => {
    const baseOptions: SveltiaPagesOptions = {
        repo: "owner/repo",
        siteUrl: "https://example.com",
        collections: [
            {
                name: "posts",
                label: "Posts",
                folder: "src/content/posts",
                fields: [{ name: "title", widget: "string" }],
            },
        ],
    };

    it("skips undefined overrides instead of dropping required keys", () => {
        const { config, conflicts } = buildCmsConfig(
            {
                ...baseOptions,
                extraConfig: { backend: undefined, display_url: "https://x" },
            },
            "https://example.com",
        );

        expect(config.backend).toBeDefined();
        expect(conflicts).not.toContain("backend");
        expect(config.display_url).toBe("https://x");
    });
});
