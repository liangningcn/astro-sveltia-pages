import { createHash } from "node:crypto";

import { describe, expect, it } from "vitest";

import {
    batchQueries,
    buildBaiduParams,
    resolveBaiduCode,
    restoreTranslatedLine,
    runBaiduTranslation,
    segmentMarkdown,
    splitLanguagesByEngine,
    type BaiduDeps,
} from "../src/baidu-translate.ts";

const md5 = (text: string): string =>
    createHash("md5").update(text, "utf-8").digest("hex");

const noSleep = async (): Promise<void> => {};

describe("baidu-translate — language mapping", () => {
    it("maps common Sveltia locales to Baidu codes", () => {
        expect(resolveBaiduCode("fr")).toBe("fra");
        expect(resolveBaiduCode("es")).toBe("spa");
        expect(resolveBaiduCode("ja")).toBe("jp");
        expect(resolveBaiduCode("ko")).toBe("kor");
        expect(resolveBaiduCode("zh-CN")).toBe("zh");
        expect(resolveBaiduCode("zh-TW")).toBe("cht");
        expect(resolveBaiduCode("vi")).toBe("vie");
    });

    it("delegates unsupported locales to DeepSeek", () => {
        const split = splitLanguagesByEngine(["fr", "ar", "tr", "hi", "zh-CN", "uk"]);
        expect(split.baiduLangs).toEqual(["fr", "ar", "zh-CN"]);
        expect(split.deepseekLangs).toEqual(["tr", "hi", "uk"]);
    });

    it("allows enterprise accounts to enable extra Baidu codes", () => {
        const split = splitLanguagesByEngine(["tr", "hi", "uk"], ["tr", "uk=ukr"]);
        expect(split.baiduLangs).toEqual(["tr", "uk"]);
        expect(split.deepseekLangs).toEqual(["hi"]);
    });
});

describe("baidu-translate — signing", () => {
    it("signs appid + unencoded q + salt + secret with lowercase MD5", () => {
        const params = buildBaiduParams(
            "2015063000000001",
            "12345678",
            "apple",
            "en",
            "zh",
            "1435660288",
            md5,
        );
        expect(params.sign).toBe("f89f9594663708c1605f3d736d01d2d4");
        expect(params.q).toBe("apple");
    });
});

describe("baidu-translate — Markdown segmentation", () => {
    it("translates text fields and body while protecting identifiers and code", () => {
        const source = [
            "---",
            "title: Hello world",
            "slug: hello-world",
            "draft: false",
            "date: 2026-12-28",
            "cover: /images/hero.png",
            'description: "A short summary"',
            "---",
            "",
            "# Introduction",
            "",
            "See [the docs](https://example.com/docs) and `inlineCode`.",
            "",
            "```js",
            "const greeting = 'Do not translate me';",
            "```",
            "",
            "- First item",
            "![alt text](/img/a.png)",
        ].join("\n");

        const plan = segmentMarkdown(source);
        const queries = plan.lines
            .filter((line) => line.kind === "translate")
            .map((line) => line.query);
        const raw = plan.lines
            .filter((line) => line.kind === "raw")
            .map((line) => line.text);

        expect(queries).toEqual([
            "Hello world",
            "A short summary",
            "Introduction",
            "See [the docs](BTX0XBT) and BTX1XBT.",
            "First item",
        ]);
        expect(raw).toContain("slug: hello-world");
        expect(raw).toContain("draft: false");
        expect(raw).toContain("date: 2026-12-28");
        expect(raw).toContain("cover: /images/hero.png");
        expect(raw).toContain("const greeting = 'Do not translate me';");
        expect(raw).toContain("![alt text](/img/a.png)");
    });
});

describe("baidu-translate — batching & token restore", () => {
    it("batches within a UTF-8 byte budget", () => {
        const batches = batchQueries(["abc", "defgh", "ij"], 9);
        expect(batches).toEqual([["abc", "defgh"], ["ij"]]);
        expect(batchQueries(["abc", "defgh", "ij"], 8)).toEqual([
            ["abc"],
            ["defgh", "ij"],
        ]);
    });

    it("rejects a single line larger than the budget", () => {
        expect(() => batchQueries(["中文中文"], 5)).toThrow(/exceeding/);
    });

    it("restores tokens and rejects missing or duplicated tokens", () => {
        expect(restoreTranslatedLine("Bonjour BTX0XBT", ["[link](x)"], "# ", "")).toBe(
            "# Bonjour [link](x)",
        );
        expect(restoreTranslatedLine("Bonjour", ["[link](x)"], "", "")).toBeNull();
        expect(restoreTranslatedLine("BTX0XBT BTX0XBT", ["`code`"], "", "")).toBeNull();
    });
});

function makeMemoryFs(files: Record<string, string>) {
    const store = new Map(Object.entries(files));
    return {
        store,
        fs: {
            readFileSync: (p: string): string => {
                const value = store.get(p);
                if (value === undefined) {
                    throw new Error(`ENOENT: ${p}`);
                }
                return value;
            },
            existsSync: (p: string): boolean => store.has(p),
            writeFileSync: (p: string, c: string): void => {
                store.set(p, c);
            },
            mkdirSync: (): void => {},
        },
        path: { join: (...parts: string[]) => parts.join("/") },
    };
}

describe("baidu-translate — runBaiduTranslation", () => {
    const source = [
        "---",
        "title: Hello world",
        "slug: hello-world",
        "---",
        "",
        "# Heading",
    ].join("\n");

    it("translates supported languages, preserves structure and caches lines", async () => {
        const { fs, path, store } = makeMemoryFs({ "stage/post.md": source });
        const calls: string[] = [];
        const deps: BaiduDeps = {
            md5,
            log: () => {},
            sleep: noSleep,
            fetch: async (_url, init) => {
                const body = new URLSearchParams(String(init.body));
                calls.push(`${body.get("to")}:${body.get("q")}`);
                const q = String(body.get("q")).split("\n");
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        trans_result: q.map((src) => ({
                            src,
                            dst: `[${body.get("to")}] ${src}`,
                        })),
                    }),
                };
            },
        };

        const opts = {
            appid: "app",
            secret: "secret",
            apiBase: "https://fanyi-api.baidu.com/api/trans/vip/translate",
            files: ["stage/post.md"],
            langs: ["fr", "tr"],
            translationsDir: "i18n-translations",
            sourceLocale: "en",
            maxBytes: 4500,
            intervalMs: 0,
            fs,
            path,
        };

        const first = await runBaiduTranslation(opts, deps);
        expect(first.fallbackLangs).toEqual(["tr"]);
        expect(first.produced).toEqual(["stage/post.fr.md"]);
        expect(store.get("stage/post.fr.md")).toBe(
            [
                "---",
                "title: [fra] Hello world",
                "slug: hello-world",
                "---",
                "",
                "# [fra] Heading",
            ].join("\n"),
        );
        expect(first.apiCalls).toBe(1);
        expect(store.has("i18n-translations/baidu-fr.json")).toBe(true);

        // Second run hits the cache: no API call, same output.
        const second = await runBaiduTranslation(opts, deps);
        expect(second.apiCalls).toBe(0);
        expect(second.cachedLines).toBe(2);
        expect(calls).toHaveLength(1);
    });

    it("falls back to DeepSeek when Baidu rejects a language (58001)", async () => {
        const { fs, path } = makeMemoryFs({ "stage/post.md": source });
        const deps: BaiduDeps = {
            md5,
            log: () => {},
            sleep: noSleep,
            fetch: async () => ({
                ok: true,
                status: 200,
                json: async () => ({
                    error_code: "58001",
                    error_msg: "译文语言方向不支持",
                }),
            }),
        };

        const result = await runBaiduTranslation(
            {
                appid: "app",
                secret: "secret",
                apiBase: "https://fanyi-api.baidu.com/api/trans/vip/translate",
                files: ["stage/post.md"],
                langs: ["fr", "de"],
                translationsDir: "i18n-translations",
                sourceLocale: "en",
                maxBytes: 4500,
                intervalMs: 0,
                fs,
                path,
            },
            deps,
        );
        expect(result.fallbackLangs).toEqual(["fr", "de"]);
        expect(result.produced).toEqual([]);
    });

    it("retries transient rate-limit errors (54003)", async () => {
        const { fs, path, store } = makeMemoryFs({ "stage/post.md": source });
        let attempt = 0;
        const deps: BaiduDeps = {
            md5,
            log: () => {},
            sleep: noSleep,
            fetch: async (_url, init) => {
                attempt += 1;
                if (attempt === 1) {
                    return {
                        ok: true,
                        status: 200,
                        json: async () => ({ error_code: "54003" }),
                    };
                }
                const q = String(new URLSearchParams(String(init.body)).get("q")).split(
                    "\n",
                );
                return {
                    ok: true,
                    status: 200,
                    json: async () => ({
                        trans_result: q.map((src) => ({ src, dst: `FR:${src}` })),
                    }),
                };
            },
        };

        const result = await runBaiduTranslation(
            {
                appid: "app",
                secret: "secret",
                apiBase: "https://fanyi-api.baidu.com/api/trans/vip/translate",
                files: ["stage/post.md"],
                langs: ["fr"],
                translationsDir: "i18n-translations",
                sourceLocale: "en",
                maxBytes: 4500,
                intervalMs: 0,
                fs,
                path,
            },
            deps,
        );
        expect(attempt).toBe(2);
        expect(result.fallbackLangs).toEqual([]);
        expect(store.get("stage/post.fr.md")).toContain("title: FR:Hello world");
    });
});
