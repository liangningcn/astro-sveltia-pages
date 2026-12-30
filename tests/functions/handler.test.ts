import { describe, expect, it, vi } from "vitest";

import type { PlatformAdapter, PlatformContext } from "../../src/functions/adapter.ts";
import { cloudflareAdapter } from "../../src/functions/cloudflare.ts";
import { denoAdapter } from "../../src/functions/deno.ts";
import { edgeoneAdapter } from "../../src/functions/edgeone.ts";
import { createAuthHandler } from "../../src/functions/handler.ts";
import { netlifyAdapter } from "../../src/functions/netlify.ts";
import { signState } from "../../src/functions/state.ts";
import { vercelAdapter } from "../../src/functions/vercel.ts";

const CLIENT_ID = "client-id";
const CLIENT_SECRET = "client-secret";
const NOW = 1_700_000_000_000;

type ContextOptions = {
    env?: Record<string, string>;
    headers?: Record<string, string>;
    clientIp?: string;
};

function createRequest(
    url: string,
    options: ContextOptions = {},
    extra: Record<string, unknown> = {},
): Request {
    return {
        url,
        method: "GET",
        headers: new Headers(options.headers),
        ...extra,
    } as unknown as Request;
}

function createCloudflareContext(
    url: string,
    options: ContextOptions = {},
): PlatformContext {
    return {
        request: createRequest(url, options),
        env: {
            GITHUB_CLIENT_ID: CLIENT_ID,
            GITHUB_CLIENT_SECRET: CLIENT_SECRET,
            ...options.env,
        },
    };
}

function createEdgeOneContext(
    url: string,
    options: ContextOptions = {},
): PlatformContext {
    return {
        request: createRequest(url, options, {
            eo: { clientIp: options.clientIp ?? "203.0.113.42" },
        }),
        env: {
            GITHUB_CLIENT_ID: CLIENT_ID,
            GITHUB_CLIENT_SECRET: CLIENT_SECRET,
            ...options.env,
        },
    };
}

function createVercelContext(
    url: string,
    options: ContextOptions = {},
): PlatformContext {
    const headers: Record<string, string> = {
        "x-vercel-forwarded-for": options.clientIp ?? "198.51.100.9",
        ...options.headers,
    };

    return {
        request: createRequest(url, { ...options, headers }),
        env: {
            GITHUB_CLIENT_ID: CLIENT_ID,
            GITHUB_CLIENT_SECRET: CLIENT_SECRET,
            ...options.env,
        },
    };
}

function createNetlifyContext(
    url: string,
    options: ContextOptions = {},
): PlatformContext {
    return {
        request: createRequest(url, options),
        env: {
            GITHUB_CLIENT_ID: CLIENT_ID,
            GITHUB_CLIENT_SECRET: CLIENT_SECRET,
            ...options.env,
        },
        site: { url: "https://example.com" },
        ip: options.clientIp ?? "198.51.100.10",
        geo: { ip: options.clientIp ?? "198.51.100.10" },
    };
}

function createDenoContext(url: string, options: ContextOptions = {}): PlatformContext {
    const headers: Record<string, string> = {
        "x-forwarded-for": options.clientIp ?? "203.0.113.44",
        ...options.headers,
    };

    return {
        request: createRequest(url, { ...options, headers }),
        env: {
            GITHUB_CLIENT_ID: CLIENT_ID,
            GITHUB_CLIENT_SECRET: CLIENT_SECRET,
            ...options.env,
        },
    };
}

const PLATFORMS: {
    name: string;
    adapter: PlatformAdapter;
    createContext: (url: string, options?: ContextOptions) => PlatformContext;
}[] = [
    {
        name: "cloudflare",
        adapter: cloudflareAdapter,
        createContext: createCloudflareContext,
    },
    { name: "edgeone", adapter: edgeoneAdapter, createContext: createEdgeOneContext },
    { name: "vercel", adapter: vercelAdapter, createContext: createVercelContext },
    { name: "netlify", adapter: netlifyAdapter, createContext: createNetlifyContext },
    { name: "deno", adapter: denoAdapter, createContext: createDenoContext },
];

function createFetchMock(payload: Record<string, unknown>): typeof fetch {
    return vi.fn(
        async () =>
            new Response(JSON.stringify(payload), {
                headers: { "Content-Type": "application/json" },
            }),
    ) as unknown as typeof fetch;
}

describe.each(PLATFORMS)("createAuthHandler ($name)", ({ adapter, createContext }) => {
    const handler = createAuthHandler({
        adapter,
        now: () => NOW,
        fetch: createFetchMock({ access_token: "gho_token" }),
    });

    it("redirects to GitHub with a signed state", async () => {
        const context = createContext("https://example.com/auth", {
            env: { SITE_URL: "https://example.com" },
        });
        const response = await handler(context);

        expect(response.status).toBe(302);

        const location = new URL(response.headers.get("location") ?? "");

        expect(location.origin + location.pathname).toBe(
            "https://github.com/login/oauth/authorize",
        );
        expect(location.searchParams.get("client_id")).toBe(CLIENT_ID);
        expect(location.searchParams.get("redirect_uri")).toBe(
            "https://example.com/auth",
        );
        expect(location.searchParams.get("scope")).toBe("repo,user");
        expect(signState(CLIENT_SECRET, NOW).split(".")[0]).toBe(
            location.searchParams.get("state")?.split(".")[0],
        );
    });

    it("exchanges the code and hands the token to the CMS with a fixed targetOrigin", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            {
                env: {
                    SITE_URL: "https://example.com",
                    CMS_ORIGIN: "https://cms.example.com",
                },
            },
        );
        const response = await handler(context);
        const html = await response.text();

        expect(response.status).toBe(200);
        expect(html).toContain("authorization:github:success:");
        expect(html).toContain("gho_token");
        // The token is posted to a fixed, configured origin (never "*").
        expect(html).toContain('var cmsOrigin = "https://cms.example.com";');
        expect(html).toContain("postMessage(message, cmsOrigin)");
        expect(html).not.toContain('postMessage(message, "*")');
    });

    it("ships a CSP that keeps the inline handover script runnable", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            {
                env: {
                    SITE_URL: "https://example.com",
                    CMS_ORIGIN: "https://example.com",
                },
            },
        );
        const response = await handler(context);
        const csp = response.headers.get("content-security-policy") ?? "";
        const directives = new Map(
            csp.split(";").map((part) => {
                const [name, ...value] = part.trim().split(/\s+/);
                return [name, value] as const;
            }),
        );

        // The page only runs its own inline script and style: the policy must
        // allow both, and a wrapper that adds headers "when missing" must find
        // the CSP already present so it cannot replace it with `default-src
        // 'none'` (which blocks the script and aborts the sign-in).
        expect(directives.get("script-src")).toEqual(["'unsafe-inline'"]);
        expect(directives.get("style-src")).toEqual(["'unsafe-inline'"]);
        expect(directives.get("frame-ancestors")).toEqual(["'none'"]);
        expect(response.headers.get("cache-control")).toBe("no-store");
    });

    it("declares a non-restrictive Cross-Origin-Opener-Policy for the handover popup", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            {
                env: {
                    SITE_URL: "https://example.com",
                    CMS_ORIGIN: "https://example.com",
                },
            },
        );
        const response = await handler(context);

        // `same-origin` / `same-origin-allow-popups` on this response severs
        // the popup from the CMS window (window.opener becomes null), so the
        // token never reaches the CMS. A wrapper that adds headers "when
        // missing" must find the policy already present.
        expect(response.headers.get("cross-origin-opener-policy")).toBe("unsafe-none");
    });

    it("escapes script-breaking characters (including U+2028/U+2029) in the token", async () => {
        const dangerousToken = 'tok<>&\u2028\u2029"';
        const escapingHandler = createAuthHandler({
            adapter,
            now: () => NOW,
            fetch: createFetchMock({ access_token: dangerousToken }),
        });
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            {
                env: {
                    SITE_URL: "https://example.com",
                    CMS_ORIGIN: "https://cms.example.com",
                },
            },
        );
        const response = await escapingHandler(context);
        const html = await response.text();

        expect(response.status).toBe(200);
        // Raw line/paragraph separators and HTML tag brackets must never reach
        // the inline <script> string literal; they are emitted as unicode
        // escapes so the handover script stays syntactically valid.
        expect(html).not.toContain("\u2028");
        expect(html).not.toContain("\u2029");
        expect(html).not.toContain('var token = "tok<>&');
        expect(html).toContain(
            'var token = "tok\\u003c\\u003e\\u0026\\u2028\\u2029\\"";',
        );
    });

    it("returns 500 when CMS_ORIGIN is missing", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            { env: { SITE_URL: "https://example.com" } },
        );
        const response = await handler(context);

        expect(response.status).toBe(500);
        expect(await response.text()).not.toContain("postMessage");
    });

    it("returns 500 when CMS_ORIGIN is not https/localhost", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            {
                env: {
                    SITE_URL: "https://example.com",
                    CMS_ORIGIN: "http://evil.example.com",
                },
            },
        );
        const response = await handler(context);

        expect(response.status).toBe(500);
    });

    it("rejects an unmarshalable CMS_ORIGIN", async () => {
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
            { env: { SITE_URL: "https://example.com", CMS_ORIGIN: "not a url" } },
        );
        const response = await handler(context);

        expect(response.status).toBe(500);
    });

    it("rejects a callback without a state", async () => {
        const context = createContext("https://example.com/auth?code=oauth-code");
        const response = await handler(context);

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: "Missing state" });
    });

    it("rejects a forged state", async () => {
        const context = createContext(
            "https://example.com/auth?code=oauth-code&state=1700000000000.deadbeef",
        );
        const response = await handler(context);

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: "Invalid or expired state" });
    });

    it("rejects an expired state", async () => {
        const state = signState(CLIENT_SECRET, NOW - 11 * 60 * 1000);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
        );
        const response = await handler(context);

        expect(response.status).toBe(400);
        expect(await response.json()).toEqual({ error: "Invalid or expired state" });
    });

    it("returns 500 when the credentials are missing", async () => {
        const context = createContext("https://example.com/auth", {
            env: { GITHUB_CLIENT_ID: "", GITHUB_CLIENT_SECRET: "" },
        });
        const response = await handler(context);

        expect(response.status).toBe(500);
    });

    it("returns 400 when GitHub rejects the code", async () => {
        const failing = createAuthHandler({
            adapter,
            now: () => NOW,
            fetch: createFetchMock({
                error: "bad_verification_code",
                error_description: "The code passed is incorrect or expired.",
            }),
        });
        const state = signState(CLIENT_SECRET, NOW);
        const context = createContext(
            `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
        );
        const response = await failing(context);

        expect(response.status).toBe(400);
    });

    it("answers CORS preflight requests", async () => {
        const context = createContext("https://example.com/auth");
        const response = await handler({
            ...context,
            request: new Request(context.request.url, {
                method: "OPTIONS",
                headers: context.request.headers,
            }),
        });

        expect(response.status).toBe(204);
        expect(response.headers.get("Access-Control-Allow-Methods")).toContain("GET");
    });
});

describe("createAuthHandler - rate limiting", () => {
    it("rejects requests above the limit", async () => {
        const handler = createAuthHandler({
            adapter: cloudflareAdapter,
            now: () => NOW,
            rateLimit: { limit: 1, windowMs: 60_000 },
            fetch: createFetchMock({ access_token: "gho_token" }),
        });
        const context = createCloudflareContext("https://example.com/auth");

        expect((await handler(context)).status).toBe(302);
        expect((await handler(context)).status).toBe(429);
    });
});

describe("createAuthHandler - custom rate limit keys", () => {
    it("buckets by keyResolver instead of the platform client IP", async () => {
        const handler = createAuthHandler({
            adapter: cloudflareAdapter,
            now: () => NOW,
            rateLimit: {
                limit: 1,
                windowMs: 60_000,
                keyResolver: (request) => request.headers.get("x-api-key") ?? "anon",
            },
            fetch: createFetchMock({ access_token: "gho_token" }),
        });
        const context = (key: string) =>
            createCloudflareContext("https://example.com/auth", {
                headers: { "x-api-key": key },
                clientIp: "203.0.113.1",
            });

        expect((await handler(context("a"))).status).toBe(302);
        expect((await handler(context("b"))).status).toBe(302);
        expect((await handler(context("a"))).status).toBe(429);
    });

    it("uses a stricter separate bucket for unknown keys when configured", async () => {
        const handler = createAuthHandler({
            adapter: edgeoneAdapter,
            now: () => NOW,
            rateLimit: { limit: 3, windowMs: 60_000, unknownBucketLimit: 1 },
            fetch: createFetchMock({ access_token: "gho_token" }),
        });
        const unknown = () =>
            createEdgeOneContext("https://example.com/auth", { clientIp: "" });
        const known = () =>
            createEdgeOneContext("https://example.com/auth", {
                clientIp: "203.0.113.10",
            });

        expect((await handler(known())).status).toBe(302);
        expect((await handler(unknown())).status).toBe(302);
        expect((await handler(unknown())).status).toBe(429);
        // Unknown hits must not consume the named-IP bucket.
        expect((await handler(known())).status).toBe(302);
    });

    it("keeps the shared unknown bucket when unknownBucketLimit is omitted", async () => {
        const handler = createAuthHandler({
            adapter: edgeoneAdapter,
            now: () => NOW,
            rateLimit: { limit: 2, windowMs: 60_000 },
            fetch: createFetchMock({ access_token: "gho_token" }),
        });
        const unknown = () =>
            createEdgeOneContext("https://example.com/auth", { clientIp: "" });

        expect((await handler(unknown())).status).toBe(302);
        expect((await handler(unknown())).status).toBe(302);
        expect((await handler(unknown())).status).toBe(429);
    });
});

describe("createAuthHandler - platform parity", () => {
    it("produces the same redirect on every platform", async () => {
        const locations = await Promise.all(
            PLATFORMS.map(async ({ adapter, createContext }) => {
                const handler = createAuthHandler({
                    adapter,
                    now: () => NOW,
                    fetch: createFetchMock({ access_token: "gho_token" }),
                });
                const response = await handler(
                    createContext("https://example.com/auth", {
                        env: { SITE_URL: "https://example.com" },
                    }),
                );

                return response.headers.get("location");
            }),
        );

        // Every platform must produce the same authorize URL.
        for (const loc of locations) {
            expect(loc).toBe(locations[0]);
        }
    });

    it("produces the same token handover on every platform", async () => {
        const pages = await Promise.all(
            PLATFORMS.map(async ({ adapter, createContext }) => {
                const handler = createAuthHandler({
                    adapter,
                    now: () => NOW,
                    fetch: createFetchMock({ access_token: "gho_token" }),
                });
                const state = signState(CLIENT_SECRET, NOW);
                const response = await handler(
                    createContext(
                        `https://example.com/auth?code=oauth-code&state=${encodeURIComponent(state)}`,
                        {
                            env: {
                                SITE_URL: "https://example.com",
                                CMS_ORIGIN: "https://example.com",
                            },
                        },
                    ),
                );

                return response.text();
            }),
        );

        for (const page of pages) {
            expect(page).toBe(pages[0]);
        }
    });
});
