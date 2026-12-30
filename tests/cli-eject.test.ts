import {
    existsSync,
    mkdirSync,
    mkdtempSync,
    readFileSync,
    rmSync,
    writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, sep } from "node:path";
import { pathToFileURL } from "node:url";

import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

import { buildCmsConfig } from "../src/build-config.ts";
import { dispatchCli, runEject } from "../src/cli.ts";
import { writeConfigToDisk } from "../src/codegen.ts";
import { writeAdminFiles } from "../src/index.ts";
import type { SveltiaPagesOptions } from "../src/options.ts";

const tempDirs: string[] = [];

afterAll(() => {
    for (const dir of tempDirs) {
        rmSync(dir, { recursive: true, force: true });
    }
});

function makeTempDir(): string {
    const dir = mkdtempSync(join(tmpdir(), "sveltia-eject-"));
    tempDirs.push(dir);

    return dir;
}

const SAMPLE_OPTIONS: SveltiaPagesOptions = {
    repo: "owner/repo",
    siteUrl: "https://example.com",
    appTitle: "My CMS",
    sveltiaVersion: "5.27.1",
    collections: [
        {
            name: "posts",
            label: "Posts",
            folder: "src/content/posts",
            fields: [{ name: "title", widget: "string" }],
        },
    ],
};

function seedCodegen(
    cwd: string,
    options: SveltiaPagesOptions,
): Record<string, unknown> {
    const { config } = buildCmsConfig(options, options.siteUrl);
    const codegenDir = () => {
        const dir = join(cwd, ".astro", "integrations", "astro-sveltia-pages");

        mkdirSync(dir, { recursive: true });

        return pathToFileURL(dir + sep);
    };

    writeConfigToDisk(codegenDir, config, {
        appTitle: options.appTitle ?? "Sveltia CMS",
        sveltiaVersion: options.sveltiaVersion ?? "5.27.1",
    });

    return config;
}

function silenceLogs(): () => void {
    const logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});

    return () => {
        logSpy.mockRestore();
        errorSpy.mockRestore();
    };
}

function expectExit1(fn: () => void): void {
    const restore = silenceLogs();
    const exitSpy = vi.spyOn(process, "exit").mockImplementation(((
        code?: number | string | null,
    ) => {
        throw new Error(`process.exit(${String(code)})`);
    }) as never);

    try {
        expect(fn).toThrow(/process\.exit\(1\)/);
    } finally {
        exitSpy.mockRestore();
        restore();
    }
}

describe("astro-sveltia-pages eject", () => {
    let cwd: string;

    beforeEach(() => {
        cwd = makeTempDir();
    });

    it("prints both files and writes nothing in --dry-run mode", () => {
        seedCodegen(cwd, SAMPLE_OPTIONS);
        const restore = silenceLogs();
        let output = "";

        try {
            const logSpy = vi.spyOn(console, "log").mockImplementation((...args) => {
                output += `${args.join(" ")}\n`;
            });

            runEject(["--dry-run"], cwd);
            logSpy.mockRestore();
        } finally {
            restore();
        }

        expect(output).toContain("public");
        expect(output).toContain("config.yml");
        expect(output).toContain("index.html");
        expect(output).toContain("My CMS");
        expect(existsSync(join(cwd, "public", "admin", "config.yml"))).toBe(false);
        expect(existsSync(join(cwd, "public", "admin", "index.html"))).toBe(false);
    });

    it("matches astro build output byte-for-byte", () => {
        const config = seedCodegen(cwd, SAMPLE_OPTIONS);
        const outDir = new URL("dist-admin/", pathToFileURL(cwd + sep));
        const logger = {
            error: (message: string) => {
                throw new Error(message);
            },
        };

        writeAdminFiles(outDir, config, "My CMS", "5.27.1", logger as never);

        const restore = silenceLogs();

        try {
            runEject([], cwd);
        } finally {
            restore();
        }

        const expectedConfig = readFileSync(
            join(cwd, "dist-admin", "admin", "config.yml"),
        );
        const expectedHtml = readFileSync(
            join(cwd, "dist-admin", "admin", "index.html"),
        );

        expect(readFileSync(join(cwd, "public", "admin", "config.yml"))).toEqual(
            expectedConfig,
        );
        expect(readFileSync(join(cwd, "public", "admin", "index.html"))).toEqual(
            expectedHtml,
        );
    });

    it("refuses to overwrite existing files unless --force is passed", () => {
        seedCodegen(cwd, SAMPLE_OPTIONS);
        const target = join(cwd, "public", "admin", "config.yml");

        mkdirSync(dirname(target), { recursive: true });
        writeFileSync(target, "hand-written\n");

        expectExit1(() => runEject([], cwd));
        expect(readFileSync(target, "utf-8")).toBe("hand-written\n");

        const restore = silenceLogs();

        try {
            runEject(["--force"], cwd);
        } finally {
            restore();
        }

        expect(readFileSync(target, "utf-8")).toContain("collections:");
    });

    it("requires build metadata or explicit index.html flags", () => {
        const { config } = buildCmsConfig(SAMPLE_OPTIONS, SAMPLE_OPTIONS.siteUrl);
        const codegenDir = join(cwd, ".astro", "integrations", "astro-sveltia-pages");

        mkdirSync(codegenDir, { recursive: true });
        writeFileSync(join(codegenDir, "config.json"), JSON.stringify(config));

        expectExit1(() => runEject([], cwd));

        const restore = silenceLogs();

        try {
            runEject(
                ["--app-title", "Custom Title", "--sveltia-version", "5.27.1"],
                cwd,
            );
        } finally {
            restore();
        }

        expect(
            readFileSync(join(cwd, "public", "admin", "index.html"), "utf-8"),
        ).toContain("<title>Custom Title</title>");
    });

    it("fails with a build hint when config.json is missing", () => {
        expectExit1(() => runEject([], cwd));
    });

    it("rejects unknown flags instead of silently running", () => {
        expectExit1(() => dispatchCli(["eject", "--typo"], cwd));
    });
});
