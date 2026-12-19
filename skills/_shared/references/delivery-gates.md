# 交付门禁（better-design 共享）

适用 4 个视觉技能：dsh-ppt、guizang-ppt-skill、guizang-social-card-skill、guizang-page-skill。
是本地 SLOP-01..15 与 guizang 设计规则的补充（本地已有为准）。入口：**context → critique → audit → 金鱼评审**（+ 自动 slop 检查）。
命令里的路径相对 better-design 插件根目录（技能 addendum 里是绝对路径）。

## 0. 上下文：PRODUCT.md · DESIGN.md

    node skills/_shared/scripts/context.mjs read <projectDir>

- 有 PRODUCT.md（给谁用 / 要完成什么 / 主按钮 / 约束 / 证据）与 DESIGN.md（颜色、字体、间距、组件、动效、Do/Don't）就先按它们做。
- 缺：只问必要的（最多 3 个问题）——给谁用？要完成什么、主按钮是什么？有哪些必须保留的约束或真实数据？——
  再用 `context.mjs write <projectDir> product|design --file <md>` 写回（模板：`skills/_shared/references/templates/`）。
- 脚本拒绝覆盖已有文档（退出码 1）；确需更新用 `--update`（先备份 .bak）。**不要覆盖用户已有文档。**
- 答不上来：从已知 brief 推断并标「推断」；不要编数字、证言、logo。

## 1. critique：设计质量评审（评分 + 修复优先级）

    node skills/_shared/scripts/critique.mjs <page.html> [--json] [--out report.md]

输出：总分 /100 + 4 维度（视觉克制、层级与排版、内容与措辞、可用性与行动）+ P1–P3 修复优先级（位置、为什么、怎么改）+ 一个方向。只读。
- 先给用户看；用户确认方向后才改；页面已经好就直说「不用大改」。
- 规则 = unslop（U*）+ impeccable 思路的 slop（S1–S8：卡片套卡片、标题上方图标块、标题跳级、小字、烂大街字体、内边距过紧、弹跳缓动、灰字压彩色）。

## 2. audit：技术质量检查（P0–P3）

    node skills/_shared/scripts/audit.mjs <page.html> --goal "访客来干什么" --cta "主按钮文字或选择器" --save-baseline before.json
    node skills/_shared/scripts/audit.mjs <page.html> --goal ... --cta ... --baseline before.json   # 改版后

- 9 宽度（320–1440）溢出；主按钮首屏可见、不被遮、有去向。对比度（4.5:1，大字 3:1）、键盘焦点。
- 无障碍（lang/h1/层级/alt/label/名称/重复 id/缩放/tabindex）、性能（体积/外部请求/阻塞脚本/图片尺寸/DOM）、
  安全（内联事件/eval/javascript: 链接/http 表单/noopener/疑似密钥）、主题（CSS 变量、深色主题）。
- 改版前后清单（标题/链接/表单/主要交互）：--save-baseline + --baseline，少一项即 FAIL。
- 输出 P0（阻断）→ P3（打磨）。

## 3. 金鱼评审（fresh context）

    node skills/_shared/scripts/goldfish-review.mjs prepare <交付物> --spec <spec.md> [--shot <png>]... [--material <file>]...

- 规格写清：给谁、来干什么、约束、哪些是事实。HTML 自动截 desktop 1440 / mobile 390；PPTX 用 design render 的 PNG 传 --shot。
- 把 packet/PACKET.md 交给 subagent 或新会话（只给这个路径，不给聊天记录）→ record <reviewDir> --file reviewer.json（2=未过，1=格式/缺复检项）。
- 修完 → 再 prepare（自动第 2 轮，包内带上一轮意见）→ fresh context 复检 → record → report。把 report.md 的评审意见和复检结果给用户看。
- 没有 subagent / 新会话能力：如实说「未做 fresh-context 评审」，不要假装做过。

## 4. 自动 slop 检查（改完 .html 就会跑）

write / edit / apply_patch 改了 .html 后，插件自动跑确定性 slop 规则，把发现附回工具结果（additionalContexts）。
手动：`node skills/_shared/scripts/slop-check.mjs <file.html>`（exit 0 干净 / 2 有发现）。看到「[better-design 自动 slop 检查]」按它的 fix 修完再交付。

## 5. 设计动词（8 个，不新造命令）

| 用户这么说 | 动词 | 做什么 | 用哪里 |
| --- | --- | --- | --- |
| 更克制、太花、安静一点 | quieter | 去渐变、光晕、卡片墙、emoji、眉标；只留一个强调色 | critique → 改 → 复检 |
| 更清楚、说人话、看不懂 | clarify | 标题写结论句；删空泛词；CTA 写具体动作 | humanizer-zh；dsh-ppt copywriting.md |
| 再打磨、收尾、细节 | polish | 对齐、间距、字号层级、hover/focus、文案一致性 | critique → audit → 复检 |
| 排版、字体、字号、层级 | typeset | 字号阶梯、字重、行高、行宽；中文行高 ≥ 1.5 | guizang 主题；dsh-ppt themes.md |
| 布局、间距、留白、节奏 | layout | 间距尺度、栅格、留白节奏 | dsh-ppt syntax.md；guizang 主题 |
| 加固、边界、适配手机、溢出 | harden / adapt | 多宽度溢出、首屏 CTA、对比度、焦点、a11y/性能/安全 | audit（9 个宽度） |
| 精简、删、太多内容 | distill | 删掉不影响任务的内容；一屏一个重点 | critique U3/U5 + 现有 skill |

用户用这些说法时直接选对应动词不用反问；改完必须复跑 critique / audit；好页面不改。

## 规则来源（只取需要、本地没有的）

- Hallmark：三级门禁（Floor=hard / Reflex=soft / Finish 建议）；按访客任务建页（--goal/--cta 必填）；改版保留内容与接线；不虚构数字；中文适配（眉标字距同是模板感）。
  不并入：50 套主题、图库、genre、长篇指南。
- impeccable：上下文文件、critique/audit 拆分、S1–S8 规则 + 自动检查、8 个设计动词。
