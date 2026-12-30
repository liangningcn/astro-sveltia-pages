/**
 * Structured, actionable errors for unsupported Sveltia collection shapes.
 *
 * Every error carries a stable code, what was detected, a concrete next step
 * and a link to the loader documentation, so a migration from another CMS does
 * not dead-end on a bare "not supported" message.
 */

export const LOADER_DOCS_URL =
    "https://github.com/liangningcn/astro-sveltia-pages#content-loader";

export const LOADER_ERROR_CODES = {
    MISSING_CMS_CONFIG: "E_MISSING_CMS_CONFIG",
    INVALID_CMS_CONFIG: "E_INVALID_CMS_CONFIG",
    COLLECTION_NOT_FOUND: "E_COLLECTION_NOT_FOUND",
    UNSUPPORTED_COLLECTION_SHAPE: "E_UNSUPPORTED_COLLECTION_SHAPE",
    LOCALE_ON_FILE_COLLECTION: "E_LOCALE_ON_FILE_COLLECTION",
    RAW_FORMAT_ON_FILE_COLLECTION: "E_RAW_FORMAT_ON_FILE_COLLECTION",
    JSON_FRONTMATTER_FORMAT: "E_JSON_FRONTMATTER_FORMAT",
    UNEXPANDED_LOCALE_PLACEHOLDER: "E_UNEXPANDED_LOCALE_PLACEHOLDER",
    UNSUPPORTED_I18N_STRUCTURE: "E_UNSUPPORTED_I18N_STRUCTURE",
    MISSING_LOCALE: "E_MISSING_LOCALE",
    /** Warning code, not a fatal error. */
    RELATION_VALUE_FIELD: "W_RELATION_VALUE_FIELD",
} as const;

export type LoaderErrorCode =
    (typeof LOADER_ERROR_CODES)[keyof typeof LOADER_ERROR_CODES];

/** Builds the canonical `[sveltiaLoader] CODE: ... Docs: ...` error. */
export function loaderError(
    code: LoaderErrorCode,
    detected: string,
    fix: string,
    options?: { cause?: unknown },
): Error {
    return new Error(
        `[sveltiaLoader] ${code}: ${detected} ${fix} Docs: ${LOADER_DOCS_URL}`,
        options,
    );
}
