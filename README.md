# better-design · 设计工坊

把 dsh-ppt 与 dsh-guizang-design 融合成一个轻量插件：演示文稿、网页 PPT、图文卡片、网页排版、去 AI 味、个人语气档案与作品库。

## 安装

- 在 DSH 里：**插件 → 添加插件**，输入 `https://github.com/Lewis973/better-design`；或下载 Release 的 `better-design-0.3.0.tgz` 安装。
- 装好后侧栏出现「设计工坊」；6 个技能与 design / design_library 工具自动加载。
- 环境：Node ^22.19.0 || >=24.0.0；PPTX 渲染可选 `@deepseek-ai/libreoffice-kit`。

## 使用

- 对话里说「帮我做一份 PPT / 把这篇排成网页 / 做一组小红书卡片」，或直接调 `design({ action: "create" | "edit" | "check" | "render" | ... })` 与 `design_library({ action: "..." })`。
- 交付前门禁：`context.mjs` → `critique.mjs` → `audit.mjs` → `goldfish-review.mjs`（见下「交付门禁」）；write/edit 改 `.html` 后自动 slop 检查。

## 能力

- **design 工具**（一个入口，13 个动作）：`create` 生成 HTML/可编辑 PPTX/JSON，`edit`/`undo` 在对话中改稿，`check`/`render` 检查与渲染，`themes`/`templates` 查看主题与范本，`absorb` 吸收参考 PPTX，`import`/`from_office` 导入 Office/LaTeX/PDF，`data` 数据推演，`cite` 文献引用，`remotion` 视频分镜。
- **design_library 工具**：作品库登记/列表/移除，语气档案读取/记录/保存/整理聊天素材。
- **6 个技能**：`dsh-ppt`、`guizang-ppt-skill`、`guizang-social-card-skill`、`guizang-page-skill`、`humanizer-zh`、`guizang-voice`。
- **轻量页面**：侧栏「设计工坊」——概览、我的作品、内容生产工作流、语气档案、技能与工具。

## 与旧插件的关系

- 没有手动编辑界面：改稿直接在对话里让 AI 改。
- 旧工具名已在技能正文里改写为新工具调用。
- 旧数据目录 `~/.dsh/guizang-design` 的作品库与语气档案会在首次加载时复制迁移到 `~/.dsh/better-design`，旧文件保留。

## 交付门禁（v0.4 · 合并后）

4 个视觉技能共用一份门禁，详见 `skills/_shared/references/delivery-gates.md`：

1. **context** — `context.mjs read <dir>` 读 PRODUCT.md / DESIGN.md；缺时只问必要的再写回（不覆盖已有文档）。
2. **critique** — `critique.mjs <page.html>`：设计质量评审，评分 /100 + P1–P3 修复优先级 + 一个方向（只读）。
3. **audit** — `audit.mjs <page.html> --goal ... --cta ...`：9 宽度溢出、主按钮首屏、对比度、焦点、无障碍、性能、安全、主题，P0–P3。
4. **金鱼评审** — `goldfish-review.mjs`：fresh-context 评审 + 复检。
5. **自动 slop 检查** — 改 `.html` 后自动跑；**设计动词** 8 个见 delivery-gates.md §5。

测试：`node --test "skills/_shared/tests/*.test.mjs"`。
