# 从 joknoll/astro-loader-sveltia-cms 借鉴清单

对比基线:joknoll `83d3f61`(v0.4.0) vs 本仓库 `d1ef013`(v0.6.6)+ 本地 0.6.7。

两个项目已**路线分化**:原项目深耕 loader 正确性、发布可信度与兼容性工程;本 fork 深耕 OAuth 代理、多平台部署与 i18n 自动翻译。因此本清单以"工程实践"为主,代码层只列确有缺口的部分。每一项给出来源文件、本 fork 现状、优先级与落地建议。

优先级定义:

- **P0** — 直接防住 0.6.5/0.6.6 那类事故,投入小、收益大。
- **P1** — 明显质量缺口,中等投入。
- **P2** — 中长期能力,按需引入。

---

## P0 — 版本与发布可信度(最该先学)

0.6.6 的 CI 失败本质是**版本戳漂移**:`package.json` 与 `I18N_TEMPLATE_VERSION` 改了,三个快照文件没跟上。原项目没有 dogfood 模板问题,但它的发布流程用两道机制系统性防住这一类"声称的版本 ≠ 实际产物"。

### 1. 发布 tag 必须与包版本一致,且指向默认分支

- 来源:`.github/workflows/publish.yml` 的 `Verify the release tag` 步骤。
- 做法:校验 `GITHUB_REF_NAME == "v$(package.json.version)"`,并用 `git merge-base --is-ancestor HEAD origin/$DEFAULT_BRANCH` 确保 tag 落在默认分支历史上。
- 本 fork 现状:没有 `publish.yml`,版本发布与 tag 没有机器校验。
- 落地:新增 `publish.yml` 时把这段作为第一步,可直接避免"tag 与版本不符"类错误。

### 2. 发布后 registry 完整性校验(check-npm-release.mjs)

- 来源:`scripts/check-npm-release.mjs`。
- 做法:对 tarball 算 `sha512-` integrity;`preflight` 模式判断该版本是否已存在(幂等,避免重复发布);`verify` 模式轮询最多 5 分钟,比对 registry 元数据 integrity **和下载下来的真实字节**,且要求 tarball URL 的 origin 等于官方 registry;加时间戳查询参数穿透缓存;`continue-on-error` 允许"publish 命令失败但 npm 已服务正确字节"的恢复场景。
- 本 fork 现状:无校验脚本,发布成功与否只看命令退出码。
- 落地:价值极高且脚本自包含,可直接移植,改包名即可。

### 3. 单一构建产物 + SHA-512 留档 + 失败重跑复用

- 来源:`publish.yml` 的 `build`/`publish` 两 job 分离、artifact 留档 90 天、`sha512sum --check`、按 `GITHUB_RUN_ATTEMPT` 命名产物。
- 做法:构建只做一次,publish job 下载同一产物而非重新构建;发布失败只重跑失败 job 复用已校验产物;保留 checksum 供事后核对。
- 本 fork 现状:无发布工作流。
- 落地:与第 1、2 项一起作为一个完整 `publish.yml` 落地。

---

## P1 — 验证覆盖(本 fork 几乎空白)

本 fork 的 CI 只跑 `check / test / check:templates / build / init:i18n --check`——全是"仓库内能自证"的检查,**没有任何"打包后消费者"视角的验证**。原项目的核心哲学是:绿构建不等于可安装、可解析、可渲染。

### 4. 打包消费者矩阵(check-packed-consumer.sh)

- 来源:`scripts/check-packed-consumer.sh`。
- 做法:把 `file:<tarball>` 装进临时 consumer,在 Astro peer **floor / current / latest** 三档 × **npm / 严格 pnpm**(`nodeLinker: isolated`, `hoist: false`, `strictPeerDependencies: true`,断言 `@sveltia/cms` 未被提升)两种安装方式下,跑 `astro sync` / `tsc --noEmit` / `astro build`,并用 `@ts-expect-error` 验证类型约束、断言 Astro 解析的是 stock Vite 而非 workspace 别名。
- 本 fork 现状:无。CI 里 peerDependencies 是 `astro ^7.0.0`,从没验证过 7.0.0 地层能否装。
- 落地:优先级最高的验证脚本。注意本 fork 的模板在 `templates/`,需把断言里的产物路径改成对应路径,并加入 OAuth handlers 的导入检查。

### 5. 无凭证浏览器往返(check-cms-browser.sh + fixtures/)

- 来源:`scripts/check-cms-browser.sh`、`scripts/browser/`、`fixtures/sveltia-*/`。
- 做法:用 `test-repo` 后端在 Chromium 里真实保存再让 Astro 渲染;保留多个 Sveltia 版本写出的**原始文件字节**做保真回放,而不是用重新序列化的仿制品。
- 本 fork 现状:无 fixtures 目录、无浏览器检查。
- 落地:本 fork 的 CMS 配置涉及 OAuth/R2,浏览器自动化的接入成本较高,可作为 P2;但"保存真实 fixtures 做字节级回归"的思路成本低,建议先采纳。

### 6. loader 缓存失效与存储布局回归(check-content-cache.sh)

- 来源:`scripts/check-content-cache.sh`、`tests/loader-regressions.test.ts`、`src/storage.ts`。
- 做法:构建大量边缘布局(bundle、nested、inline body、keyed list、datetime、空目录等),改配置后做热重建,断言内容/ID/生成类型/资源一致;对不支持的布局(`filter`、`index_file`、非法 `folder` 路径、重复 ID、自定义 `value_field`)**显式报错而不是静默忽略**。
- 本 fork 现状:用 `raw-loader.ts` 走不同路线,0.6.4 已修过 watcher 泄漏与 config root,但缺系统的边缘布局矩阵。
- 落地:若未来强化 loader,优先移植"配置 digest 触发 store.clear()"与空目录行为兼容;校验错误信息可直接借鉴。

### 7. 原生 loader 共存 / MDX / SSR 检查(check-astro-adapters.sh)

- 来源:`scripts/check-astro-adapters.sh`。
- 做法:同一站点里 Sveltia loader 与 `file()`/`glob()`/live collection 共存,MDX + schema override + SSR,启动服务断言渲染输出与两个 admin 入口。
- 本 fork 现状:CI 无 SSR 与多 loader 共存验证。
- 落地:本 fork 的 OAuth handler 走 serverless 函数,SSR 路径差异大;建议只借鉴"多入口 + 真实渲染断言"的框架。

---

## P2 — 持续工程(搭建成本较高,按收益排序)

### 8. 定时兼容性探针(compatibility.yml)

- 来源:`.github/workflows/compatibility.yml`,每周 cron,矩阵 Node 24/26 × npm/pnpm,检查 peer 范围内最新 Astro,以及从 npm `latest` 全新安装 + 最新 Sveltia(明确标注这是定时探针,**不是**某次 PR 产物的证据)。
- 本 fork 现状:无定时任务。
- 借鉴点:本 fork 已固定 `@sveltia/cms 5.27.1`(0.6.8 起固定 5.x);定时探针能及早暴露版本组合问题。

### 9. 每周依赖更新自动开 PR(dependency-updates.yml)

- 来源:`.github/workflows/dependency-updates.yml`:只改依赖清单与 lockfile,若改动溢出到其它文件就报错要求人工迁移;验证通过后自动开 PR;**major 迁移隔离到单独 reviewed PR**;发布始终人工。
- 本 fork 现状:无。
- 借鉴点:"溢出检测 + 验证后才开 PR + major 隔离"这套约束很有价值,尤其配合本 fork 对 `sveltiaVersion`/i18n 模板戳的敏感。

### 10. 升级技能(.agents/skills/sveltia-astro-upgrade/SKILL.md)

- 来源:一份标准化 SOP:记录基线版本 → 隔离升级(Sveltia 与 Astro 分别单独试)→ `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` 时记录 UTC 重试时间且**不放宽门禁** → 证明兼容 → 交付 PR,并明确"不 merge / 不 tag / 不 publish / 不削弱检查"。
- 本 fork 现状:无。
- 借鉴点:把"升级 astro-sveltia-pages 必须重跑 `init:i18n`"这条本 fork 特有的坑写进同款技能,能直接减少 0.6.6 类事故。

---

## 文档与知识沉淀(低成本,建议直接做)

| 原项目                                                                                           | 本 fork 现状                       | 建议                                                          |
| ------------------------------------------------------------------------------------------------ | ---------------------------------- | ------------------------------------------------------------- |
| `docs/compatibility.md` 兼容性矩阵:逐 surface 标 Verified / Conditional / Unsupported + 精确契约 | 无                                 | 新建。把本 fork 的 6 个平台 × 3 种 i18n 结构列成矩阵,价值很高 |
| `docs/releases.md` 发布 runbook:如何确认发布、校验命令、dry run、失败恢复                        | 无                                 | 与 P0 的发布工作流一起落地                                    |
| `docs/sveltia-5-migration.md`、`docs/upgrading-to-0.3.md` 独立迁移指南                           | 只有 CHANGELOG 里的 Migration 小节 | 需要重大升级时补独立文档                                      |
| `docs/image-optimization.md` 已更新到 Sveltia 5 语义                                             | 有同名文档,基于旧语义              | 对照更新                                                      |
| CI action 固定到 commit SHA(如 `actions/checkout@3d3c42e...`)                                    | 用可变 tag `@v4`                   | supply-chain 加固,顺手可做                                    |

---

## 不建议照搬的部分

- **loader 存储校验的具体实现**:原项目明确不支持 `filter`/`index_file`/自定义 `value_field`,而本 fork 的 `raw-loader` 定位不同,照搬会缩小能力范围。只借鉴"显式报错"原则。
- **Sveltia 5 相关特定逻辑**:本 fork 0.6.8 起已固定 `@sveltia/cms 5.x`（现为 5.27.1）并完成迁移,引入后续 5.x 破坏性变更仍需单独评估。
- **整套 browser 自动化**:投入大,本 fork OAuth/R2 场景难以无凭证覆盖,先做 fixtures 字节回归即可。

---

## 建议落地顺序

1. **先 P0**:`publish.yml`(tag 校验 + 单产物 + SHA-512)+ `check-npm-release.mjs`。这直接封死本次这类版本/产物漂移事故。
2. **再 P1-4**:`check-packed-consumer.sh`,补上 peer floor 验证——这是当前 CI 最大的盲区。
3. **随后低成本文档**:兼容性矩阵 + 发布 runbook。
4. 其余按实际痛点择机引入。

> 注:本清单是调研产物,未改动任何构建/发布配置。引入前请评估各脚本里的包名、产物路径与本 fork 模板机制的差异。
