# better-design · 设计工坊

把 dsh-ppt 与 dsh-guizang-design 融合成一个轻量插件：演示文稿、网页 PPT、图文卡片、网页排版、去 AI 味、个人语气档案与作品库。

## 能力

- **design 工具**（一个入口，13 个动作）：`create` 生成 HTML/可编辑 PPTX/JSON，`edit`/`undo` 在对话中改稿，`check`/`render` 检查与渲染，`themes`/`templates` 查看主题与范本，`absorb` 吸收参考 PPTX，`import`/`from_office` 导入 Office/LaTeX/PDF，`data` 数据推演，`cite` 文献引用，`remotion` 视频分镜。
- **design_library 工具**：作品库登记/列表/移除，语气档案读取/记录/保存/整理聊天素材。
- **6 个技能**：`dsh-ppt`、`guizang-ppt-skill`、`guizang-social-card-skill`、`guizang-page-skill`、`humanizer-zh`、`guizang-voice`。
- **轻量页面**：侧栏「设计工坊」——概览、我的作品、内容生产工作流、语气档案、技能与工具。

## 与旧插件的关系

- 没有手动编辑界面：改稿直接在对话里让 AI 改。
- 旧工具名已在技能正文里改写为新工具调用。
- 旧数据目录 `~/.dsh/guizang-design` 的作品库与语气档案会在首次加载时复制迁移到 `~/.dsh/better-design`，旧文件保留。

## 交付门禁（v0.2）

4 个视觉技能（dsh-ppt、guizang-ppt-skill、guizang-social-card-skill、guizang-page-skill）在交付前会自动看到三条门禁，脚本在 `skills/_shared/scripts/`：

- **金鱼评审**（fresh context）：`goldfish-review.mjs` 生成只含规格 / 截图 / 引用材料的评审包 → fresh-context reviewer 找没说清的假设、遗漏和风险 → 修完复检；报告在 `report.md`。
- **unslop 风格体检**（只读）：`design-audit.mjs` 列出问题位置、为什么像 AI 模板、怎么改，再给一个设计方向；确认方向后才改。
- **Hallmark 风格交付检查**：`delivery-check.mjs` 用 9 个宽度检查横向溢出、主按钮首屏、对比度、键盘焦点，并合并无障碍 / 性能 / 安全；`--save-baseline` / `--baseline` 对比改版前后清单，少一项即 FAIL。

只并入本地没有的 Hallmark 规则（门禁分级、按访客任务建页、改版保留清单、不虚构数字），不复制 50 套主题和图库。详见 `skills/_shared/references/delivery-gates.md`。

测试：`node --test "skills/_shared/tests/*.test.mjs"`。

