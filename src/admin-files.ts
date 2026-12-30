import { dump } from "js-yaml";

const SCHEMA_COMMENT =
    "# yaml-language-server: $schema=https://unpkg.com/@sveltia/cms/schema/sveltia-cms.json";

export const ADMIN_DIR = "admin";

/** Editor-only schema hint; Sveltia CMS does not depend on it at runtime. */
export function buildConfigYaml(config: Record<string, unknown>): string {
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

export function buildIndexHtml(appTitle: string, sveltiaVersion: string): string {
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
