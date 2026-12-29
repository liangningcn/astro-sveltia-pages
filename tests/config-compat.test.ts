import { describe, expect, it } from "vitest";

import { buildCmsConfig } from "../src/build-config.ts";
import { checkSveltiaConfigCompatibility } from "../src/config-compat.ts";
import type { SveltiaPagesOptions } from "../src/options.ts";

const VERSION = "5.26.2";

const baseOptions: SveltiaPagesOptions = {
    repo: "owner/repo",
    collections: [
        {
            name: "posts",
            folder: "src/content/posts",
            fields: [{ name: "title", widget: "string" }],
        },
    ],
};

describe("checkSveltiaConfigCompatibility", () => {
    it("accepts a clean Sveltia 5 config without findings", () => {
        const { config } = buildCmsConfig(baseOptions, "https://example.com");

        expect(
            checkSveltiaConfigCompatibility(
                config as unknown as Record<string, unknown>,
                VERSION,
            ),
        ).toEqual({ errors: [], warnings: [] });
    });

    it("warns about unknown legacy top-level options with their replacement", () => {
        const { config, warnings } = buildCmsConfig(
            { ...baseOptions, extraConfig: { site_name: "My Site", locale: "zh" } },
            "https://example.com",
        );

        expect(warnings).toHaveLength(2);
        expect(warnings[0]).toContain("site_name");
        expect(warnings[0]).toContain("app_title");
        expect(warnings[1]).toContain("locale");
        expect(warnings[1]).toContain("browser locale");
        expect(
            checkSveltiaConfigCompatibility(
                config as unknown as Record<string, unknown>,
                VERSION,
            ).errors,
        ).toEqual([]);
    });

    it("warns about deprecated logo_url", () => {
        const { warnings } = checkSveltiaConfigCompatibility(
            { logo_url: "/logo.svg" },
            VERSION,
        );

        expect(warnings.join("\n")).toContain("logo_url");
        expect(warnings.join("\n")).toContain("logo.src");
    });

    it("rejects collection-level save_all_locales removed in Sveltia 5", () => {
        expect(() =>
            buildCmsConfig(
                {
                    ...baseOptions,
                    collections: [
                        {
                            ...baseOptions.collections[0],
                            i18n: { save_all_locales: false },
                        },
                    ],
                },
                "https://example.com",
            ),
        ).toThrow(/collections\[0\]\.i18n\.save_all_locales.*initial_locales/s);
    });

    it("rejects removed options at global i18n, backend, singleton and collection levels", () => {
        const report = checkSveltiaConfigCompatibility(
            {
                backend: { automatic_deployments: true },
                i18n: {
                    structure: "multiple_folders_i18n_root",
                    omit_default_locale_from_filename: true,
                },
                collections: [
                    {
                        name: "posts",
                        slug: "{{fields._slug}}",
                        slug_length: 80,
                        yaml_quote: "SINGLE",
                        files: [{ name: "main", i18n: { save_all_locales: true } }],
                    },
                ],
                singletons: [{ name: "settings", i18n: { save_all_locales: false } }],
                collection_groups: [
                    {
                        name: "group",
                        collections: [{ name: "nested", slug_length: 40 }],
                    },
                ],
            },
            VERSION,
        );

        const joined = report.errors.join("\n");
        expect(report.errors.length).toBeGreaterThanOrEqual(8);
        expect(joined).toContain("backend.automatic_deployments");
        expect(joined).toContain("skip_ci");
        expect(joined).toContain("i18n.structure");
        expect(joined).toContain("multiple_root_folders");
        expect(joined).toContain("i18n.omit_default_locale_from_filename");
        expect(joined).toContain("collections[0].slug");
        expect(joined).toContain("slug: { editable: true }");
        expect(joined).toContain("collections[0].slug_length");
        expect(joined).toContain("collections[0].yaml_quote");
        expect(joined).toContain("collections[0].files[0].i18n.save_all_locales");
        expect(joined).toContain("singletons[0].i18n.save_all_locales");
        expect(joined).toContain("collection_groups[0].collections[0].slug_length");
        expect(joined).toContain(
            "https://sveltiacms.app/docs/migration/earlier-versions",
        );
    });

    it("allows pre-5.0 options when sveltiaVersion is explicitly pinned to 0.x", () => {
        const config = {
            backend: { automatic_deployments: true },
            collections: [{ name: "posts", i18n: { save_all_locales: false } }],
        };

        expect(checkSveltiaConfigCompatibility(config, "0.270.0").errors).toEqual([]);
    });

    it("aborts buildCmsConfig with a prefixed error on removed options", () => {
        expect(() =>
            buildCmsConfig(
                {
                    ...baseOptions,
                    extraConfig: { backend: { automatic_deployments: true } },
                },
                "https://example.com",
            ),
        ).toThrow(/\[astro-sveltia-pages\] Incompatible Sveltia CMS configuration/);
    });
});
