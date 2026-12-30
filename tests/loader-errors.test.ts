import type { EntryCollection } from "@sveltia/cms";
import type { LoaderContext } from "astro/loaders";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LOADER_DOCS_URL, LOADER_ERROR_CODES } from "../src/loader-errors.ts";
import { sveltiaLoader } from "../src/loader.ts";

const context = {} as LoaderContext;

afterEach(() => vi.restoreAllMocks());

async function expectLoaderError(
    loader: ReturnType<typeof sveltiaLoader>,
    code: string,
    hint: RegExp,
): Promise<void> {
    await expect(loader.createSchema()).rejects.toThrow(code);
    await expect(loader.load(context)).rejects.toThrow(code);
    await expect(loader.load(context)).rejects.toThrow(hint);
    await expect(loader.createSchema()).rejects.toThrow(LOADER_DOCS_URL);
}

describe("loader structured errors", () => {
    it("reports unsupported collection shapes with a fix and docs link", async () => {
        const collection = { name: "posts", folder: "", fields: [] } as EntryCollection;

        await expectLoaderError(
            sveltiaLoader(collection),
            LOADER_ERROR_CODES.UNSUPPORTED_COLLECTION_SHAPE,
            /folder.*or.*file/i,
        );
    });

    it("identifies files-style collections and root: true storage", async () => {
        const filesStyle = {
            name: "pages",
            files: [{ name: "home", file: "src/data/home.json", fields: [] }],
        } as unknown as EntryCollection;
        const rootStorage = {
            name: "data",
            root: true,
            fields: [],
        } as unknown as EntryCollection;

        await expectLoaderError(
            sveltiaLoader(filesStyle),
            LOADER_ERROR_CODES.UNSUPPORTED_COLLECTION_SHAPE,
            /"files" collection style.*folder" collection/s,
        );
        await expectLoaderError(
            sveltiaLoader(rootStorage),
            LOADER_ERROR_CODES.UNSUPPORTED_COLLECTION_SHAPE,
            /root: true.*folder" collection/s,
        );
    });

    it("reports locale on a file collection", async () => {
        await expectLoaderError(
            sveltiaLoader(
                { name: "settings", file: "settings.json", fields: [] },
                { locale: "en" },
            ),
            LOADER_ERROR_CODES.LOCALE_ON_FILE_COLLECTION,
            /multiple_folders|Remove the "locale"/,
        );
    });

    it("reports raw format on a file collection", async () => {
        await expectLoaderError(
            sveltiaLoader({
                name: "settings",
                file: "settings.json",
                fields: [],
                format: "raw",
            }),
            LOADER_ERROR_CODES.RAW_FORMAT_ON_FILE_COLLECTION,
            /folder collections only/,
        );
    });

    it("reports json-frontmatter with the json collection alternative", async () => {
        await expectLoaderError(
            sveltiaLoader({
                name: "posts",
                folder: "content",
                fields: [],
                format: "json-frontmatter",
            }),
            LOADER_ERROR_CODES.JSON_FRONTMATTER_FORMAT,
            /"json" folder collection/,
        );
    });

    it("reports unexpanded {{locale}} folder placeholders", async () => {
        await expectLoaderError(
            sveltiaLoader({ name: "posts", folder: "content/{{locale}}", fields: [] }),
            LOADER_ERROR_CODES.UNEXPANDED_LOCALE_PLACEHOLDER,
            /multiple_folders/,
        );
    });
});

describe("relation value_field warning", () => {
    it("warns once per custom value_field and prints the docs link", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const collection: EntryCollection = {
            name: "posts",
            folder: "content/posts",
            fields: [
                {
                    name: "author",
                    widget: "relation",
                    collection: "authors",
                    value_field: "slug",
                },
            ],
        };
        const loader = sveltiaLoader(collection);

        await loader.createSchema();
        await loader.createSchema();
        await sveltiaLoader(collection).createSchema();

        expect(warn).toHaveBeenCalledTimes(1);
        const message = warn.mock.calls[0]?.join(" ") ?? "";

        expect(message).toContain(LOADER_ERROR_CODES.RELATION_VALUE_FIELD);
        expect(message).toContain('value_field "slug"');
        expect(message).toContain(LOADER_DOCS_URL);
    });

    it("stays silent for the default id value_field", async () => {
        const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
        const loader = sveltiaLoader({
            name: "posts",
            folder: "content/posts",
            fields: [
                {
                    name: "author",
                    widget: "relation",
                    collection: "authors",
                    value_field: "id",
                },
            ],
        });

        await loader.createSchema();

        expect(warn).not.toHaveBeenCalled();
    });
});
