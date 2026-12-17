#!/usr/bin/env bash
# Verify the PACKED tarball from a consumer's point of view: install it with
# `file:` into a throwaway Astro project (no workspace aliases), then run
# astro sync, a strict tsc check and a production build at the Astro peer
# floor and the workspace version, under both npm and isolated pnpm.
#
# Adapted from joknoll/astro-loader-sveltia-cms (83d3f61). Differences from
# the upstream script: this package's exports are the main integration,
# `astro-sveltia-pages/loader`, and the OAuth `astro-sveltia-pages/functions`
# subpaths; the admin UI is generated at dist/admin/, and collections use the
# `multiple_folders` i18n structure (locale: "en").
set -euo pipefail

if [[ $# -ne 1 && $# -ne 3 ]] ||
    [[ $# -eq 3 && ( ! "$2" =~ ^(floor|current|latest)$ || ! "$3" =~ ^(pnpm|npm)$ ) ]]; then
    printf 'Usage: bash %s <package.tgz> [<floor|current|latest> <pnpm|npm>]\n' "$0" >&2
    exit 2
fi

archive=$(realpath "$1")
root=$(cd -- "$(dirname -- "$0")/.." && pwd)
packed_manifest=$(tar -xOf "$archive" package/package.json)
export ASTRO_TELEMETRY_DISABLED=1

check_consumer() (
    lane=$1
    manager=$2
    consumer=$(mktemp -d "${RUNNER_TEMP:-${TMPDIR:-/tmp}}/sveltia-astro-consumer.XXXXXX")
    trap 'rm -rf -- "$consumer" 2>/dev/null || true' EXIT

    cd "$root"
    typescript=$(node -p 'require("typescript/package.json").version')
    current=$(node -p 'require("astro/package.json").version')
    cp -R example/astro.config.mjs example/public example/src example/tsconfig.json "$consumer"

    # The example fixtures reference local images via `@/` aliases and relative
    # paths that only resolve inside the workspace example (and currently fail
    # under a standalone `astro build`). The consumer gate verifies package
    # installation, types and loader/build wiring, not the example's image
    # fixtures, so strip the `cover` front-matter entries before building.
    while IFS= read -r -d '' md; do
        sed -i '/^cover:/d' "$md"
    done < <(find "$consumer/src/content" -name '*.md' -print0)

    cd "$consumer"
    node --input-type=commonjs - "$packed_manifest" "$archive" "$lane" "$manager" "$current" "$typescript" <<'JS'
const { execFileSync } = require("node:child_process");
const { writeFileSync } = require("node:fs");
const [, , packedManifest, archive, lane, manager, current, typescript] = process.argv;
const { name, peerDependencies, devEngines } = JSON.parse(packedManifest);
const peer = peerDependencies.astro;
const floor = /^\^(\d+\.\d+\.\d+)$/.exec(peer)?.[1];
if (!floor) throw new Error(`Cannot read an exact Astro floor from peer range ${peer}`);

let astro;
switch (lane) {
    case "floor":
        astro = floor;
        break;
    case "current":
        astro = current;
        break;
    case "latest": {
        const versions = JSON.parse(execFileSync("npm", ["view", `astro@${peer}`, "version", "--json"], { encoding: "utf8" }));
        astro = [versions].flat().sort((a, b) => b.localeCompare(a, "en", { numeric: true }))[0];
        break;
    }
    default:
        throw new Error(`Unknown Astro lane: ${lane}`);
}
if (!/^\d+\.\d+\.\d+$/.test(astro)) throw new Error(`Expected an exact Astro version, got ${astro}`);

const manifest = {
    name: "packed-sveltia-consumer",
    private: true,
    type: "module",
    ...(manager === "pnpm" ? { devEngines } : {}),
    // Astro 7.0 needs project-level Sharp for the example's optimized images
    // with no hoisting.
    dependencies: { [name]: `file:${archive}`, astro, sharp: "^0.34.4" },
    devDependencies: { typescript },
};
writeFileSync("package.json", JSON.stringify(manifest, null, 4));
console.log(`${name}: Astro ${astro} (${lane}), ${manager}, Node ${process.version}`);
JS

    if [[ "$manager" == pnpm ]]; then
        tee pnpm-workspace.yaml >/dev/null <<'YAML'
nodeLinker: isolated
hoist: false
strictPeerDependencies: true
autoInstallPeers: false
engineStrict: true
allowBuilds:
    esbuild: true
    sharp: true
YAML
        pnpm --version
        pnpm install --no-frozen-lockfile
        # @sveltia/cms is a runtime dependency of the packed package and must
        # NOT be hoisted into the consumer's top-level node_modules.
        test ! -e node_modules/@sveltia/cms
    else
        npm --version
        npm install --engine-strict --no-audit --no-fund
    fi

    node --input-type=commonjs <<'JS'
const assert = require("node:assert/strict");
const { realpathSync } = require("node:fs");
const { createRequire } = require("node:module");
const { join, sep } = require("node:path");
const { astro } = require("./package.json").dependencies;
const astroRequire = createRequire(require.resolve("astro/package.json"));
const vitePath = realpathSync(astroRequire.resolve("vite/package.json"));
const vite = astroRequire(vitePath);
assert.equal(require("astro/package.json").version, astro);
assert.ok(vitePath.startsWith(join(realpathSync("."), "node_modules") + sep), vitePath);
assert.equal(vite.name, "vite", "Astro must resolve stock Vite, not the workspace alias");
console.log(`Verified stock Vite ${vite.version}`);
JS

    # After `astro sync` the package injects an ambient declaration for the
    # "/loader" subpath to narrow collection names. In that state only
    # sveltiaLoader is exported from "/loader"; the integration's own public
    # types live on the main entry point and the OAuth handler on "/functions".
    tee consumer-types.ts >/dev/null <<'TS'
import type { BuildCmsConfigResult, SveltiaCollection, SveltiaPagesOptions } from "astro-sveltia-pages";
import { sveltiaLoader } from "astro-sveltia-pages/loader";
import { createAuthHandler, type AuthHandler } from "astro-sveltia-pages/functions";
import type { CollectionEntry } from "astro:content";

const named = sveltiaLoader("posts", { locale: "en" });
export const loaders = [named];
export const publishedDate = (post: CollectionEntry<"posts">): Date => post.data.date;

// OAuth handlers are importable from the published functions subpath.
export const authHandler: AuthHandler = createAuthHandler();

// Integration options and generated result are publicly typed on the main entry.
const coll: SveltiaCollection = { name: "posts", fields: [] };
export const options: SveltiaPagesOptions = { repo: "user/repo", collections: [coll] };
export const built: BuildCmsConfigResult | undefined = undefined;
TS

    ./node_modules/.bin/astro sync
    ./node_modules/.bin/tsc --noEmit
    ./node_modules/.bin/astro build
    test -f dist/admin/index.html
    test -f dist/admin/config.yml

    # Standalone check (no injected ambient declaration): verifies the packed
    # "/loader" subpath exports its full public type surface, and that a named
    # loader still accepts a plain string when no generated config exists.
    cat > standalone-types.ts <<'TS'
import {
    sveltiaLoader,
    type SveltiaConfig,
    type SveltiaEntryCollection,
    type SveltiaField,
    type SveltiaLoader,
} from "astro-sveltia-pages/loader";

const field: SveltiaField = { name: "title", widget: "string" };
const collection: SveltiaEntryCollection = { name: "posts", folder: "posts", fields: [field] };
const loader: SveltiaLoader = sveltiaLoader("posts");
const direct: SveltiaLoader = sveltiaLoader(collection);
const config: SveltiaConfig = { backend: { name: "test-repo" }, collections: [collection] };
export const checked = { loader, direct, config };
// Without generated declarations the loader also accepts an undeclared name.
sveltiaLoader("not-in-astro-config");
TS
    ./node_modules/.bin/tsc --ignoreConfig --noEmit --strict --skipLibCheck --module preserve --moduleResolution bundler standalone-types.ts
)

if [[ $# -eq 3 ]]; then
    check_consumer "$2" "$3"
else
    for lane in floor current; do
        for manager in pnpm npm; do
            check_consumer "$lane" "$manager"
        done
    done
fi
