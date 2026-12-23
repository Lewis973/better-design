# Changelog

## 0.4.2

- 用户可见页面重写：去掉 iframe 的 gallery 页，改为 ctx.slots 内 React 直出的单页工作台——4 张技能卡为核心，工作流 / 我的作品 / 语气档案 / 技能与工具折叠；补 loading / error / empty 态、focus-visible、reduced-motion 与窄屏样式。
- 合并文件：删 gallery/（index.html / app.js / style.css，页面并入 lib/client.js）及 2 个无引用孤儿（COMMERCIAL_LICENSING.md、check-skill-docs.mjs）。
- 清理自造残留：删 better-design-*.tgz 5 个、_bd* 24 个。

## 0.4.1

- 按 plugin-devkit 报告清 P2：删 0 引用的 `lib/types.js`、`lib/skill.js`；两份相同的 AGPL LICENSE 合并为仓库根 `LICENSE`。
- `lib/client.js` 是 `exports[./client]` 的 client 入口，devkit 的“无 JS import”提示属误报，保留。

## 0.4.0

- 去重合并：guizang 共享资产集中到 `skills/_shared/guizang/`（gz-theme ×3→1、gz-fonts ×2→1、screenshot-backgrounds ×2→1、gz-components ×2→1）。
- 门禁入口收口：删旧 design-audit / delivery-check 兼容入口及重复测试；只留 critique / audit。
- 参考文档合并：context-files.md + design-verbs.md + delivery-gates.md → delivery-gates.md 一份。

## 0.3.0

- 借鉴 impeccable：PRODUCT.md / DESIGN.md 上下文文件（context.mjs）、critique / audit 拆分（评分 + P0–P3）、确定性 slop 规则（S1–S8）+ post-execute 自动检查、8 个设计动词。
- delivery-gates.md 统一为 context → critique → audit → 金鱼评审 四入口。
- 修 gallery 输入框 focus-visible。
- 补齐插件包元数据：locale（zh/en）、icon.svg、README 安装/使用。

## 0.2.0

- 交付门禁：金鱼评审（fresh context）、风格体检、Hallmark 风格交付检查。
- 6 个技能 / design 的 13 个动作不变；无新增依赖。

## 0.1.0

- 首次发布：把 dsh-ppt 与 dsh-guizang-design 融合成一个轻量插件。
