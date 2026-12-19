# 交付门禁（better-design 共享）

适用于 4 个视觉技能：dsh-ppt、guizang-ppt-skill、guizang-social-card-skill、guizang-page-skill。
它是 dsh-ppt 的 SLOP-01..15 与 guizang 各技能设计规则的补充；本地已有的规则以本地为准，这里只写本地没有的。

交付前按顺序跑这三步（命令里的路径相对 better-design 插件根目录；技能 addendum 里是绝对路径）。

## 1. 金鱼评审（fresh context）

目标：让一个没参与制作的人只看「规格 + 截图 + 引用材料」，挑没说清的假设、遗漏和风险；主代理修完后换一个 fresh context 复检。

    node skills/_shared/scripts/goldfish-review.mjs prepare <交付物> --spec <spec.md> [--shot <png>]... [--material <file>]...

- 规格写清：给谁、来干什么、约束、哪些是事实。
- HTML 会自动截 desktop 1440 / mobile 390 两张图；PPTX 先用 design render 出 PNG，再 --shot 传进来。
- 把 packet/PACKET.md 交给 subagent（或新会话）：只给这个路径，不要附聊天记录。
- 拿到评审 JSON 后：node skills/_shared/scripts/goldfish-review.mjs record <reviewDir> --file reviewer.json
  （退出码 2 = 还没过；1 = 格式/缺复检项）。
- 修完 → 再 prepare（自动进第 2 轮，包内带上一轮意见）→ 再找 fresh context 复检 → record。
- 最后 node skills/_shared/scripts/goldfish-review.mjs report <reviewDir>：把 report.md 的评审意见和复检结果给用户看（或贴原文）。
- 没有 subagent / 新会话能力时：如实说「未做 fresh-context 评审」，不要假装做过。

## 2. unslop 风格体检（只读）

    node skills/_shared/scripts/design-audit.mjs <page.html> [--json]

输出：每类问题的位置（文件:行）、为什么像 AI 模板、建议怎么改；最后给一个设计方向。
- 先给用户看，等用户确认方向后才改；没确认不动文件。
- 页面已经好就直说「不用大改」。
- 规则按中文页面调过：中文营销空话、拉字距的眉标、三列卡片墙、emoji 图标、紫蓝渐变、模糊 CTA、没出处的大数字等。

## 3. Hallmark 风格交付检查（并入无障碍 / 性能 / 安全）

先确认两件事，再跑：

    node skills/_shared/scripts/delivery-check.mjs <page.html> --goal "访客来干什么" --cta "主按钮文字或选择器" --save-baseline before.json
    # 改版后：
    node skills/_shared/scripts/delivery-check.mjs <page.html> --goal "..." --cta "..." --baseline before.json

- 9 个宽度（320–1440）横向溢出；主按钮在首屏、可见、不被遮、有去向（锚点存在 / 表单 / 按钮）。
- 对比度（≥4.5:1，大字 3:1）、键盘焦点（Tab 可达、有焦点指示）。
- 无障碍：lang、唯一 h1、标题层级、alt、label、可访问名称、重复 id、缩放、tabindex。
- 性能：HTML 体积、外部请求、阻塞脚本、图片尺寸、DOM 节点。
- 安全：内联事件、eval、javascript: 链接、http 表单、target=_blank 的 noopener、疑似密钥。
- 改版前后清单（标题 / 链接 / 表单 / 主要交互）：--save-baseline 后 --baseline，少一项即 FAIL。

## 从 Hallmark 并入的规则（只取需要、本地没有的）

1. 门禁分三级：Floor 硬性（必须修）/ Reflex 软性（改，或在交付说明里写明理由豁免）/ Finish 建议。
   design-audit 的 severity：hard = Floor，soft = Reflex；delivery-check 的 fail = 硬性，warn = 可豁免但要说明。
2. 按访客任务建页：先写清「访客来干什么」和主按钮；主按钮必须真能完成（--goal / --cta 必填）。
3. 改版保留内容与接线：改版前后快照对比，少一个就失败。
4. 不虚构数字、证言、logo：没有出处的数字要删或给出处（design-audit U9）。
5. 中文适配：不照搬英文的 eyebrow / tracked-caps 命名，但中文的「眉标小字 + 字距 + 全大写」同样是模板感；中文不要拉字距。

不并入：Hallmark 的 50 套主题、图库、genre 文件与长篇排版指南（与本地 24 套主题 / 6 套母版 / guizang 主题重复或不需要）。
