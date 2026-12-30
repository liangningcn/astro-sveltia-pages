# astro-sveltia-pages

[English](README.md) | 中文文档

Sveltia CMS 与 Astro 深度集成，**无需手写任何 CMS 配置**。专为 Cloudflare Pages、EdgeOne Pages、Vercel、Netlify 与 Deno Deploy 打造。

- **一个配置对象 → 一套 CMS 后台。** 只需一次 `sveltia({ ... })` 调用，即可在构建产物中生成 `/admin/index.html` 与 `/admin/config.yml`。
- **外部媒体库。** 自动配置 Sveltia 的 Cloudflare R2 外部媒体库，密钥在 CMS 界面中输入（绝不写入磁盘）。
- **生产级 OAuth。** 直接提供真实部署所用的 GitHub OAuth 边缘函数，支持 Cloudflare Pages（`functions/auth.js`）、EdgeOne Pages（`edge-functions/auth.js`）、Cloudflare Workers（Astro 项目为 `src/pages/auth.ts`，纯 Worker 为 `workers-auth.js`）、Vercel（`api/auth.js`）、Netlify（`netlify/edge-functions/auth.js`）与 Deno Deploy（`serve.js`），并附带可自动判定平台的 `init` 命令完成接入。
- **带类型的 Content Loader。** `astro-sveltia-pages/loader` 读取生成的配置，自动生成 Zod schema 加载内容。

## 目录

- [安装](#安装)
- [快速开始](#快速开始)
- [构建产物](#构建产物)
- [配置](#配置)
    - [配置项参考](#配置项参考)
    - [退出自动生成（eject）](#退出自动生成eject)
    - [身份认证（GitHub OAuth）](#身份认证github-oauth)
    - [Cloudflare R2 媒体存储](#cloudflare-r2-媒体存储)
- [Content Loader](#content-loader)
- [使用指南](#使用指南)
    - [多语言（i18n）](#多语言i18n)
    - [自动翻译（i18n-translate）](#自动翻译i18n-translate)
    - [只读模式](#只读模式)
    - [单文件配置（singletons）](#单文件配置singletons)
    - [其他已提升的配置项](#其他已提升的配置项)
- [生成的 `config.yml`](#生成的-configyml)
- [本地开发](#本地开发)
- [许可证](#许可证)

## 安装

```bash
pnpm add astro-sveltia-pages
```

> **⚠️ 升级必读（每次升级都要看）** —— 如果你启用了 i18n 自动翻译，**每次升级本包后，都必须在每一个站点仓库重跑
> `pnpm exec astro-sveltia-pages init:i18n`**。`.github/workflows/i18n-translate.yml`、
> `i18n/glossary.md`、`scripts/remap-translations.sh` 是提交进仓库的生成快照，`pnpm up` **不会**替换它们。
> 只升级依赖却继续跑旧 workflow，会导致翻译静默失败，而且极难排查。
>
> - 立即修复：`pnpm exec astro-sveltia-pages init:i18n`（自动升级旧文件，并保留 `*.bak` 备份）
> - CI 门禁：`pnpm exec astro-sveltia-pages init:i18n --check`
> - 自 0.3.6 起，生成的 workflow 会在 **CI 内**把自身模板版本与 lockfile 中实际
>   安装的包版本比对，不一致立即失败并给出修复命令。
> - 自 0.3.5 起，`astro dev` / `astro build` 检测到过期模板时会主动打印醒目警告；
>   给集成传 `i18nTemplateCheck: "error"` 可改为直接让构建失败，传 `"off"` 则关闭。

## 快速开始

在 `astro.config.mjs` 中注册集成：

```js
import { defineConfig } from "astro/config";
import sveltia from "astro-sveltia-pages";

export default defineConfig({
    site: "https://example.com", // 未传 siteUrl 时用作 CMS base_url
    integrations: [
        sveltia({
            repo: "my-org/my-site",
            branch: "main",
            mediaFolder: "public/images",
            publicFolder: "/images",
            collections: [
                {
                    name: "posts",
                    label: "Posts",
                    folder: "src/content/posts",
                    fields: [
                        { name: "title", widget: "string" },
                        { name: "date", widget: "datetime" },
                        { name: "draft", widget: "boolean", required: false },
                        { name: "body", widget: "markdown" },
                    ],
                },
            ],
        }),
    ],
});
```

在 `src/content.config.ts` 中用配套 loader 加载内容：

```ts
import { defineCollection } from "astro:content";
import { sveltiaLoader } from "astro-sveltia-pages/loader";

const posts = defineCollection({ loader: sveltiaLoader("posts") });

export const collections = { posts };
```

## 构建产物

执行 `astro build` 时，CMS 完全由你的配置项生成 —— 你无需手动编辑 Sveltia 配置：

```bash
astro build
# dist/admin/index.html   — CMS 界面（从 unpkg 加载 Sveltia）
# dist/admin/config.yml   — 生成的 CMS 配置
```

访问 `<你的站点>/admin/` 即可使用 CMS。

## 配置

所有配置都写在 `sveltia({ ... })` 的配置对象里。集成会把它转换成一份完整的 Sveltia `config.yml`。

### 配置项参考

| 配置项              | 类型                                                                        | 默认值                 | 说明                                                                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------- | ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `repo`              | `string`                                                                    | —                      | GitHub 仓库，格式 `owner/name`。必填。                                                                                                                                     |
| `branch`            | `string`                                                                    | `"main"`               | CMS 提交更改的分支。                                                                                                                                                       |
| `siteUrl`           | `string`                                                                    | Astro `site`           | 用作 CMS `base_url` 的源站地址。两者都未设置时构建会失败。                                                                                                                 |
| `collections`       | `SveltiaCollection[]`                                                       | —                      | 1:1 映射到 CMS 配置。必填。                                                                                                                                                |
| `r2`                | `object`                                                                    | —                      | Cloudflare R2 外部媒体库（见[媒体存储](#cloudflare-r2-媒体存储)）。                                                                                                        |
| `mediaFolder`       | `string`                                                                    | `"public/images"`      | CMS `media_folder`。                                                                                                                                                       |
| `publicFolder`      | `string`                                                                    | `"/images"`            | CMS `public_folder`。                                                                                                                                                      |
| `appTitle`          | `string`                                                                    | `"Sveltia CMS"`        | 浏览器标签 / 登录页标题。                                                                                                                                                  |
| `logo`              | `{ src, ... }`                                                              | —                      | CMS 徽标，转发为 `logo`。                                                                                                                                                  |
| `backendName`       | `string`                                                                    | `"github"`             | Git 后端名称。                                                                                                                                                             |
| `sveltiaVersion`    | `string`                                                                    | `"5.27.1"`             | 从 unpkg 加载的 Sveltia 版本，**已锁定**以保证可复现（此前为 `"latest"`）。仅在有意升级时覆盖。                                                                            |
| `extraConfig`       | `object`                                                                    | —                      | 逃生通道，浅合并进生成的配置。与生成值冲突的键会覆盖生成值，并对每个冲突键输出一条警告。                                                                                   |
| `platform`          | `"cloudflare" \| "workers" \| "edgeone" \| "vercel" \| "netlify" \| "deno"` | 自动判定               | OAuth 代理的部署平台。仅影响 `astro build` 结束时输出的部署提示；产物由 `astro-sveltia-pages init` 生成，省略 `--platform` 时自动判定（见[平台自动判定](#平台自动判定)）。 |
| `singletons`        | `unknown[]`                                                                 | —                      | 单文件配置，转发为 `singletons`。                                                                                                                                          |
| `assetCollections`  | `unknown[]`                                                                 | —                      | 资产集合，转发为 `asset_collections`。                                                                                                                                     |
| `i18n`              | `object`                                                                    | —                      | 全局 i18n 选项，转发为 `i18n`。                                                                                                                                            |
| `readonly`          | `boolean`                                                                   | `false`                | 将整个 CMS 设为只读，转发为 `readonly`。                                                                                                                                   |
| `showPreviewLinks`  | `boolean`                                                                   | —（Sveltia：`true`）   | 是否显示线上 / 预览环境链接；**仅在设置时**转发为 `show_preview_links`。                                                                                                   |
| `displayUrl`        | `string`                                                                    | —                      | UI 中跳转的地址，转发为 `display_url`。                                                                                                                                    |
| `logoutRedirectUrl` | `string`                                                                    | —                      | 登出后跳转地址，转发为 `logout_redirect_url`。                                                                                                                             |
| `editor`            | `object`                                                                    | —                      | 编辑器视图选项，转发为 `editor`。                                                                                                                                          |
| `publishMode`       | `string \| object`                                                          | —（Sveltia：`simple`） | 发布模式，**仅在设置时**转发为 `publish_mode`。                                                                                                                            |
| `fieldDefaults`     | `object`                                                                    | —                      | 字段默认选项，转发为 `field_defaults`。                                                                                                                                    |
| `output`            | `object`                                                                    | —                      | 数据输出选项，转发为 `output`。                                                                                                                                            |
| `slug`              | `object`                                                                    | —                      | 条目与资产的 slug 选项，转发为 `slug`。Sveltia 已废弃集合级 `slug_length`，请改用 `slug: { maxlength }`。                                                                  |
| `logoUrl`           | `string`                                                                    | —                      | 入口页 / favicon 徽标地址，转发为 `logo: { src }`（Sveltia 已废弃 `logo_url` 键；本选项名保持不变）。                                                                      |

`collections` 条目必须包含 `name`、`folder` 和 `fields`；其余所有 Sveltia 集合选项（`create`、集合级 `slug`、`i18n`、`media_folder` 等）原样透传。

**已提升的配置项。** `platform` 行以下的 13 个配置项此前只能通过 `extraConfig` 设置。现在它们成为一等公民，经过类型校验，并转发到对应的 Sveltia 配置键。**仅当你设置时才会输出** —— 集成不会覆盖 Sveltia 自身的默认值，因此默认值列中的 `—` 表示"不输出，使用 Sveltia 默认值"。`extraConfig` 依然可用，并能覆盖其中任意一项（每个冲突键输出一条警告）。

**0.3.1 移除：** 集成层的 `locale` 配置项已被删除。Sveltia 没有 `locale` 配置键（该值此前被静默忽略），CMS 界面语言跟随浏览器。**Loader** 上的 `locale` 参数 —— `sveltiaLoader(name, { locale })` —— 与此无关，予以保留。

**值得了解的 Sveltia 行为变化**（不由本包控制，升级 `sveltiaVersion` 时相关）：

- 自 Sveltia v0.105.0 起，Markdown widget 的预览净化（`sanitize_preview`）默认值为 `true`，以防御 XSS。若你依赖在预览中渲染原始 HTML，请在字段上显式设置 `sanitize_preview: false`。
- Sveltia 已废弃集合级 `slug_length`（改用全局 `slug: { maxlength }`）与顶层 `logo_url` 键（改用 `logo: { src }` —— 本包的 `logoUrl` 选项已转发到新键）。
- **Sveltia 5.0 已移除** `save_all_locales`、`omit_default_locale_from_filename`、`multiple_folders_i18n_root`、`automatic_deployments`、`yaml_quote`、集合级 `slug_length` 与 `{{fields._slug}}`，继续使用会直接报配置错误；对应替代为 `initial_locales`、`omit_default_locale_from_file_path`、`multiple_root_folders`、`skip_ci`、`output.yaml.quote`、全局 `slug.maxlength` 与 `slug: { editable: true }`。本包默认 `sveltiaVersion` 已升至 `5.27.1`；若通过 `sveltiaVersion` 继续锁定旧版 CMS，上述旧选项仍可用。
- **构建期配置门禁（0.7.1）：** `sveltia()` 在写出 `admin/` 前校验生成的配置。Sveltia 5 已移除的选项会让构建直接失败，并指出具体路径与替代写法；`locale`、`site_name` 等未定义顶层键与废弃的 `logo_url` 输出警告。需要保留旧选项时显式设置 `sveltiaVersion: "0.270.0"`。

### 退出自动生成（eject）

需要深度定制 Sveltia 配置，或想先看清生成结果时，`eject` 会把 `public/admin/config.yml` 与 `public/admin/index.html` 的可编辑副本写入仓库：

```bash
pnpm exec astro-sveltia-pages eject --dry-run   # 只打印内容，不写盘
pnpm exec astro-sveltia-pages eject             # 目标已存在则拒绝
pnpm exec astro-sveltia-pages eject --force     # 覆盖已有文件
```

命令读取 `astro build` 写出的权威产物 `.astro/integrations/astro-sveltia-pages/config.json` 与构建元数据，因此产出与 `dist/admin/` **逐字节一致**。请先运行一次 `astro build`；若元数据缺失，需显式传入 `--app-title` 与 `--sveltia-version`，不会静默套用默认值。

**eject 后必须从 `astro.config` 移除 `sveltia()` 集成**，否则下次 `astro build` 会在 `astro:build:done` 阶段覆盖 `public/admin/` 的同名文件。如需恢复自动生成，删除这两个文件并重新加入集成即可。`init:i18n` 仍会把 `public/admin/config.yml` 识别为配置候选。

### 身份认证（GitHub OAuth）

本包不自行托管 OAuth 端点，而是直接提供真实部署所用的边缘函数。OAuth 逻辑（state 签名、令牌交换、`postMessage` 回传）与平台无关，只有运行时访问器不同，因此同一套实现可在 Cloudflare Pages、Cloudflare Workers、EdgeOne Pages、Vercel、Netlify 与 Deno Deploy 上运行。`init` 命令会复制对应部署平台的模板：可传入 `--platform`，也可省略该参数让 `init` 根据项目自动判定（见[平台自动判定](#平台自动判定)）。Cloudflare Pages、Cloudflare Workers 与 EdgeOne 共用同一个运行时适配器。

> **安全说明：** 自 0.3.0 起，GitHub 令牌**仅**回传至配置的 `CMS_ORIGIN`（`https`，本地开发可为 `http://localhost`）—— 绝不会回传至 `"*"`。打开认证弹窗的攻击页面无法接收该令牌。接收方 CMS 仍须校验 `event.origin === CMS_ORIGIN`。`CMS_ORIGIN` 为**必填**项；缺失或无效时认证端点返回 `500`。自 0.7.2 起，令牌回传页自带放行其内联脚本的 `Content-Security-Policy`，“只补缺失头”的安全头包装器（例如补 `default-src 'none'`）不会再导致登录失败。自 0.7.3 起，回传页还自带 `Cross-Origin-Opener-Policy: unsafe-none`：该响应若带限制性策略，弹窗会与 CMS 窗口失去联系，出现同样的登录中止。

#### Cloudflare Pages

1. 在项目根目录执行 init 命令：

    ```bash
    pnpm exec astro-sveltia-pages init --site-url https://example.com
    ```

    该命令会：

    - 将 OAuth 模板复制到 `functions/auth.js`（若文件已存在则绝不覆盖，并以非零状态退出并提示）；
    - 向 `.env.example` 追加 `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ENVIRONMENT`、`SITE_URL` 和 `CMS_ORIGIN`（已存在的键会被跳过，绝不重复）；
    - 打印 GitHub OAuth App 的创建步骤以及所需的回调地址（`{siteUrl}/auth`）。

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，授权回调地址填 `{siteUrl}/auth`。

3. 在 **Cloudflare Pages 后台**（Settings → Environment variables）配置环境变量：

    - `GITHUB_CLIENT_ID`
    - `GITHUB_CLIENT_SECRET`
    - `ENVIRONMENT=production`（将 OAuth CORS 源收紧为你的站点）
    - `SITE_URL`（生产站点的完整源站，如 `https://example.com`；认证函数优先使用它而非请求来源，使 OAuth 源站在自定义域名、`*.pages.dev` 预览域名和本地 `wrangler pages dev` 间保持一致）
    - `CMS_ORIGIN`（**自 0.3.0 起必填**）—— 令牌回传的目标源站，如 `https://example.com`。必须为 `https`（本地开发可为 `http://localhost`）。这是唯一允许的 `postMessage` 目标源；接收方仍须校验 `event.origin === CMS_ORIGIN`。

4. 重新部署。CMS 登录按钮现在使用 GitHub OAuth；Sveltia 通过 `authorization:github:success:` 的 postMessage（以及 `#access_token=` 回退）接收令牌。生成的配置使用 `base_url: {siteUrl}` 和 `auth_endpoint: auth`，即由 `functions/auth.js` 提供的路由。

#### Cloudflare Workers

Cloudflare Workers 在已经托管站点的 Worker 内运行 OAuth 代理，不存在 `functions/` 目录。`init` 会根据项目类型选择产物：

| 项目                                                             | `init` 写入的文件               | `/auth` 的提供方式                                      |
| ---------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------- |
| 使用 `@astrojs/cloudflare` 适配器的 Astro 项目（SSR 或静态输出） | `src/pages/auth.ts`             | SSR Worker 内的 Astro 服务端端点（`prerender = false`） |
| 纯 Worker（wrangler 配置含 `main`，非 Astro 项目）               | `workers-auth.js`（项目根目录） | 带 `default { fetch }` 处理器的模块 Worker              |

1. 在项目根目录执行 init 命令。平台会根据 Astro 适配器与 wrangler 配置自动判定：

    ```bash
    pnpm exec astro-sveltia-pages init --site-url https://example.com
    ```

    同样的五个变量会追加到 `.env.example`，注释中会标明在 Workers 后台配置。

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，授权回调地址为 `{siteUrl}/auth`。

3. 在 **Cloudflare 后台**（Workers & Pages → 你的 Worker → Settings → Variables & Secrets）配置环境变量，或使用 `wrangler secret put <NAME>`：

    - `GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ENVIRONMENT=production`、`SITE_URL`、`CMS_ORIGIN`（含义见 Cloudflare Pages 小节）。

    密钥只能放在后台或通过 `wrangler secret put` 设置，绝不要写进 `wrangler.jsonc`。

4. 仅纯 Worker 需要：在 Worker 的 `fetch` 处理器中转发 `/auth`，或把 `workers-auth.js` 作为独立 Worker 部署并绑定路由 `example.com/auth`：

    ```js
    import auth from "./workers-auth.js";

    export default {
        async fetch(request, env, ctx) {
            if (new URL(request.url).pathname === "/auth") {
                return auth.fetch(request, env, ctx);
            }
            // ...Worker 的其余逻辑
        },
    };
    ```

5. 重新部署（推送生产分支会触发 Workers Builds，或手动执行 `wrangler deploy`）。CMS 登录按钮即使用 GitHub OAuth，与 Cloudflare Pages 上的行为一致。

生成的 `src/pages/auth.ts` 通过 `import { env } from "cloudflare:workers"` 读取绑定，这也是 Cloudflare 适配器暴露绑定的方式。`astro check` 需要 Worker 类型声明才能检查该导入：执行 `wrangler types`，或安装 `@cloudflare/workers-types`。

#### 平台自动判定

省略 `--platform` 时，`init` 会只读地检查项目，并打印判定依据，例如 `Detected platform: Cloudflare Workers (Astro adapter @astrojs/cloudflare + wrangler.jsonc)`。传入 `--platform` 可覆盖判定结果。`init` 绝不会覆盖已存在的认证文件。

| 项目中的信号（由强到弱）                                                          | 判定平台                                    | 生成文件                                 |
| --------------------------------------------------------------------------------- | ------------------------------------------- | ---------------------------------------- |
| wrangler 配置含 `pages_build_output_dir`                                          | Cloudflare Pages                            | `functions/auth.js`                      |
| `@astrojs/cloudflare` 适配器，且存在非空的 `functions/` 目录                      | Cloudflare Pages                            | `functions/auth.js`                      |
| `@astrojs/vercel`、`@astrojs/netlify`、`@edgeone/astro` 或 `@astrojs/deno` 适配器 | Vercel、Netlify、EdgeOne Pages、Deno Deploy | 对应平台的文件                           |
| `@astrojs/cloudflare` 适配器且无 `functions/`，或 wrangler 配置含 `main` 入口     | Cloudflare Workers                          | `src/pages/auth.ts` 或 `workers-auth.js` |
| 非空的 `functions/` 目录                                                          | Cloudflare Pages                            | `functions/auth.js`                      |
| 非空的 `edge-functions/` 目录                                                     | EdgeOne Pages                               | `edge-functions/auth.js`                 |
| `vercel.json`、`netlify.toml`、`edgeone.json`、`deno.json` / `deno.jsonc`         | Vercel、Netlify、EdgeOne Pages、Deno Deploy | 对应平台的文件                           |
| wrangler 配置不含 `main` 入口，或以上均无                                         | Cloudflare Pages（默认）                    | `functions/auth.js`                      |

已部署的代码优先于配置文件。同时推送到 Cloudflare Pages 与 EdgeOne Pages 的站点会保留 `functions/` 目录，因此判定为 Cloudflare Pages，并把 EdgeOne Pages 标为次要平台：`Detected platform: Cloudflare Pages (functions/ directory found; dual deployment: edgeone.json (EdgeOne Pages) too, Cloudflare Pages is primary)`。`init` 只为主平台生成认证文件；再加 `--platform <名称>` 运行一次即可补上第二个平台。

`astro build` 结束时输出的部署提示也使用同一套判定；可在配置中设置 `platform` 固定平台。

#### EdgeOne Pages

EdgeOne Pages 的部署流程相同，只有两处差异：函数位于 `edge-functions/`，环境变量在 EdgeOne 后台配置。

1. 带平台参数执行 init 命令：

    ```bash
    pnpm exec astro-sveltia-pages init --platform edgeone --site-url https://example.com
    ```

    该命令将 EdgeOne 模板复制到 `edge-functions/auth.js`，并向 `.env.example` 写入同样的五个变量。不带参数时平台由项目自动判定（见[平台自动判定](#平台自动判定)）；`--platform cloudflare` 强制使用 Cloudflare Pages 的布局。

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，授权回调地址填 **EdgeOne 域名**：`https://{your-edgeone-domain}/auth`。

3. 在 **EdgeOne Pages 后台**（Project settings → Environment variables）配置环境变量：

    - `GITHUB_CLIENT_ID`
    - `GITHUB_CLIENT_SECRET`
    - `ENVIRONMENT=production`
    - `SITE_URL`（生产站点的完整源站，如 `https://example.com`）
    - `CMS_ORIGIN`（**自 0.3.0 起必填**）—— 含义见 Cloudflare 小节；它是唯一允许的 `postMessage` 目标源。

    EdgeOne 边缘函数从运行时 `env` 对象读取这些变量，因此由平台注入 —— 不要把它们内联进打包产物。

4. 在 `astro.config.mjs` 中使用 EdgeOne Astro 适配器构建：

    ```js
    import { defineConfig } from "astro/config";
    import edgeone from "@edgeone/astro";
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        output: "server",
        adapter: edgeone(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "edgeone", // 选择 EdgeOne 指引与模板
                collections: [
                    /* ... */
                ],
            }),
        ],
    });
    ```

5. 重新部署。CMS 登录按钮的使用方式与 Cloudflare Pages 完全一致。

#### 与 Cloudflare Pages 部署的差异

| 主题         | Cloudflare Pages                           | EdgeOne Pages                                                      |
| ------------ | ------------------------------------------ | ------------------------------------------------------------------ |
| 函数目录     | `functions/auth.js`                        | `edge-functions/auth.js`                                           |
| 入口         | `export async function onRequest(context)` | `export async function onRequest({ request, env })`（+ `default`） |
| 环境变量     | `context.env`                              | `context.env`，回退到全局 `env` 对象                               |
| 客户端 IP    | `CF-Connecting-IP` 请求头                  | 仅 `request.eo.clientIp`（无请求头回退；缺失时为 unknown）         |
| 限流         | 每隔离环境、内存级、尽力而为               | 每隔离环境、内存级、尽力而为                                       |
| Astro 适配器 | `@astrojs/cloudflare`                      | `@edgeone/astro`                                                   |

两个平台都**按隔离环境**对认证端点限流：计数器存在于处理该请求的单个隔离环境的内存中，因此限流为尽力而为，当请求落到另一个隔离环境时计数器会重置。客户端 IP 仅用作限流键 —— 当平台隐藏它时，适配器回退为 `unknown`，此类请求共享同一个桶。

若 EdgeOne 上无法确定 IP，限流便会退化为针对这些请求的全局限流。请保持 `ENVIRONMENT=production`，使 CORS 预检只应答你自己的源站。

#### Vercel

Vercel Edge Functions 运行于 V8 运行时，环境变量通过 `process.env` 读取。认证函数位于 `api/auth.js`。

1. 运行 init 命令并指定 Vercel 平台：

    ```bash
    pnpm exec astro-sveltia-pages init --platform vercel --site-url https://example.com
    ```

    该命令将 Vercel 模板复制到 `api/auth.js`，并向 `.env.example` 写入相同的环境变量。

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，回调地址填 `https://{你的-vercel 域名}/auth`。

3. 在 **Vercel 控制台**（Project → Settings → Environment Variables）配置环境变量：`GITHUB_CLIENT_ID`、`GITHUB_CLIENT_SECRET`、`ENVIRONMENT=production`、`SITE_URL`、`CMS_ORIGIN`（含义同 Cloudflare 章节）。

4. 使用 Vercel Astro 适配器构建：

    ```js
    import { defineConfig } from "astro/config";
    import vercel from "@astrojs/vercel/serverless"; // 或 `@astrojs/vercel/edge`
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        adapter: vercel(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "vercel",
                collections: [
                    /* … */
                ],
            }),
        ],
    });
    ```

Vercel 适配器从平台设置的 `x-vercel-forwarded-for` / `x-vercel-ip` 请求头读取客户端 IP（可信，客户端无法伪造）。

#### Netlify

Netlify Edge Functions 运行于 Deno 运行时，环境变量通过 `context.env`、全局 `Netlify.env` 对象以及 `process.env` 读取。认证函数位于 `netlify/edge-functions/auth.js`。

1. 运行 init 命令并指定 Netlify 平台：

    ```bash
    pnpm exec astro-sveltia-pages init --platform netlify --site-url https://example.com
    ```

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，回调地址填 `https://{你的-netlify 域名}/auth`。

3. 在 `netlify.toml` 中声明 edge function：

    ```toml
    [[edge_functions]]
    path = "/auth"
    function = "auth"
    ```

4. 在 **Netlify 控制台**（Site → Site configuration → Environment variables）配置环境变量：与 Cloudflare 相同的五项。

5. 使用 Netlify Astro 适配器构建：

    ```js
    import { defineConfig } from "astro/config";
    import netlify from "@astrojs/netlify";
    import sveltia from "astro-sveltia-pages";

    export default defineConfig({
        site: "https://example.com",
        adapter: netlify(),
        integrations: [
            sveltia({
                repo: "my-org/my-site",
                platform: "netlify",
                collections: [
                    /* … */
                ],
            }),
        ],
    });
    ```

Netlify 适配器从 `context.ip` / `context.geo.ip` 读取客户端 IP（运行时设置，可信）；故意忽略 `x-forwarded-for` 请求头以防限流键被伪造。

#### Deno Deploy

Deno Deploy 运行于 Deno 运行时，环境变量通过 `Deno.env.get()` 读取。认证函数位于项目根目录的 `serve.js`。

1. 运行 init 命令并指定 Deno 平台：

    ```bash
    pnpm exec astro-sveltia-pages init --platform deno --site-url https://example.com
    ```

    该命令将 Deno 模板复制到 `serve.js`。该模板在非 Deno 运行时下是空操作，因此可安全保留在共享代码库中。

2. 在 <https://github.com/settings/developers> 创建 GitHub OAuth App，回调地址填 `https://{你的-deno-deploy 域名}/auth`。

3. 在 **Deno Deploy 控制台**（Project → Settings → Environment Variables）配置环境变量：与 Cloudflare 相同的五项。

4. 在 Deno Deploy 中将入口指向 `serve.js`（通过控制台入口设置或 `deno run --allow-net --allow-env serve.js`）。

> ⚠️ **Deno Deploy IP 注意事项：** Deno Deploy 不暴露可信的运行时客户端 IP。适配器回退至 `x-forwarded-for` 请求头，而该请求头可被客户端伪造。这是所有 Deno Deploy OAuth 代理都面临的取舍，但意味着该平台上的按 IP 限流弱于 Cloudflare、EdgeOne、Vercel 或 Netlify。如需更严格的限制，请收紧 `rateLimit`（见 `createAuthHandler`）。

#### 自行托管认证端点

平台适配器与 OAuth 处理器均由本包导出，因此你可以自行托管认证端点：

```js
// functions/auth.js (Cloudflare Pages)
import { onRequest } from "astro-sveltia-pages/functions/cloudflare";

export { onRequest };
```

```js
// edge-functions/auth.js (EdgeOne Pages)
import { onRequest } from "astro-sveltia-pages/functions/edgeone";

export { onRequest };
```

```js
// 你的 Worker 入口（Cloudflare Workers）
import auth from "astro-sveltia-pages/functions/workers";

export default {
    async fetch(request, env, ctx) {
        if (new URL(request.url).pathname === "/auth") {
            return auth.fetch(request, env, ctx);
        }
        // ...Worker 的其余逻辑
    },
};
```

`astro-sveltia-pages/functions`（稳定 API）导出 `createAuthHandler()`、`signState()`、`verifyState()` 以及 `PlatformAdapter` 类型。传入 `platform: "cloudflare" | "edgeone" | "vercel" | "netlify" | "deno" | "auto"` 可固定或按请求自动检测平台。

更底层的组成部分 —— 平台适配器（`cloudflareAdapter`、`edgeoneAdapter`、`vercelAdapter`、`netlifyAdapter`、`denoAdapter`、`autoAdapter`、`detectAdapter`）、加密辅助函数（`hmacSha256Hex`、`timingSafeEqual`）、`createRateLimiter()` 与 `normalizeContext()` —— 位于 `astro-sveltia-pages/functions/internal`。它们**不属于**稳定 API，可能在任意版本中变动；仅当你需要构建自定义适配器或处理器时才导入它们。

#### 无可信客户端 IP 平台的限流

认证处理器按平台解析出的客户端 IP 限流（每分钟 30 次，按 isolate 内存计数，尽力而为）。Deno Deploy 没有可信 IP —— `x-forwarded-for` 可由客户端伪造；EdgeOne 在缺少 `request.eo.clientIp` 时会退化为所有请求共享的 `unknown` 桶。`astro-sveltia-pages init --platform deno` / `--platform edgeone` 会显式打印该风险。

自行托管 `createAuthHandler` 时，可以指定替代分桶维度或收紧未知桶：

```ts
import { createAuthHandler } from "astro-sveltia-pages/functions";

const handler = createAuthHandler({
    rateLimit: {
        limit: 30,
        windowMs: 60_000,
        keyResolver: (request) => request.headers.get("x-api-key") ?? "unknown",
        unknownBucketLimit: 5, // "unknown" 键使用独立、更严格的桶
    },
});
```

`unknownBucketLimit` 默认等于 `limit`，未配置时行为完全不变；配置更小的值后，unknown 键使用独立计数器，不再占用具名客户端的额度。**此选项仅在自己控制的 handler 中生效** —— 已复制到项目的 `auth.js` / `serve.js` 是静态文件，需要重跑 `init` 或替换为自己的入口。

### Cloudflare R2 媒体存储

传入 `r2` 配置项以生成 Sveltia 的外部媒体库配置（`media_libraries.cloudflare_r2`）。四个字段均为必填，并在启动时校验：

```js
sveltia({
    repo: "my-org/my-site",
    r2: {
        accountId: "your-cloudflare-account-id",
        accessKeyId: "your-r2-access-key-id",
        bucket: "my-r2-bucket",
        publicUrl: "https://pub-xxx.r2.dev", // 或自定义域名
    },
    collections: [
        /* ... */
    ],
});
```

> **重要安全说明：**
> R2 **密钥（Secret Access Key）绝不会写入配置**。Sveltia CMS 会在用户首次访问媒体库时提示其在 CMS 界面中输入，且仅存储于浏览器本地存储。

需额外手动完成的配置（此处说明，不由生成器处理）：

- **R2 CORS**：在 Cloudflare 后台（bucket → Settings → CORS policy）允许你的站点源站，针对 `GET`、`PUT`、`DELETE`、`OPTIONS` 方法，并携带 `authorization` 与 `content-type` 请求头。
- **`publicUrl`** 必须可公开访问：使用 bucket 的 `r2.dev` 开发地址，或为该 bucket 绑定自定义域名。

若你的主机发送严格的 `Content-Security-Policy`，至少为 `/admin/*` 放行以下内容（本包**不会**生成响应头）：

- 脚本：`unpkg.com`（若更换 CDN 则为 `cdn.jsdelivr.net`）
- 连接：`api.github.com`、`github.com`、`raw.githubusercontent.com`、你的 R2 公开域名、`unpkg.com`、`data:` 与 `blob:`（Sveltia 会读取内联默认徽标与动态生成的 PWA manifest）
- 图片：`data:`、`blob:`、`https:`（媒体预览）

## Content Loader

`astro-sveltia-pages/loader` 将你的 CMS 内容加载进 Astro，并自动生成 Zod schema，无需手写 schema 即可获得类型安全的条目。

```ts
import { defineCollection } from "astro:content";
import { sveltiaLoader } from "astro-sveltia-pages/loader";

export const collections = {
    posts: defineCollection({ loader: sveltiaLoader("posts") }),
};
```

也可以直接传入集合对象而非名称：

```ts
import { sveltiaLoader } from "astro-sveltia-pages/loader";

const posts = sveltiaLoader({
    name: "posts",
    label: "Posts",
    folder: "src/content/posts",
    fields: [{ name: "title", widget: "string" }],
});

export const collections = { posts: defineCollection({ loader: posts }) };
```

**基于名称的查找** 会读取集成生成的 `config.json`（位于 Astro 的 `.astro/integrations/` 目录），相对于工作目录解析。请从站点根目录运行 Astro 并使用其默认的生成文件目录，或直接向 loader 传入集合对象。

**支持的条目格式。** loader 现已支持 Sveltia CMS 可配置的全部条目存储格式——不再仅限 Markdown 文件夹集合：

| 集合类型 | `format`                                | 默认扩展名 | 说明                                                        |
| -------- | --------------------------------------- | ---------- | ----------------------------------------------------------- |
| folder   | `frontmatter`（省略时的默认值）         | `md`       | 带 `---` / `+++` frontmatter 的 Markdown。                  |
| folder   | `yaml-frontmatter` / `toml-frontmatter` | `md`       | 显式指定 frontmatter 分隔符的 Markdown。                    |
| folder   | `yaml` / `yml`                          | `yml`      | 每条一个 YAML 文件。                                        |
| folder   | `json`                                  | `json`     | 每条一个 JSON 文件。                                        |
| folder   | `toml`                                  | `toml`     | 每条一个 TOML 文件。                                        |
| folder   | `raw`                                   | `txt`      | 每条一个完整纯文本文件，全部内容加载到唯一的 `body` 字段。  |
| file     | （任意，除 `raw` 外）                   | —          | 单个 JSON 数组；每个元素为一条条目，ID = 0 起算的数组下标。 |

无论何种格式，Zod schema 均由 CMS 的 `fields` 自动生成；`body` 字段仅在前置 frontmatter 类格式下排除。显式设置的 `format` 优先，决定文件的解析方式；`extension` 仅覆盖用于匹配文件的后缀（省略 `format` 时则据此推断格式）。两者应保持一致，参见 Sveltia 自身的 format/extension 规则。

JSON folder 集合 —— 每条一个 `.json` 文件：

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "notes",
            label: "Notes",
            folder: "src/content/notes",
            format: "json",
            fields: [
                { name: "title", widget: "string" },
                { name: "tags", widget: "list", required: false },
            ],
        },
    ],
});
```

```ts
const notes = defineCollection({ loader: sveltiaLoader("notes") });
```

file 集合 —— 单个 JSON 数组存放全部条目：

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "links",
            label: "Links",
            file: "src/data/links.json",
            fields: [
                { name: "label", widget: "string" },
                { name: "url", widget: "string" },
            ],
        },
    ],
});
```

```ts
// 每个数组元素成为一条条目，ID 为其 0 起算的下标。
// file 集合不支持 locale 参数。
const links = defineCollection({ loader: sveltiaLoader("links") });
```

`raw` folder 集合 —— 每条一个完整的纯文本文件（例如 `.astro` 片段或作为文本编辑的 `.json` 配置文件）。按 Sveltia 对 `raw` 的要求，只需定义一个 `body` 字段：

```js
sveltia({
    /* ... */
    collections: [
        {
            name: "snippets",
            label: "Snippets",
            folder: "src/snippets",
            format: "raw",
            extension: "astro",
            fields: [{ name: "body", widget: "code" }],
        },
    ],
});
```

```ts
// 每个文件的完整文本可通过 entry.data.body 获取；条目 ID 为文件相对该文件夹的路径（不含扩展名）。
const snippets = defineCollection({ loader: sveltiaLoader("snippets") });
```

**限制：**

- 集合必须包含非空的 `folder` 或 `file`，以及 `fields` 数组。不支持 `files` 形式的集合（多个互不相关、各有一组字段的文件）、`{{locale}}` 文件夹占位符和顶层列表 / 键值存储（`root: true`）。
- 不支持 `json-frontmatter` 格式：Astro 内置的 glob 解析器只识别 `---` 和 `+++` 分隔符，不识别 `{ }`。需要 JSON 数据请改用 `json` 的 folder 集合（每条一个 `.json` 文件），该路径完全可用。
- file 集合（`file`）将每个数组元素作为一条条目加载，ID 为 0 起算的数组下标，与 Sveltia 按位置定义的 slug 一致。file 集合不支持 `locale` 参数（所有语言都存放在同一个 JSON 数组里），传入会报错。
- `raw` 格式仅支持 folder 集合：每个文件的完整文本成为唯一的 `body` 字段（默认扩展名 `txt`，可用 `extension` 覆盖）。按 Sveltia 对 `raw` 的定义，它要求集合只有一个 `body` 字段。file 集合上使用 `raw` 会被拒绝（file 集合存放的是 JSON 数组，而非纯文本）。
- 省略 `extension` 时，loader 对 YAML 使用 `yml`（`yml` 与 `yaml` 两种 format 取值等价）、JSON 使用 `json`、TOML 使用 `toml`，其余使用 `md`。Astro 必须为所选扩展名注册条目解析器；推断扩展名不会自动添加解析器。
- 关联（relations）被转换为 Astro 引用，前提是存储值与目标条目 ID 匹配且 CMS 集合名称与 Astro 集合键匹配。不会解析自定义的 `value_field` 映射。
- 除 `multiple_folders` 之外的 i18n 结构均不支持。

不支持的形态会携带稳定错误码（`E_UNSUPPORTED_COLLECTION_SHAPE`、`E_JSON_FRONTMATTER_FORMAT`、`E_UNEXPANDED_LOCALE_PLACEHOLDER`、`E_LOCALE_ON_FILE_COLLECTION`、`E_RAW_FORMAT_ON_FILE_COLLECTION`、`E_UNSUPPORTED_I18N_STRUCTURE`、`E_MISSING_LOCALE` 等），信息包含检测到的形态、具体替代方案与本节链接。若 relation 字段使用 Sveltia 5 的自定义 `value_field`（非 `id`），loader 会打印一次 `W_RELATION_VALUE_FIELD` 警告：存储值仍会按目标条目 ID 处理。

## 使用指南

### 多语言（i18n）

通过 `i18n` 配置项（或 `extraConfig`，或集合级）传入 Sveltia 的 i18n 选项：

```js
sveltia({
    repo: "my-org/my-site",
    i18n: {
        structure: "multiple_folders",
        locales: ["en", "zh"],
        default_locale: "en",
    },
    collections: [
        /* ... */
    ],
});
```

然后按语言用 loader 加载内容：

```ts
export const collections = {
    blog_en: defineCollection({ loader: sveltiaLoader("blog", { locale: "en" }) }),
    blog_zh: defineCollection({ loader: sveltiaLoader("blog", { locale: "zh" }) }),
});
```

#### 标准结构

用本包搭建的每个多语言站点，生成的 `config.yml` 都遵循同一套布局。把你的项目与参考站点对比时，可以把它当作核对清单：

| 项目        | 生成的 `config.yml`                                                                          | 设置位置                      |
| ----------- | -------------------------------------------------------------------------------------------- | ----------------------------- |
| 集合        | 每种内容类型一个 folder 集合，例如 `folder: src/content/products`                            | `collections`                 |
| 全局 i18n   | `i18n.structure: multiple_folders`、`i18n.locales: [en, …]`、`i18n.default_locale: en`       | `i18n`                        |
| 语言切换    | Sveltia 的语言切换器；每种语言 —— **包括默认语言** —— 都保存到 `{folder}/{locale}/{slug}.md` | Sveltia（运行时）             |
| 字段级 i18n | `i18n: duplicate` 把共享字段复制到每种语言；`i18n: true` 标记可翻译字段                      | 字段定义                      |
| 保存行为    | 集合 `i18n.initial_locales: [en]`：保存时只写入正在编辑的语言                                | 集合的 `i18n`                 |
| 媒体        | 全局与集合级的 `media_folder` / `public_folder`                                              | `mediaFolder`、`publicFolder` |

生成该结构的配置写法：

```js
sveltia({
    repo: "owner/site",
    mediaFolder: "public/images",
    publicFolder: "/images",
    i18n: {
        structure: "multiple_folders",
        locales: ["en", "es", "ar"],
        default_locale: "en",
    },
    collections: [
        {
            name: "products",
            folder: "src/content/products", // en/、es/、ar/ 下是同名的 slug
            media_folder: "../../public/images/products",
            public_folder: "/images/products",
            i18n: { initial_locales: ["en"] },
            fields: [
                { name: "title", widget: "string", i18n: true }, // 需要翻译
                { name: "slug", widget: "string", i18n: "duplicate" }, // 各语言共享
                { name: "body", widget: "markdown", i18n: true },
            ],
        },
    ],
});
```

每次构建都会输出生成的布局：`CMS structure: collections: products (src/content/products, initial_locales: [en]); i18n: multiple_folders [en, es, ar], default_locale: en; media: public/images -> /images`，无需打开 `config.yml` 即可核对结构。

**注意：**

- 若 CMS 配置使用 `multiple_folders`，但你忘记传 `{ locale: "..." }`，loader 会显式抛出错误，防止加载错误数据。
- 若某个集合在 CMS 配置中设置了 `i18n: false`，它会退出本地化，无论全局 i18n 设置如何都从根文件夹加载。

### 自动翻译（i18n-translate）

写入仓库的三份文件带的是**独立于包版本的 i18n 模板版本号**。升级 `astro-sveltia-pages` 不会再让工作流被判为过期，除非 i18n 模板本身发生变化；`init:i18n --check` 仅在模板版本真正前进（或文件缺失/无版本标记）时失败。

当 CMS 只维护英文源文件（见下方的 Sveltia 设置）后，即可让 CI 自动翻译其它所有语言。本包内置一套基于
[`pelikhan/action-continuous-translation`](https://github.com/pelikhan/action-continuous-translation)（由 DeepSeek 驱动）的现成工作流，外加术语表与回写脚本；`init:i18n` 命令可一键接入，无需手工改路径。

1.  在项目根目录运行：

        ```bash
        pnpm exec astro-sveltia-pages init:i18n
        ```

        它会自动探测 `sveltia-cms.config.mjs` / `sveltia.config.mjs`、经典 YAML
        配置 `public/admin/config.yml`（无引号的 `locales: [en, fr]` 同样能解析），
        0.4.7 起还会回退解析 `astro.config.{mjs,js,mts,ts}` 里内联的
        `sveltia({...})`（含重命名过的默认导入）。当集成选项放在独立模块里
        （`sveltia(options)`，且 `options` 由相对路径导入）时，`init:i18n`
        会跟随该导入，并优先于通用的 `config.yml` / `public/admin/config.yml`
        文件，避免误用其中的示例语言清单。若参数来源无法静态解析，命令仍会
        明确报错并提示改用 `--config <path>`，绝不猜测。随后读取 `i18n.default_locale`、
        `i18n.locales` 与 `i18n.structure`，填充模板占位符，并写出三份文件
        （0.4.0 起**不再解析集合**，是否翻译由每篇 md 的 frontmatter 决定）：

        - `.github/workflows/i18n-translate.yml`
        - `i18n/glossary.md`
        - `scripts/remap-translations.sh`

        `TARGET_LANGS` 按以下优先级确定，并在日志里说明最终来源：显式
        `--locales` 优先；否则取 `i18n.locales` 与文件系统实测语言的**并集**——
        实测来自 `<content-root>/<collection>/<lang>/` 下真实含 md 的语言目录
        （非 `multiple_folders` 结构还会读 frontmatter 的 `locale` 字段）。空目录、
        只有 `.gitkeep` 的目录、隐藏目录一律忽略；`zh-CN` 与 `zh` 视为不同语言；
        「配置声明但目录不存在」「目录存在但配置未声明」两类差异都会逐条列出。
        顶层 `locale`（CMS 界面语言，例如 `locale: 'zh'`）与 `default_locale`
        都不会被当作目标语言。若除源语言外一个语言都拿不到，命令会报错并给出
        修复建议，而不是生成一份翻译零语言的工作流。

        可用参数：

        - `--locales <list>` — 逗号分隔的目标语言；覆盖配置与文件系统探测
        - `--content-root <path>` — 语言探测的内容根目录（默认 `src/content`）
        - `--default-locale <lang>` — 源语言（默认 `en`，优先于配置）
        - `--project-name <name>` — 用于术语表标题
        - `--commit-author "Name <email>"` — 固定译文 commit 的署名（见下文）
        - `--force` — 覆盖已存在的文件
        - `--check` — 只校验生成文件是否为最新版本（过期则非零退出，可用于 CI）
        - `--no-backup` — 升级时不生成 `*.bak`（git 历史即备份）
        - `--postinstall` — 供 `package.json` 钩子使用：未启用 i18n 时静默跳过、
          只升级过期文件、不产生 `.bak`、任何异常都降级为告警而不阻断 install

        成功执行时**绝不会没有输出**：每份文件会打印一行 `已写入 …`（或
        `⬆ 已升级 …`），随后输出 `i18n 自动翻译已初始化（模板 …，源语言 … → …）`
        摘要与后续配置清单。`--check` 会打印 `✅ i18n 模板均为最新版本 …`（退出码 0）
        或 `STALE i18n TEMPLATES` 提示（退出码 1）。未知子命令与未知 flag 会输出
        `Unknown command: <name>` 加 usage，并以退出码 1 结束（不再产生副作用）；
        `--help` 列出全部命令，`--version` / `-v` 打印包版本号。
        如果命令**完全没有输出**，说明 CLI 根本没有执行。0.3.6 及更早版本在 pnpm
        下会触发此问题，请升级到 0.3.7+；临时可改用
        `node node_modules/astro-sveltia-pages/dist/cli.mjs init:i18n`。

        生成的文件都带版本标记。重跑 `init:i18n` 会**自动升级**过期的生成文件
        （原文件备份为 `*.bak`）；供用户编辑的 `i18n/glossary.md` 不会自动覆盖。
        `--force` 会强制覆盖全部文件。

> ⚠️ **每次升级 `astro-sveltia-pages` 后都必须重跑 `init:i18n`。** 这三份文件是提交进你仓库的生成快照，
> 只升级依赖**不会**更新它们，工作流会继续跑旧版（可能是有 bug 的）文件。自 0.3.5 起集成会在
> `astro dev` / `astro build` 时主动告警；自 0.3.6 起 workflow 会在 CI 内自检模板版本，不一致直接失败。
> 可在 CI 中加入 `pnpm exec astro-sveltia-pages init:i18n --check` 自动拦截过期模板
> （或设置 `i18nTemplateCheck: "error"`）。

**升级自动化（0.4.5 起，推荐）**：把「升级后手动重跑」变成不需要记的事，在
`package.json` 加一行钩子即可：

```json
"scripts": {
    "postinstall": "node ./node_modules/astro-sveltia-pages/dist/cli.mjs init:i18n --postinstall"
}
```

> **本地 `pnpm add` / `pnpm install`，postinstall 自动跑；改动随升级那次 commit 进入仓库。**

钩子是幂等的：模板已是最新版时一个字节都不写；仓库没启用 i18n（三份文件都不存在）
时静默跳过；升级不生成 `.bak`；配置缺失等异常只打印告警，**绝不阻断 install**。
用 `dist/cli.mjs` 而不是 bin shim，是为了避开 pnpm 在部分 Windows/junction 环境下
先跑生命周期脚本、后链接 `.bin` 的时序问题。

> ⚠️ CI 里 postinstall 同样会跑，并会把 runner 中的副本升级到最新，因此之后
> 再跑 `--check` 会"通过"却掩盖仓库里仍是旧快照。CI 闸门请改用
> `git diff --exit-code -- .github/workflows/i18n-translate.yml i18n/glossary.md scripts/remap-translations.sh`：
> install 一旦改了文件就立刻失败，提示把三份快照随升级提交。
> 另外不要把这个命令挂到 Cloudflare / EdgeOne Pages 的 build command 上——构建容器
> 只读且会销毁，改动进不了仓库，版本闸门照样失败。

**译文提交署名（0.4.5 起）**：0.4.4 及更早把作者写死为一个固定 bot 账号，GitHub
会按那个 noreply 邮箱把译文 commit 关联到该账号，看起来像机器人发稿。现在默认
署名为**触发本次工作流的人**（`github.actor` + push 作者邮箱）。想固定成自己：

```bash
pnpm exec astro-sveltia-pages init:i18n --commit-author "你的名字 <you@users.noreply.github.com>"
```

也可以直接编辑生成 workflow 的 `env.COMMIT_AUTHOR_NAME` / `COMMIT_AUTHOR_EMAIL`，
后续升级会保留已填的值。邮箱需是 GitHub 账号关联的邮箱（推荐
`username@users.noreply.github.com`），否则只显示名字、不会关联到账号。

2.  在仓库添加 GitHub Secret（**Settings → Secrets and variables → Actions → New repository secret**）：

    - `BAIDU_TRANSLATE_APPID` / `BAIDU_TRANSLATE_SECRET` — 百度翻译开放平台
      APPID 与密钥（<https://fanyi-api.baidu.com>）。**0.6.8 起优先走百度**：
      所有账号可用的常见 28 种语种直接调用通用翻译 API（不消耗 LLM token、成本更低）；
      `Split target languages by engine` 先按语种拆分，`Translate with Baidu API`
      负责译文（保护 frontmatter 键、代码块、链接与行内代码，增量缓存写在
      `i18n-translations/baidu-<lang>.json`），百度不支持的语种及运行时拒绝的语种
      （`58001` / 鉴权 / 余额错误）交由 DeepSeek 兜底。设
      `env.TRANSLATION_ENGINE: "deepseek"` 可强制沿用 0.6.7 行为；
      企业尊享版可用 `env.BAIDU_LANGS`（如 `"tr=tur,uk=ukr"`）追加 200+ 语种；
      `BAIDU_MAX_BYTES` / `BAIDU_REQUEST_INTERVAL_MS` 控制单次字节数与调用间隔。
    - `DEEPSEEK_API_KEY` — DeepSeek API Key（`sk-…` 开头），用于百度不支持的
      语种与失败兜底，申请地址 <https://platform.deepseek.com>。端点由 `env.OPENAI_API_BASE` 配置
      （默认 `https://api.deepseek.com`），模型由 `env.TRANSLATION_MODEL` 配置
      （默认 `deepseek-flash`，旧名 `deepseek-v4-flash` 已退役）。
      翻译步骤会把 Key 注入为 `OPENAI_API_KEY`、把模型注入为
      `GENAISCRIPT_MODEL_TRANSLATION` / `GENAISCRIPT_MODEL_VALIDATION`——这些
      变量名是 GenAIScript 硬性要求的；只写 action 的 `with:` 输入
      （`openai_api_key` / `model_alias`）会静默回退到 `github:openai/gpt-4o`，
      导致一篇译文都产不出（0.4.1 已修）。翻译前还有
      **Preflight translation credentials** 步骤校验 Key 并打印可用模型列表。

        **0.4.2 起**：翻译先做一次非致命校验；若个别语言因为模型没按
        ` ```Tnnn ` 代码围栏输出而缺译文，工作流会清掉坏缓存、只对这些语言
        干净重试一次。重试后仍缺失时按 `ALLOW_PARTIAL_TRANSLATIONS`（默认
        `"true"`）告警并发布已成功的语言，不会因为 1 个语言失败丢掉其余 14 个；
        设 `"false"` 可恢复「缺一即失败」的严格模式。落盘后还会用
        **Verify destination layout** 校验译文确实位于
        `<content-root>/<collection>/<lang>/<slug>.md`（例如
        `src/content/blog/fr/<slug>.md`）。

        **翻译缓存（0.4.4 起）**：`i18n-translations/<lang>.json` 是「源片段 → 译文」
        字典，源文本没变就不调用模型、不重复计费。它同时存在三处：run 内工作目录、
        GitHub Actions cache、以及 `if: always()` 上传的 artifact
        `translation-logs-<run_id>-<shard>`（发布失败也一定在，默认保留 90 天）。
        0.4.4 把缓存拆成 `actions/cache/restore@v4` + `actions/cache/save@v4`，
        **发布失败也保存缓存**，重跑不必重新付费调用模型。若日志开头是
        `Cache not found`、结尾没有 `Cache saved`，就到该 run 页面下载 artifact，
        把 `*.json` 放回 `i18n-translations/` 再重跑即可恢复。
        Actions cache 7 天未访问会被清理、总配额 10GB 按 LRU 淘汰；只有需要永久
        留存才把该目录提交进仓库（默认不建议，每次翻译会多出 15 个 JSON 的 diff）。

3.  给 Sveltia CMS 的**每个集合**加一个「自动翻译」开关（并写进 `_template.md`，
    让新建文章默认关闭）：

    ```js
    { label: '自动翻译', name: 'autoTranslate', widget: 'boolean',
      default: false, i18n: 'duplicate' }
    ```

    **开关语义（0.4.0 起）**：

    - EN 文件 frontmatter 里 `autoTranslate: true` → 送翻，并覆盖全部目标语言译文；
    - 不写 / `false` → 普通修改，CI 完全不碰这篇文章；
    - 修改其它语言版本（`fr` / `de` / …）的文件 → 永远不触发工作流，后台可随意改。

    工作流用 `on.push.paths: <content-root>/**/en/**` 一条通配覆盖所有集合，
    不再按集合区分，所以产品、博客、页面一视同仁。不可翻译字段（`slug`、
    图片路径等）仍标记 `i18n: duplicate`，backend **不要**设置 `skip_ci: true`。

    > **删除文章（0.4.3 起）**：`on.push.paths` 对删除的文件同样匹配，所以删掉
    > 一篇 EN 文章也会启动工作流。detect 会先过滤掉已不存在的路径，translate /
    > publish 显示 Skipped，不会再出现「源文件不存在」的假失败与误报 issue。
    > 但删除 EN 源文件**不会**自动删除其它语言目录下已发布的译文；要彻底移除
    > 文章，请连同各语言目录里的同名 md 一起提交删除。

    > **保护人工译文**：默认 `OVERWRITE_MODE: "all"`，开关打开的文章每次 EN
    > 变更都会重新生成并覆盖全部译文。若要保留后台改过的译文，把工作流里的
    > `OVERWRITE_MODE` 改为 `"missing"`（只补写尚不存在的译文），或在某个译文
    > 文件的 frontmatter 里加 `translateLock: true`（该语言版本永不覆盖）。

4.  ⚠️ **提交信息规则（重要）：** 提交信息里绝对不能出现方括号包裹的 CI 跳过标记，如 `[skip ci]` / `[ci skip]` / `skip-checks`。在 GitHub Actions + Cloudflare Pages 上，这类标记会让整次 push 的工作流 **和** Cloudflare 部署一起被跳过，导致翻译推送（或任何部署）静默不执行。

5.  向 `main` 推送一个**打开了 `autoTranslate: true`** 的 EN 文件（例如 `src/content/blog/en/my-post.md`）即会触发 `i18n-translate`：它会把变更翻译成全部目标语言，自检通过后提交回 `main`（`PUBLISH_MODE: "commit"`）。没打开开关的 EN 变更只是普通修改，detect 会打印跳过原因、`translate` / `publish` 显示 Skipped。若想保留人工合并闸门，可在生成的工作流中把 `PUBLISH_MODE` 改为 `"pr"`。英文源会立即上线，其余语言在同一次后续提交中一起发布。自 0.3.5 起，若一篇译文都没产出，工作流会**显式失败并自动建 issue**，不再出现"全绿但没翻译"。

> **增量与存量回填：** 工作流通过 `actions/cache` 缓存 pelikhan 的逐语言翻译缓存（`i18n-translations/<lang>.json`），重跑只会重新翻译发生变化的节点 —— 这省的是 API 调用，**写回时仍是整篇重新生成**。pelikhan 并不读取已存在的译文 Markdown，因此 `OVERWRITE_MODE: "all"` 下人工修改过的译文会被覆盖（用 `translateLock: true` 或 `"missing"` 模式保护）。若要为已填充的存量站点引导翻译，先给目标 EN 文件打开 `autoTranslate: true`，再手动运行工作流（`workflow_dispatch`），勾选 `force` 并填写 `scope` 正则（如 `posts`）分批回填；只有打开开关的文件会进入清单。

### 只读模式

在部署、内容迁移或故障处理期间将 CMS 切换为只读。编辑者仍可浏览和搜索，但保存与发布被禁用：

```js
sveltia({
    repo: "my-org/my-site",
    readonly: true,
    collections: [
        /* ... */
    ],
});
```

`readonly` 映射到 Sveltia 顶层的 `readonly` 标志；默认值为 `false`。维护结束后改回 `false` 即可。

### 单文件配置（singletons）

使用 `singletons` 表示非列表形式的单文件配置页（站点设置、导航、SEO 等）。每个 singleton 指向一个文件，并转发到 Sveltia 的 `singletons` 键：

```js
sveltia({
    repo: "my-org/my-site",
    singletons: [
        {
            name: "site",
            label: "Site Settings",
            file: "src/data/site.json",
            fields: [
                { name: "title", widget: "string" },
                { name: "description", widget: "text" },
            ],
        },
    ],
    collections: [
        /* ... */
    ],
});
```

声明后的 `singletons` 原样出现在生成的 `config.yml` 中，在 CMS 里表现为单条目的设置页。该配置项原样透传；完整字段结构请参考 Sveltia 的 `singletons` 文档。

### 其他已提升的配置项

其余已提升的配置项会原样转发到对应的 Sveltia 配置键。常见形态如下：

```js
sveltia({
    repo: "my-org/my-site",
    assetCollections: [{ name: "images", label: "Images", folder: "src/assets" }],
    editor: { preview: false },
    publishMode: "editorial_workflow", // 或 { mode: "editorial_workflow" }
    fieldDefaults: { name: { widget: "string" } },
    output: { dateFormat: "YYYY-MM-DD" },
    slug: { encoding: "unicode" },
    displayUrl: "https://example.com",
    logoutRedirectUrl: "https://example.com/bye",
    showPreviewLinks: true,
    logoUrl: "https://example.com/logo.svg",
    collections: [
        /* ... */
    ],
});
```

每一项仅在设置时输出；各项映射到的具体 Sveltia 键见[配置项参考](#配置项参考)。

## 生成的 `config.yml`

首行仅是编辑器用的 schema 提示；Sveltia CMS 运行时不依赖它：

```yaml
# yaml-language-server: $schema=https://unpkg.com/@sveltia/cms/schema/sveltia-cms.json
```

生成的 `index.html` 中的 `<link rel="cms-config-url" href="/admin/config.yml">`，与 Sveltia 默认的配置文件发现机制（后台页同级的 `config.yml`），都解析到同一文件，因此无论 CMS 版本偏好哪种机制，配置都能被正确加载。

## 本地开发

```bash
vp install
vp check
vp test
vp pack
```

`vp run build:templates` 从 `src/functions` 重新生成可部署的函数模板（`templates/auth.js`、`templates/vercel-auth.js`、`templates/netlify-auth.js` 与 `templates/deno-auth.js`），并把 i18n 工作流模板从 `templates/i18n/` 复制到 `dist/templates/i18n/`；`vp run build` 会在打包前执行它。

使用 `vp run format` 格式化代码，使用 `vp run format:check` 校验格式。格式化器配置与不支持的规则见[代码风格](docs/code-style.md)。

完整 Astro 示例见 `example` 目录。

## 许可证

MIT —— 分叉自 Johannes Knoll 的 [`astro-loader-sveltia-cms`](https://github.com/joknoll/astro-loader-sveltia-cms)。
