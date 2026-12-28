/**
 * Baidu Translate API support for the generated `i18n-translate.yml` workflow.
 *
 * This module is dependency-free and side-effect free: `scripts/build-templates.mjs`
 * transpiles it to plain JS and injects it into the workflow's "Translate with
 * Baidu API" step (between BAIDU_TRANSLATOR markers), so the CLI and CI share
 * one implementation. All I/O (fetch, MD5, logging, sleep, outputs) is injected
 * through {@link BaiduDeps} for straightforward unit testing.
 *
 * Baidu is used first for the 28 common languages available to every account.
 * Unsupported locales — and languages Baidu rejects at runtime (58001) or
 * cannot authenticate/quota (52003/54004/...) — are left to DeepSeek via the
 * workflow's existing pelikhan/GenAIScript steps.
 */

/** Sveltia/ISO locale code → Baidu Translate common language code. */
export const BAIDU_LOCALE_TO_CODE: Readonly<Record<string, string>> = {
    en: "en",
    zh: "zh",
    "zh-cn": "zh",
    "zh-hans": "zh",
    "zh-sg": "zh",
    "zh-tw": "cht",
    "zh-hk": "cht",
    "zh-hant": "cht",
    jp: "jp",
    ja: "jp",
    ko: "kor",
    fr: "fra",
    es: "spa",
    th: "th",
    ar: "ara",
    ru: "ru",
    pt: "pt",
    de: "de",
    it: "it",
    el: "el",
    nl: "nl",
    pl: "pl",
    bg: "bul",
    et: "est",
    da: "dan",
    fi: "fin",
    cs: "cs",
    ro: "rom",
    sl: "slo",
    sv: "swe",
    hu: "hu",
    vi: "vie",
    yue: "yue",
    wyw: "wyw",
    cht: "cht",
};

/**
 * Frontmatter keys whose values are identifiers, paths, dates, flags or
 * taxonomy — never send them to Baidu. Everything else (title, description,
 * summary, seo_title, …) is translated.
 */
export const PROTECTED_FRONTMATTER_KEYS: ReadonlySet<string> = new Set([
    "slug",
    "autotranslate",
    "translatelock",
    "draft",
    "date",
    "pubdate",
    "publishdate",
    "publish_date",
    "updateddate",
    "updated_date",
    "lastmod",
    "created",
    "modified",
    "image",
    "images",
    "thumbnail",
    "cover",
    "heroimage",
    "hero_image",
    "icon",
    "logo",
    "url",
    "link",
    "href",
    "canonical",
    "canonical_url",
    "permalink",
    "aliases",
    "id",
    "uuid",
    "uid",
    "lang",
    "locale",
    "locales",
    "layout",
    "template",
    "category",
    "categories",
    "tag",
    "tags",
    "author",
    "authors",
    "weight",
    "order",
    "priority",
    "featured",
    "status",
    "type",
    "name",
    "path",
    "file",
    "filename",
    "video",
    "audio",
    "series",
    "color",
    "size",
    "sku",
    "price",
    "currency",
    "i18n",
    "hide",
    "hidden",
    "noindex",
    "robots",
    "readingtime",
    "sitemap",
    "og_image",
    "twitter_image",
    "redirect",
    "redirect_from",
    "section",
    "group",
    "version",
    "external",
    "target",
    "rel",
]);

/** Opaque token prefix for protected spans (no angle brackets, no spaces). */
const TOKEN_RE = /BTX(\d+)XBT/g;
const TOKEN_PREFIX = "BTX";
const TOKEN_SUFFIX = "XBT";

/** Error codes that mean Baidu cannot serve this language or account. */
const FALLBACK_ERROR_CODES = new Set([
    "52003", // unauthorized user / service not enabled
    "54000", // missing required parameter
    "54001", // invalid sign
    "54004", // insufficient balance
    "58000", // invalid client IP
    "58001", // target language not supported
    "58002", // service disabled
    "58003", // IP banned
]);
const RETRYABLE_ERROR_CODES = new Set([
    "52001", // timeout
    "52002", // system error
    "54003", // rate limit
    "54005", // long query too frequent
]);

export type EngineSplit = {
    /** Original locale codes Baidu can translate. */
    baiduLangs: string[];
    /** Original locale codes delegated to DeepSeek. */
    deepseekLangs: string[];
};

export type BaiduDeps = {
    fetch: (
        url: string,
        init: Record<string, unknown>,
    ) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;
    md5: (text: string) => string;
    log: (message: string) => void;
    sleep: (ms: number) => Promise<void>;
    setOutput?: (key: string, value: string) => void;
};

export type BaiduRunOptions = {
    appid: string;
    secret: string;
    apiBase: string;
    files: string[];
    /** Original Sveltia locale codes (e.g. `fr`, `zh-CN`). */
    langs: string[];
    translationsDir: string;
    sourceLocale: string;
    maxBytes: number;
    intervalMs: number;
    /** Optional extra Baidu codes for enterprise accounts (e.g. `tr,hi`). */
    extraCodes?: string[];
    overwriteMode?: "all" | "missing";
    /** Injected Node `fs` (the workflow runner passes `require("node:fs")`). */
    fs: {
        readFileSync: (path: string, encoding: "utf-8") => string;
        existsSync: (path: string) => boolean;
        writeFileSync: (path: string, content: string, encoding: "utf-8") => void;
        mkdirSync: (path: string, options: { recursive: boolean }) => void;
    };
    /** Injected Node `path` (the workflow runner passes `require("node:path")`). */
    path: { join: (...parts: string[]) => string };
};

export type BaiduRunResult = {
    produced: string[];
    fallbackLangs: string[];
    apiCalls: number;
    cachedLines: number;
};

type TranslatableLine = {
    /** Line with protected spans replaced by BTXnXBT tokens. */
    query: string;
    /** Reconstruct a translated line by replacing tokens with original spans. */
    tokens: string[];
    /** Prefix to prepend to the translated line (frontmatter key or Markdown marker). */
    prefix: string;
    /** Suffix to append (frontmatter closing quote). */
    suffix: string;
};

type DocumentPlan = {
    /** Parallel to `lines`: either verbatim text or a translatable line. */
    lines: (
        | { kind: "raw"; text: string }
        | ({ kind: "translate" } & TranslatableLine)
    )[];
};

/**
 * Maps a Sveltia/ISO locale to a Baidu code. `extraCodes` lets enterprise
 * accounts opt into Baidu's 200+ language list (e.g. `tr`, `hi`, `ukr`).
 */
/**
 * Parses `BAIDU_LANGS` entries. Accepts either `locale=baiduCode` (e.g.
 * `uk=ukr`) or a bare Baidu code whose spelling matches the locale.
 */
export function parseExtraBaiduCodes(
    extraCodes: readonly string[],
): Record<string, string> {
    const map: Record<string, string> = {};
    for (const entry of extraCodes) {
        const parts = entry
            .split("=")
            .map((part) => part.trim().toLowerCase())
            .filter(Boolean);
        if (parts.length > 0) {
            map[parts[0]] = parts[1] ?? parts[0];
        }
    }
    return map;
}

export function resolveBaiduCode(
    locale: string,
    extraCodes: readonly string[] = [],
): string | null {
    const key = locale.trim().toLowerCase();
    return BAIDU_LOCALE_TO_CODE[key] ?? parseExtraBaiduCodes(extraCodes)[key] ?? null;
}

/** Splits target locales into Baidu-handled and DeepSeek-handled sets. */
export function splitLanguagesByEngine(
    locales: readonly string[],
    extraCodes: readonly string[] = [],
): EngineSplit {
    const baiduLangs: string[] = [];
    const deepseekLangs: string[] = [];

    for (const locale of locales) {
        if (resolveBaiduCode(locale, extraCodes)) {
            baiduLangs.push(locale);
        } else {
            deepseekLangs.push(locale);
        }
    }

    return { baiduLangs, deepseekLangs };
}

/** Baidu MD5 signature: `appid + q + salt + secret` (q must NOT be URL-encoded). */
export function buildBaiduParams(
    appid: string,
    secret: string,
    q: string,
    from: string,
    to: string,
    salt: string,
    md5: (text: string) => string,
): Record<string, string> {
    return { q, from, to, appid, salt, sign: md5(appid + q + salt + secret) };
}

/** Replaces inline code, HTML, URLs and images with opaque tokens. */
function protectInline(text: string): { query: string; tokens: string[] } {
    const tokens: string[] = [];
    const protectedRe =
        /(`[^`]*`|<!--[\s\S]*?-->|<[^>\s]+(?:\s[^>]*)?>|!\[[^\]]*\]\([^)]+\)|(?<=\]\()[^)\s]+(?:\s+"[^"]*")?(?=\))|https?:\/\/[^\s<>()]+)/g;
    const query = text.replace(protectedRe, (match) => {
        const index = tokens.push(match) - 1;
        return `${TOKEN_PREFIX}${index}${TOKEN_SUFFIX}`;
    });
    return { query, tokens };
}

function hasLetters(text: string): boolean {
    return /[\p{L}]/u.test(text);
}

function looksLikeScalarValue(value: string): boolean {
    if (!hasLetters(value)) {
        return false;
    }
    // YAML structures, references, tags, dates, numbers, booleans, paths.
    if (/^[[{|&*!>-]/.test(value) || /^(?:true|false|null|~)$/i.test(value)) {
        return false;
    }
    if (/^\d{4}-\d{2}-\d{2}/.test(value) || /^-?\d+(?:\.\d+)?$/.test(value)) {
        return false;
    }
    if (/^(?:https?:\/\/|\/|\.\.?\/)/.test(value)) {
        return false;
    }
    return true;
}

/**
 * Splits a Markdown document (frontmatter + body) into verbatim lines and
 * translatable lines with protected spans. Blank lines, code fences, HTML
 * blocks, tables and non-text frontmatter values are emitted verbatim.
 */
export function segmentMarkdown(source: string): DocumentPlan {
    const lines = source.replace(/\r\n/g, "\n").split("\n");
    const out: DocumentPlan["lines"] = [];
    let index = 0;

    // Frontmatter block at the very start (`---` or `+++`).
    const fence = lines[0]?.trim();
    if (fence === "---" || fence === "+++") {
        out.push({ kind: "raw", text: lines[0] });
        index = 1;
        let closed = false;

        while (index < lines.length) {
            const line = lines[index];
            if (line.trim() === fence) {
                out.push({ kind: "raw", text: line });
                index += 1;
                closed = true;
                break;
            }

            const match = /^(\s*)([A-Za-z0-9_-]+)(\s*:\s*)(.*)$/.exec(line);
            if (match && !PROTECTED_FRONTMATTER_KEYS.has(match[2].toLowerCase())) {
                const [, indent, key, colon, rawValue] = match;
                const quoteMatch = /^(["'])([\s\S]*)\1(s*,?\s*(?:#.*)?)$/.exec(
                    rawValue,
                );
                const quote = quoteMatch ? quoteMatch[1] : "";
                const value = quoteMatch ? quoteMatch[2] : rawValue;
                const trailing = quoteMatch ? quoteMatch[3] : "";

                if (looksLikeScalarValue(value)) {
                    const { query, tokens } = protectInline(value);
                    out.push({
                        kind: "translate",
                        query,
                        tokens,
                        prefix: `${indent}${key}${colon}${quote}`,
                        suffix: `${quote}${trailing}`,
                    });
                    index += 1;
                    continue;
                }
            }

            out.push({ kind: "raw", text: line });
            index += 1;
        }

        if (!closed) {
            // Unterminated frontmatter: leave the rest untouched.
            return { lines: out };
        }
    }

    let inFence = false;
    let fenceMarker = "";

    for (; index < lines.length; index += 1) {
        const line = lines[index];
        const fenceMatch = /^\s*(`{3,}|~{3,})/.exec(line);

        if (fenceMatch) {
            if (!inFence) {
                inFence = true;
                fenceMarker = fenceMatch[1][0];
            } else if (fenceMatch[1][0] === fenceMarker) {
                inFence = false;
                fenceMarker = "";
            }
            out.push({ kind: "raw", text: line });
            continue;
        }
        if (inFence || !line.trim()) {
            out.push({ kind: "raw", text: line });
            continue;
        }
        // Pure HTML/comments, table separators, standalone images.
        if (
            /^\s*(?:<!--|<\/?[A-Za-z][^>]*>|\|[\s:|-]+\|?\s*)$/.test(line) ||
            /^\s*!\[[^\]]*\]\([^)]+\)\s*$/.test(line)
        ) {
            out.push({ kind: "raw", text: line });
            continue;
        }

        // Preserve Markdown structural prefixes outside the translated text.
        const prefixMatch = /^(\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s*))/.exec(line);
        const prefix = prefixMatch ? prefixMatch[1] : "";
        const body = line.slice(prefix.length);
        if (!hasLetters(body)) {
            out.push({ kind: "raw", text: line });
            continue;
        }

        const { query, tokens } = protectInline(body);
        if (!hasLetters(query)) {
            out.push({ kind: "raw", text: line });
            continue;
        }

        out.push({ kind: "translate", query, tokens, prefix, suffix: "" });
    }

    return { lines: out };
}

/** Groups query lines into batches within `maxBytes` UTF-8 bytes. */
export function batchQueries(items: readonly string[], maxBytes: number): string[][] {
    const batches: string[][] = [];
    let current: string[] = [];
    let bytes = 0;

    for (const item of items) {
        const itemBytes = Buffer.byteLength(item, "utf-8");
        if (itemBytes > maxBytes) {
            throw new Error(
                `A single translation line is ${itemBytes} bytes, exceeding BAIDU_MAX_BYTES=${maxBytes}.`,
            );
        }
        const addedBytes = itemBytes + (current.length ? 1 : 0);
        if (current.length > 0 && bytes + addedBytes > maxBytes) {
            batches.push(current);
            current = [];
            bytes = 0;
        }
        current.push(item);
        bytes += itemBytes + (current.length > 1 ? 1 : 0);
    }
    if (current.length > 0) {
        batches.push(current);
    }
    return batches;
}

/** Restores protected spans and checks that no token was lost or duplicated. */
export function restoreTranslatedLine(
    translated: string,
    tokens: readonly string[],
    prefix: string,
    suffix: string,
): string | null {
    const found = new Set<number>();
    let valid = true;
    const restored = translated.replace(TOKEN_RE, (match, rawIndex: string) => {
        const index = Number(rawIndex);
        if (index >= tokens.length || found.has(index)) {
            valid = false;
            return match;
        }
        found.add(index);
        return tokens[index];
    });
    if (!valid || found.size !== tokens.length) {
        return null;
    }
    return `${prefix}${restored}${suffix}`;
}

/**
 * Runs Baidu translation across all staged EN files for the given locales.
 * Languages that Baidu rejects are collected in `fallbackLangs` so the
 * workflow can hand them to DeepSeek without losing any translation.
 */
export async function runBaiduTranslation(
    opts: BaiduRunOptions,
    deps: BaiduDeps,
): Promise<BaiduRunResult> {
    const { fs, path } = opts;

    const result: BaiduRunResult = {
        produced: [],
        fallbackLangs: [],
        apiCalls: 0,
        cachedLines: 0,
    };
    fs.mkdirSync(opts.translationsDir, { recursive: true });

    const documents = opts.files.map((file) => {
        const source = fs.readFileSync(file, "utf-8");
        return {
            file,
            plan: segmentMarkdown(source),
            outBase: file.replace(/\.md$/, ""),
        };
    });

    for (const lang of opts.langs) {
        const code = resolveBaiduCode(lang, opts.extraCodes);
        if (!code) {
            result.fallbackLangs.push(lang);
            continue;
        }

        const cachePath = path.join(
            opts.translationsDir,
            `baidu-${lang.toLowerCase()}.json`,
        );
        const cache: Record<string, string> = fs.existsSync(cachePath)
            ? JSON.parse(fs.readFileSync(cachePath, "utf-8"))
            : {};

        let failed = false;
        const failLanguage = (reason: string): void => {
            deps.log(
                `::warning::百度翻译放弃 ${lang}（${code}）：${reason}；回退 DeepSeek。`,
            );
            result.fallbackLangs.push(lang);
            failed = true;
        };

        const translateBatch = async (batch: string[]): Promise<string[] | null> => {
            const q = batch.join("\n");
            for (let attempt = 0; attempt < 4; attempt += 1) {
                const salt = String(
                    Date.now() + attempt * 1000 + Math.floor(Math.random() * 1e6),
                );
                const params = buildBaiduParams(
                    opts.appid,
                    opts.secret,
                    q,
                    opts.sourceLocale === "zh" ? "zh" : "auto",
                    code,
                    salt,
                    deps.md5,
                );
                const body = new URLSearchParams(params).toString();
                let payload: unknown;
                try {
                    const response = await deps.fetch(opts.apiBase, {
                        method: "POST",
                        headers: {
                            "Content-Type": "application/x-www-form-urlencoded",
                        },
                        body,
                    });
                    result.apiCalls += 1;
                    payload = await response.json();
                } catch (error) {
                    if (attempt === 3) {
                        failLanguage(`网络请求失败：${String(error)}`);
                        return null;
                    }
                    await deps.sleep(1000 * (attempt + 1));
                    continue;
                }

                const data = payload as {
                    error_code?: string;
                    error_msg?: string;
                    trans_result?: { src: string; dst: string }[];
                };

                if (data.error_code) {
                    const code = String(data.error_code);
                    if (RETRYABLE_ERROR_CODES.has(code) && attempt < 3) {
                        deps.log(
                            `百度翻译 ${lang} 返回 ${code}（${data.error_msg ?? ""}），${attempt + 1}s 后重试。`,
                        );
                        await deps.sleep(1000 * (attempt + 1));
                        continue;
                    }
                    const category = FALLBACK_ERROR_CODES.has(code)
                        ? "百度服务不可用"
                        : "未知错误";
                    failLanguage(
                        `error_code ${code}（${category}：${data.error_msg ?? "无详情"}）`,
                    );
                    return null;
                }

                const results = data.trans_result;
                if (!Array.isArray(results) || results.length !== batch.length) {
                    failLanguage(
                        `trans_result 长度 ${results?.length ?? 0} 与请求行数 ${batch.length} 不一致`,
                    );
                    return null;
                }
                return results.map((item) => item.dst);
            }
            failLanguage("重试后仍未成功");
            return null;
        };

        for (const doc of documents) {
            if (failed) {
                break;
            }
            const target = `${doc.outBase}.${lang.toLowerCase()}.md`;
            if (opts.overwriteMode === "missing" && fs.existsSync(target)) {
                deps.log(`跳过已存在译文（OVERWRITE_MODE=missing）：${target}`);
                continue;
            }

            const outLines: string[] = [];
            const uncached: { index: number; query: string }[] = [];

            doc.plan.lines.forEach((line, lineIndex) => {
                if (line.kind === "raw") {
                    outLines.push(line.text);
                    return;
                }
                const hit = cache[line.query];
                if (typeof hit === "string") {
                    const restored = restoreTranslatedLine(
                        hit,
                        line.tokens,
                        line.prefix,
                        line.suffix,
                    );
                    if (restored === null) {
                        outLines.push(line.query);
                        return;
                    }
                    result.cachedLines += 1;
                    outLines.push(restored);
                    return;
                }
                outLines.push("");
                uncached.push({ index: lineIndex, query: line.query });
            });

            if (uncached.length > 0) {
                let batches: string[][];
                try {
                    batches = batchQueries(
                        uncached.map((item) => item.query),
                        opts.maxBytes,
                    );
                } catch (error) {
                    failLanguage(String(error));
                    break;
                }

                let cursor = 0;
                for (const batch of batches) {
                    const translated = await translateBatch(batch);
                    if (translated === null) {
                        break;
                    }
                    batch.forEach((query, offset) => {
                        const item = uncached[cursor + offset];
                        cache[query] = translated[offset];
                        const line = doc.plan.lines[item.index];
                        if (line.kind !== "translate") {
                            return;
                        }
                        const restored = restoreTranslatedLine(
                            translated[offset],
                            line.tokens,
                            line.prefix,
                            line.suffix,
                        );
                        if (restored === null) {
                            failLanguage("译文中的占位标记丢失或损坏");
                            return;
                        }
                        outLines[item.index] = restored;
                    });
                    cursor += batch.length;
                    if (failed) {
                        break;
                    }
                    if (opts.intervalMs > 0) {
                        await deps.sleep(opts.intervalMs);
                    }
                }
            }

            if (failed) {
                break;
            }
            fs.writeFileSync(target, outLines.join("\n"), "utf-8");
            result.produced.push(target);
        }

        if (!failed) {
            fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), "utf-8");
            deps.log(
                `✅ 百度翻译完成 ${lang}（${code}）：${documents.length} 个文件。`,
            );
        }
    }

    return result;
}
