import {
    UNKNOWN_CLIENT_IP,
    type AdapterName,
    type PlatformAdapter,
    type PlatformContext,
} from "./adapter.js";
import { adapterFor, detectAdapter } from "./detect.js";
import {
    createRateLimiter,
    DEFAULT_RATE_LIMIT,
    type RateLimitOptions,
} from "./rate-limit.js";
import { signState, verifyState } from "./state.js";

const GITHUB_AUTHORIZE_URL = "https://github.com/login/oauth/authorize";
const GITHUB_TOKEN_URL = "https://github.com/login/oauth/access_token";
const DEFAULT_SCOPE = "repo,user";

/** Options of {@link createAuthHandler}. */
export type AuthHandlerOptions = {
    /**
     * Platform adapter. Pass `"auto"` (the default) to detect the platform
     * per request, which lets one bundle serve both platforms.
     */
    adapter?: PlatformAdapter | "auto";
    /**
     * Deployment platform. `"auto"` (the default) detects the platform per
     * request; `"cloudflare"` and `"edgeone"` pin it.
     */
    platform?: AdapterName;
    /** Overridable `fetch`, used by the tests. */
    fetch?: typeof fetch;
    /** Timestamp source, used by the state TTL and the rate limiter. */
    now?: () => number;
    /** Rate limit settings; `null` disables the limit entirely. */
    rateLimit?: RateLimitOptions | null;
    /** GitHub OAuth scope. */
    scope?: string;
};

/** Request handler shared by every platform entry point. */
export type AuthHandler = (context: PlatformContext) => Promise<Response>;

type TokenResponse = {
    access_token?: string;
    error?: string;
    error_description?: string;
};

// OAuth error payloads and the token handover page must never be cached:
// intermediaries or the browser could otherwise serve a stale token page.
const NO_STORE_HEADERS = { "Cache-Control": "no-store" } as const;

function jsonResponse(body: unknown, status: number): Response {
    return new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...NO_STORE_HEADERS },
    });
}

/**
 * CSP of the token handover page.
 *
 * The page hands the token over with an inline `<script>`, so the response
 * must carry a CSP that lets that script run. Sites often wrap this handler
 * to add security headers "only when missing"; without an explicit CSP here
 * such a wrapper adds `default-src 'none'`, the browser blocks the inline
 * script, the token never reaches the CMS and the sign-in ends with
 * "Authentication aborted" once the popup is closed. The page loads nothing
 * but its own inline script and style, and is never cached.
 */
const SUCCESS_PAGE_CSP = [
    "default-src 'none'",
    "script-src 'unsafe-inline'",
    "style-src 'unsafe-inline'",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'none'",
].join("; ");

/**
 * Cross-Origin-Opener-Policy of the token handover page.
 *
 * The page runs inside the sign-in popup and hands the token over through
 * `window.opener.postMessage()`. A restrictive policy on this very response
 * (`same-origin` or `same-origin-allow-popups`) makes the browser sever the
 * popup from the CMS window, so `window.opener` is `null` there: the token is
 * never posted, the popup does not close and the sign-in ends with
 * "Authentication aborted". Sites often wrap this handler to add security
 * headers "only when missing", so the page declares the non-restrictive
 * policy itself and such a wrapper cannot replace it.
 */
const SUCCESS_PAGE_COOP = "unsafe-none";

function htmlResponse(html: string): Response {
    return new Response(html, {
        headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Content-Security-Policy": SUCCESS_PAGE_CSP,
            "Cross-Origin-Opener-Policy": SUCCESS_PAGE_COOP,
            ...NO_STORE_HEADERS,
        },
    });
}

/**
 * Escapes a value for safe embedding inside a `<script>` text node.
 *
 * `JSON.stringify` alone does not escape `<`, `>` or `&`, so a value
 * containing them could break out of the script element. We additionally turn
 * those into unicode escapes and neutralise the lone-surrogate line
 * separators U+2028/U+2029 that would otherwise be a syntax error in a JS
 * string literal.
 */
function escapeScriptString(value: string): string {
    return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (char) => {
        switch (char) {
            case "<":
                return "\\u003c";
            case ">":
                return "\\u003e";
            case "&":
                return "\\u0026";
            case "\u2028":
                return "\\u2028";
            default:
                return "\\u2029";
        }
    });
}

/**
 * Validates the `CMS_ORIGIN` the token is posted back to.
 *
 * Only `https` origins and plain-`http` `localhost` are accepted; a wildcard
 * or any other scheme would let the token reach an attacker-controlled window.
 * Returns the normalized origin (`proto://host[:port]`) or `null`.
 */
function parseCmsOrigin(value: string | undefined): string | null {
    if (!value) {
        return null;
    }

    let url: URL;

    try {
        url = new URL(value);
    } catch {
        return null;
    }

    const isHttps = url.protocol === "https:";
    const isLocalhostHttp =
        url.protocol === "http:" &&
        (url.hostname === "localhost" || url.hostname === "127.0.0.1");

    if (!isHttps && !isLocalhostHttp) {
        return null;
    }

    return url.origin;
}

/**
 * Builds the page that hands the token over to Sveltia CMS.
 *
 * The token is posted to a single, fixed `targetOrigin` (`CMS_ORIGIN`). It is
 * never posted to `"*"`, so a window that did not open the popup (an attacker
 * page) cannot receive it. The receiving CMS must still verify
 * `event.origin` matches `CMS_ORIGIN` before trusting the message.
 */
function successPage(token: string, origin: string, cmsOrigin: string): string {
    const tokenLiteral = escapeScriptString(token);
    const originLiteral = escapeScriptString(origin);
    const cmsOriginLiteral = escapeScriptString(cmsOrigin);

    return `<!DOCTYPE html>
<html lang="zh">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>授权成功</title>
  <style>
    body {
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      justify-content: center;
      align-items: center;
      height: 100vh;
      margin: 0;
      background: #f5f5f5;
    }
    .container {
      text-align: center;
      padding: 2rem;
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(0, 0, 0, 0.1);
    }
    .success {
      color: #22c55e;
      font-size: 1.2rem;
      margin-bottom: 1rem;
    }
    .loading {
      color: #666;
      font-size: 0.9rem;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="success">✓ 授权成功</div>
    <div class="loading">正在返回管理后台...</div>
  </div>
  <script>
    (function () {
      var token = ${tokenLiteral};
      var origin = ${originLiteral};
      var cmsOrigin = ${cmsOriginLiteral};
      // The token is posted only to the configured CMS origin. The receiving
      // CMS must still verify event.origin matches CMS_ORIGIN.
      var message = "authorization:github:success:" + JSON.stringify({ token: token });

      if (window.opener && window.opener !== window) {
        try {
          window.opener.postMessage(message, cmsOrigin);
          setTimeout(function () {
            window.close();
          }, 1000);
        } catch (error) {
          window.location.href = origin + "/admin/#access_token=" + encodeURIComponent(token);
        }
      } else {
        window.location.href = origin + "/admin/#access_token=" + encodeURIComponent(token);
      }
    })();
  </script>
</body>
</html>`;
}

function preflightResponse(
    context: PlatformContext,
    url: URL,
    adapter: PlatformAdapter,
): Response {
    const productionOrigin = adapter.getEnv(context, "SITE_URL")?.trim() || url.origin;
    const allowOrigin =
        adapter.getEnv(context, "ENVIRONMENT") === "production"
            ? productionOrigin
            : "*";

    return new Response(null, {
        status: 204,
        headers: {
            "Access-Control-Allow-Origin": allowOrigin,
            "Access-Control-Allow-Methods": "GET, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type",
            "Access-Control-Max-Age": "86400",
            ...NO_STORE_HEADERS,
        },
    });
}

/**
 * Creates the platform-agnostic GitHub OAuth handler.
 *
 * The handler owns the whole OAuth flow (state signing, token exchange,
 * `postMessage` handover); the adapter only provides the runtime details that
 * differ between Cloudflare Pages and EdgeOne Pages.
 */
export function createAuthHandler(options: AuthHandlerOptions = {}): AuthHandler {
    const adapter = options.adapter ?? adapterFor(options.platform ?? "auto");
    const now = options.now ?? ((): number => Date.now());
    const fetchImpl = options.fetch ?? globalThis.fetch;
    const scope = options.scope ?? DEFAULT_SCOPE;
    const rateLimit =
        options.rateLimit === undefined ? DEFAULT_RATE_LIMIT : options.rateLimit;
    const limiter = rateLimit === null ? null : createRateLimiter(rateLimit);
    // Separate bucket for requests whose key is `unknown`, so a single weak
    // platform can be tightened without affecting clients with a real IP.
    // When omitted, unknown keys share the normal limiter (backward compatible).
    const unknownLimiter =
        rateLimit?.unknownBucketLimit === undefined
            ? null
            : createRateLimiter({
                  limit: rateLimit.unknownBucketLimit,
                  windowMs: rateLimit.windowMs,
              });

    return async function handleAuth(context: PlatformContext): Promise<Response> {
        const request = context.request;
        const url = new URL(request.url);
        // `adapterFor("auto")` returns the `autoAdapter` object (not the
        // string `"auto"`), so both selectors must be resolved per request.
        // Otherwise every call to getEnv/getClientIp/getOrigin re-detects.
        const resolvedAdapter =
            adapter === "auto" || adapter.name === "auto"
                ? detectAdapter(context)
                : adapter;

        if (request.method === "OPTIONS") {
            return preflightResponse(context, url, resolvedAdapter);
        }

        const clientId = resolvedAdapter.getEnv(context, "GITHUB_CLIENT_ID")?.trim();
        const clientSecret = resolvedAdapter
            .getEnv(context, "GITHUB_CLIENT_SECRET")
            ?.trim();

        if (!clientId || !clientSecret) {
            return jsonResponse(
                { error: "GitHub OAuth credentials not configured" },
                500,
            );
        }

        if (rateLimit && limiter) {
            const key = rateLimit.keyResolver
                ? rateLimit.keyResolver(request, context)
                : resolvedAdapter.getClientIp(request, context);
            const active =
                key === UNKNOWN_CLIENT_IP && unknownLimiter ? unknownLimiter : limiter;

            if (!active.hit(key, now())) {
                return jsonResponse({ error: "Too many requests" }, 429);
            }
        }

        const origin = resolvedAdapter.getOrigin(context, url);
        const redirectUri = `${origin}/auth`;
        const code = url.searchParams.get("code");

        if (!code) {
            const state = signState(clientSecret, now());
            const authorizeUrl = new URL(GITHUB_AUTHORIZE_URL);

            authorizeUrl.searchParams.set("client_id", clientId);
            authorizeUrl.searchParams.set("redirect_uri", redirectUri);
            authorizeUrl.searchParams.set("scope", scope);
            authorizeUrl.searchParams.set("state", state);

            return Response.redirect(authorizeUrl.toString(), 302);
        }

        const state = url.searchParams.get("state");

        if (!state) {
            return jsonResponse({ error: "Missing state" }, 400);
        }

        if (!verifyState(clientSecret, state, now())) {
            return jsonResponse({ error: "Invalid or expired state" }, 400);
        }

        const abortController = new AbortController();
        // Edge runtimes kill long-running functions; bound the upstream call so
        // a stalled GitHub endpoint cannot hang the whole OAuth exchange.
        const timeoutId = setTimeout(() => abortController.abort(), 10_000);

        try {
            const tokenResponse = await fetchImpl(GITHUB_TOKEN_URL, {
                method: "POST",
                signal: abortController.signal,
                headers: {
                    Accept: "application/json",
                    "Content-Type": "application/json",
                },
                body: JSON.stringify({
                    client_id: clientId,
                    client_secret: clientSecret,
                    code,
                    redirect_uri: redirectUri,
                }),
            });
            const tokenData = (await tokenResponse.json()) as TokenResponse;

            if (tokenData.error) {
                return jsonResponse(
                    { error: tokenData.error_description || tokenData.error },
                    400,
                );
            }

            const token = tokenData.access_token;

            if (!token) {
                return jsonResponse(
                    { error: "GitHub did not return an access token" },
                    500,
                );
            }

            const cmsOrigin = parseCmsOrigin(
                resolvedAdapter.getEnv(context, "CMS_ORIGIN"),
            );

            if (!cmsOrigin) {
                return jsonResponse(
                    {
                        error: "CMS_ORIGIN is not configured or invalid (expected an https or localhost origin)",
                    },
                    500,
                );
            }

            return htmlResponse(successPage(token, origin, cmsOrigin));
        } catch (error) {
            console.error("Auth error:", error);

            return jsonResponse({ error: "Authentication failed" }, 500);
        } finally {
            clearTimeout(timeoutId);
        }
    };
}
