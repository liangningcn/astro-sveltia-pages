import { LOG_PREFIX } from "./options.js";

/**
 * Top-level keys accepted by the Sveltia CMS configuration JSON Schema (5.26.x).
 * Kept in sync with `@sveltia/cms/schema/sveltia-cms.json` rather than imported at
 * runtime because the package's exports map does not expose the schema file.
 */
const SUPPORTED_TOP_LEVEL_KEYS: ReadonlySet<string> = new Set([
    "$schema",
    "load_config_file",
    "backend",
    "publish_mode",
    "media_folder",
    "public_folder",
    "media_library",
    "media_libraries",
    "app_title",
    "site_url",
    "display_url",
    "logo_url",
    "logo",
    "theme",
    "logout_redirect_url",
    "service_worker",
    "show_preview_links",
    "slug",
    "collections",
    "singletons",
    "collection_groups",
    "asset_collections",
    "i18n",
    "editor",
    "asset_library",
    "output",
    "fieldsets",
    "field_defaults",
    "ai_providers",
    "readonly",
]);

/** Legacy top-level options Sveltia ignores, with the concrete replacement. */
const KNOWN_IGNORED_OPTIONS: Readonly<Record<string, string>> = {
    locale: "Sveltia follows the browser locale; remove the `locale` option.",
    site_name: "Use `app_title` instead of `site_name`.",
    search: "Sveltia has no `search` option; remove it.",
    local_backend: "Sveltia does not support `local_backend`; remove it.",
};

const REMOVED_BACKEND_OPTIONS: Readonly<Record<string, string>> = {
    automatic_deployments: "Use `skip_ci`.",
};

const REMOVED_I18N_OPTIONS: Readonly<Record<string, string>> = {
    save_all_locales:
        "Use `initial_locales` (`save_all_locales: false` ≡ `initial_locales: all`).",
    omit_default_locale_from_filename: "Use `omit_default_locale_from_file_path`.",
};

const REMOVED_COLLECTION_OPTIONS: Readonly<Record<string, string>> = {
    slug_length: "Use global `slug.maxlength`.",
    yaml_quote: "Use `output.yaml.quote`.",
};

const MIGRATION_URL = "https://sveltiacms.app/docs/migration/earlier-versions";

export type ConfigCompatibilityResult = {
    /** Options removed in Sveltia 5 that make the CMS refuse to load. */
    errors: string[];
    /** Unknown or deprecated options Sveltia silently ignores or warns about. */
    warnings: string[];
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function entries(value: unknown): Record<string, unknown>[] {
    return Array.isArray(value) ? value.filter(isPlainObject) : [];
}

function containsRemovedSlugTag(value: unknown): boolean {
    return (
        typeof value === "string" && /\{\{(?:fields\.)?_slug(?:\s|\||\}\})/.test(value)
    );
}

/**
 * Checks the generated CMS config against the pinned Sveltia version before it is
 * shipped. Sveltia 5 rejects a handful of options removed in 5.0 with
 * "Errors found in configuration", so failing at build time is much cheaper than
 * debugging an empty CMS admin page in production.
 *
 * @param config Generated CMS configuration.
 * @param sveltiaVersion Pinned Sveltia CMS version (e.g. `5.27.1` or `0.270.0`).
 */
export function checkSveltiaConfigCompatibility(
    config: Record<string, unknown>,
    sveltiaVersion: string,
): ConfigCompatibilityResult {
    const errors: string[] = [];
    const warnings: string[] = [];
    // Sites explicitly pinned to Sveltia 0.x intentionally keep the pre-5.0 options.
    const isV5 = !sveltiaVersion.trim().startsWith("0.");

    for (const [key, value] of Object.entries(config)) {
        if (SUPPORTED_TOP_LEVEL_KEYS.has(key) || value === undefined) {
            continue;
        }

        const hint = KNOWN_IGNORED_OPTIONS[key];
        warnings.push(
            `\`${key}\` is not defined in the Sveltia CMS configuration schema and will be ignored.` +
                (hint ? ` ${hint}` : ""),
        );
    }

    if (config["logo_url"] !== undefined) {
        warnings.push(
            '`logo_url` is deprecated in Sveltia CMS; use `logo.src` (`logo: { src: "..." }`) instead.',
        );
    }

    const checkBackend = (backend: unknown, path: string) => {
        if (!isPlainObject(backend)) {
            return;
        }

        if (isV5) {
            for (const key of Object.keys(REMOVED_BACKEND_OPTIONS)) {
                if (backend[key] !== undefined) {
                    errors.push(
                        `${path}.${key} was removed in Sveltia CMS 5.0. ${REMOVED_BACKEND_OPTIONS[key]}`,
                    );
                }
            }
        }
    };

    const checkI18n = (i18n: unknown, path: string) => {
        if (!isPlainObject(i18n)) {
            return;
        }

        if (isV5) {
            for (const key of Object.keys(REMOVED_I18N_OPTIONS)) {
                if (i18n[key] !== undefined) {
                    errors.push(
                        `${path}.${key} was removed in Sveltia CMS 5.0. ${REMOVED_I18N_OPTIONS[key]}`,
                    );
                }
            }

            if (i18n.structure === "multiple_folders_i18n_root") {
                errors.push(
                    `${path}.structure: multiple_folders_i18n_root was removed in Sveltia CMS 5.0. ` +
                        "Use `multiple_root_folders`.",
                );
            }
        }
    };

    const checkCollection = (collection: unknown, path: string) => {
        if (!isPlainObject(collection)) {
            return;
        }

        if (isV5) {
            for (const key of Object.keys(REMOVED_COLLECTION_OPTIONS)) {
                if (collection[key] !== undefined) {
                    errors.push(
                        `${path}.${key} was removed in Sveltia CMS 5.0. ${REMOVED_COLLECTION_OPTIONS[key]}`,
                    );
                }
            }

            const slug = collection.slug;
            let slugTemplate: unknown = slug;

            if (isPlainObject(slug)) {
                slugTemplate = slug.template;
            }

            if (containsRemovedSlugTag(slugTemplate)) {
                errors.push(
                    `${path}.slug uses {{fields._slug}}, which was removed in Sveltia CMS 5.0. ` +
                        "Use `slug: { editable: true }`.",
                );
            }
        }

        checkI18n(collection.i18n, `${path}.i18n`);
        entries(collection.files).forEach((file, index) => {
            checkI18n(file.i18n, `${path}.files[${index}].i18n`);
        });
    };

    checkBackend(config.backend, "backend");
    checkI18n(config.i18n, "i18n");
    entries(config.collections).forEach((collection, index) => {
        checkCollection(collection, `collections[${index}]`);
    });
    entries(config.singletons).forEach((singleton, index) => {
        checkCollection(singleton, `singletons[${index}]`);
    });
    entries(config.collection_groups).forEach((group, index) => {
        entries(group.collections).forEach((collection, childIndex) => {
            checkCollection(
                collection,
                `collection_groups[${index}].collections[${childIndex}]`,
            );
        });
    });

    if (errors.length > 0) {
        errors.push(`See ${MIGRATION_URL}`);
    }

    return { errors, warnings };
}

/** Throws a prefixed error listing every removed option in the generated config. */
export function assertSveltiaConfigCompatible(
    config: Record<string, unknown>,
    sveltiaVersion: string,
): string[] {
    const { errors, warnings } = checkSveltiaConfigCompatibility(
        config,
        sveltiaVersion,
    );

    if (errors.length > 0) {
        throw new Error(
            `${LOG_PREFIX} Incompatible Sveltia CMS configuration:\n  - ${errors.join("\n  - ")}`,
        );
    }

    return warnings;
}
