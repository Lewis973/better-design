#!/usr/bin/env node
// better-design · 只读风格体检（unslop 规则，中文页面适配）
// 用法：node design-audit.mjs <page.html> [--json] [--out report.md]
// 只读：不修改目标 HTML；只打印结果（或把报告写到 --out）。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opt = {};
let fileArg = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') opt.json = true;
  else if (a === '--out') opt.out = argv[++i];
  else if (!a.startsWith('--')) fileArg = a;
}
if (!fileArg) { console.error('用法：node design-audit.mjs <page.html> [--json] [--out report.md]'); process.exit(1); }
const abs = resolve(fileArg);
if (!existsSync(abs)) { console.error('找不到文件: ' + abs); process.exit(1); }
const html = readFileSync(abs, 'utf8');
const lines = html.split(/\r?\n/);
const name = basename(abs);

// 本地外链 CSS 也读（不抓网络）
const extra = [];
for (const m of html.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi)) {
  const href = (m[0].match(/href=["']([^"']+)["']/i) || [])[1];
  if (!href || /^https?:|^\/\//i.test(href)) continue;
  const p = resolve(dirname(abs), href);
  if (existsSync(p)) extra.push({ path: basename(p), lines: readFileSync(p, 'utf8').split(/\r?\n/) });
}

const findings = [];
const hit = (line, text, file = name) => ({ file, line, text: String(text || '').trim().slice(0, 180) });

function hexToHue(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (h.length !== 6) return null;
  const r = parseInt(h.slice(0, 2), 16) / 255, g = parseInt(h.slice(2, 4), 16) / 255, b = parseInt(h.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (d < 0.08) return { hue: 0, sat: 0 };
  let hue = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  hue = Math.round(hue * 60); if (hue < 0) hue += 360;
  return { hue, sat: d / mx };
}
function purpleBlue(line) {
  if (/(?:from|to|via)-(?:purple|indigo|blue|violet|cyan|pink|sky|fuchsia)/i.test(line)) return true;
  const hexes = line.match(/#[0-9a-fA-F]{3,6}\b/g) || [];
  return hexes.some((h) => { const c = hexToHue(h); return c && c.sat > 0.35 && c.hue >= 220 && c.hue <= 330; });
}

// U1 紫蓝渐变 / 渐变文字
{
  const hits = [];
  lines.forEach((l, i) => { if (/gradient\s*\(/i.test(l) && !/background-clip\s*:\s*text/i.test(l) && purpleBlue(l)) hits.push(hit(i + 1, l)); });
  if (hits.length) findings.push({ id: 'U1', title: '紫蓝渐变', severity: 'hard', why: '紫蓝渐变是最典型的 AI 模板签名，换哪个产品都能套；它让页面看起来像模板而不是为内容设计的。', fix: '去掉渐变，只留一个强调色（纯色），用字号、字重与留白建立层级。', hits: hits.slice(0, 8) });
  const gh = [];
  lines.forEach((l, i) => { if (/background-clip\s*:\s*text/i.test(l)) gh.push(hit(i + 1, l)); });
  if (gh.length) findings.push({ id: 'U1b', title: '渐变文字', severity: 'hard', why: '渐变字 + 大字标题是 AI 落地页的高频套路，正文可读性也差。', fix: '用纯色字 + 字重/字号建立层级。', hits: gh.slice(0, 5) });
}

// U2 玻璃拟态 / 彩色光晕
{
  const glass = [], glow = [];
  for (const s of [{ path: name, lines }, ...extra]) {
    s.lines.forEach((l, i) => {
      if (/backdrop-filter\s*:/i.test(l)) glass.push(hit(i + 1, l, s.path));
      if (/box-shadow\s*:/i.test(l) && /\b0(?:px)?\s+0(?:px)?\s+\d{2,}(?:px)?/.test(l)) glow.push(hit(i + 1, l, s.path));
    });
  }
  if (glass.length) findings.push({ id: 'U2', title: '玻璃拟态', severity: 'soft', why: '毛玻璃卡片在 AI 模板里泛滥，透出来的背景还会降低文字对比度。', fix: '改回实色卡片/分隔线，靠留白与对齐分层。', hits: glass.slice(0, 5) });
  if (glow.length) findings.push({ id: 'U2b', title: '彩色光晕阴影', severity: 'soft', why: '大范围发光阴影是模板感来源之一，且没有信息价值。', fix: '去掉发光；需要层次时用 1px 边框或浅色底。', hits: glow.slice(0, 5) });
}

// U3 卡片墙 + emoji 图标
{
  const cardLines = [];
  lines.forEach((l, i) => { if (/class=["'][^"']*\b(?:card|tile|feature|bento)\b[^"']*["']/i.test(l)) cardLines.push(hit(i + 1, l)); });
  if (cardLines.length >= 3) findings.push({ id: 'U3', title: '卡片墙（' + cardLines.length + ' 个卡片）', severity: 'soft', why: '三列等宽圆角卡片、每张都是图标+标题+一句话，是 AI 页面的标准骨架。', fix: '取消卡片墙，改成一栏叙事或两栏对照；必须保留卡片时去掉重复图标和阴影。', hits: cardLines.slice(0, 6) });
  const emo = [];
  lines.forEach((l, i) => { if (/\p{Extended_Pictographic}/u.test(l)) emo.push(hit(i + 1, l)); });
  if (emo.length) findings.push({ id: 'U3b', title: 'emoji 当图标', severity: 'soft', why: '用 emoji 当图标是 AI 生成页的常见替代品，跨平台渲染也不一致。', fix: '删掉 emoji；需要图标就用一个简洁的 SVG 或不用。', hits: emo.slice(0, 6) });
}

// U4 眉标小字 / 大写字母间距
{
  const hits = [];
  for (const s of [{ path: name, lines }, ...extra]) {
    s.lines.forEach((l, i) => {
      if (/letter-spacing\s*:\s*(?:0\.(?:0[8-9]|[1-9]\d?)|[1-9]\d*)em/i.test(l) || /text-transform\s*:\s*uppercase/i.test(l) || /class=["'][^"']*\b(?:eyebrow|kicker|overline)\b/i.test(l)) hits.push(hit(i + 1, l, s.path));
    });
  }
  if (hits.length) findings.push({ id: 'U4', title: '眉标 / 大写字母间距', severity: 'soft', why: '标题上方的全大写小字、拉开的字距（中文也加字距）是模板页的固定装饰。', fix: '删掉眉标；小标签用正文字体、正常字距。中文不要拉字距。', hits: hits.slice(0, 8) });
}

// U5 空泛营销词
{
  const words = ['赋能', '引领', '一站式', '无缝', '极速', '全新', '未来已来', '解锁', '重塑', '智享', '焕新', '颠覆', '极致', '卓越', '无限可能', '开启新篇章', '助力', '全方位', '闭环', '抓手', '势能', '数智化', '降本增效', '提质增效'];
  const re = new RegExp(words.join('|'), 'g');
  const all = html.match(re) || [];
  if (all.length >= 2) {
    const hits = [];
    lines.forEach((l, i) => { if (re.test(l)) { re.lastIndex = 0; hits.push(hit(i + 1, l)); } });
    findings.push({ id: 'U5', title: '空泛营销词', severity: 'hard', why: '全文 ' + all.length + ' 次。' + '「赋能 / 一站式 / 引领」这类词可以放在任何产品上，读者看不出这页到底说了什么。', fix: '换成具体的人、事、数字或动作；每个小节用一句可验证的结论做标题。', hits: hits.slice(0, 8) });
  }
}

// U6 居中 hero + 双按钮
{
  const hits = [];
  lines.forEach((l, i) => {
    if (/class=["'][^"']*\bhero\b/i.test(l)) {
      const chunk = lines.slice(i, i + 60).join('\n');
      const btns = (chunk.match(/<(?:a|button)\b/gi) || []).length;
      if (btns >= 2) hits.push(hit(i + 1, l + ' → 该 hero 内有 ' + btns + ' 个按钮/链接'));
    }
  });
  if (hits.length) findings.push({ id: 'U6', title: 'hero 双按钮', severity: 'soft', why: '居中大标题 + 一句副标题 + 两个并排按钮，是最常见的 AI 首屏模板。', fix: '只留一个真正的主按钮；第二个降级为文字链接或删掉。', hits: hits.slice(0, 4) });
}

// U7 模糊 CTA
{
  const re = /了解更多|立即体验|点击查看|开始使用|立即开始|立即行动|查看详情|探索更多/g;
  const hits = [];
  lines.forEach((l, i) => { if (re.test(l)) { re.lastIndex = 0; hits.push(hit(i + 1, l)); } });
  if (hits.length) findings.push({ id: 'U7', title: '模糊 CTA', severity: 'soft', why: '「了解更多 / 立即体验」没有说清点了会发生什么，访客不知道这是不是他要的动作。', fix: '改成具体动作：预约演示、查看价目、下载报价单。', hits: hits.slice(0, 6) });
}

// U8 中文排版 / 可读性
{
  const hits = [];
  let sel = '';
  lines.forEach((l, i) => {
    const brace = l.indexOf('{');
    if (brace >= 0) sel = l.slice(0, brace).trim();
    const heading = /(^|[\s,>])(?:h[1-4]|\.display|\.title)(?:\s|,|$)/i.test(sel);
    if ((!heading && /line-height\s*:\s*(?:1(?:\.[0-3]\d*)?|0\.\d+)\s*[;}]/i.test(l)) || /text-align\s*:\s*justify/i.test(l)) hits.push(hit(i + 1, l));
    if (brace >= 0 && l.indexOf('}', brace) >= 0) sel = '';
  });
  if (hits.length) findings.push({ id: 'U8', title: '中文行高 / 两端对齐', severity: 'soft', why: '中文行高低于 1.4 或两端对齐会产生难看的字间距和「方块感」。', fix: '正文 line-height 1.6–1.8，左对齐，行宽 32–40 个汉字。', hits: hits.slice(0, 6) });
  const langMissing = !/<html[^>]*\blang=/i.test(html);
  const pure = [];
  lines.forEach((l, i) => { if (/#(?:000000|000|ffffff|fff)\b/i.test(l)) pure.push(hit(i + 1, l)); });
  if (langMissing) findings.push({ id: 'U8b', title: '缺少 html lang', severity: 'soft', why: '没有 lang，屏幕阅读器和中文断行都拿不到语言信息。', fix: '给 <html> 加 lang="zh-CN"。', hits: [hit(1, lines[0] || '')] });
  if (pure.length) findings.push({ id: 'U8c', title: '纯黑纯白', severity: 'soft', why: '纯 #000 / #fff 对比生硬，也不像经过设计决定的颜色。', fix: '向品牌色/暖灰偏一点（如 #1a1a18 / #faf9f5）。', hits: pure.slice(0, 5) });
}

// U9 没出处的大数字
{
  const hits = [];
  lines.forEach((l, i) => {
    if (/class=["'][^"']*\b(?:stat|statistic|metric|kpi|number)\b/i.test(l) && /\d/.test(l)) {
      const around = lines.slice(Math.max(0, i - 4), i + 5).join(' ');
      if (!/来源|source|数据|data\b/i.test(around)) hits.push(hit(i + 1, l));
    }
  });
  if (hits.length) findings.push({ id: 'U9', title: '大数字没有出处', severity: 'soft', why: '没有出处的数字（99%、10x、5000+）看起来像编的，读者无法核对。', fix: '给出来源与年份；没有真实数据就删掉数字，改成文字。', hits: hits.slice(0, 5) });
}

// U10 动效 / 焦点
{
  const outlineNone = [], noReduce = [];
  const hasFocusVisible = /:focus-visible/i.test(html);
  for (const s of [{ path: name, lines }, ...extra]) {
    s.lines.forEach((l, i) => { if (/outline\s*:\s*(?:none|0)\b/i.test(l) && !hasFocusVisible) outlineNone.push(hit(i + 1, l, s.path)); });
  }
  const hasMotion = /(?:animation|transition)\s*:/i.test(html);
  const hasReduce = /prefers-reduced-motion/i.test(html);
  if (hasMotion && !hasReduce) noReduce.push(hit(1, '有 animation/transition，但没有 prefers-reduced-motion'));
  if (outlineNone.length) findings.push({ id: 'U10', title: 'outline: none 且没有 focus-visible', severity: 'hard', why: '键盘用户看不到焦点在哪，这是可访问性硬伤。', fix: '保留 :focus-visible 的清晰轮廓，不要直接 outline: none。', hits: outlineNone.slice(0, 5) });
  if (noReduce.length) findings.push({ id: 'U10b', title: '动效没有 reduced-motion 回退', severity: 'soft', why: '晕动症用户无法关掉动效。', fix: '加 @media (prefers-reduced-motion: reduce) 把动效关掉。', hits: noReduce });
  const transAll = [];
  lines.forEach((l, i) => { if (/transition\s*:\s*all\b/i.test(l)) transAll.push(hit(i + 1, l)); });
  if (transAll.length) findings.push({ id: 'U10c', title: 'transition: all', severity: 'soft', why: '会连带动画不该动的属性，既慢又不可控。', fix: '只写要变的属性，例如 transition: opacity .2s。', hits: transAll.slice(0, 5) });
}

const ids = new Set(findings.map((f) => f.id));
let direction;
if (!findings.length) direction = '不用大改：页面没有明显的 AI 模板痕迹，保持当前方向。';
else if (ids.has('U1') || ids.has('U1b') || ids.has('U2') || ids.has('U2b')) direction = '纸感编辑风：去掉渐变与光晕，只留一个强调色，用字号、字重与留白建立层级。';
else if (ids.has('U3') || ids.has('U4') || ids.has('U6')) direction = '编辑式排版：取消三列卡片墙与眉标小字，改成一栏叙事 + 细分隔线，让标题自己说话。';
else if (ids.has('U5')) direction = '事实优先：每个小节用一句可验证的结论做标题，删掉口号词。';
else if (ids.has('U7') || ids.has('U8') || ids.has('U9')) direction = '中文阅读优先：正文 16–18px、行高 1.7、行宽 32–40 字，CTA 写成具体动作，数字给出处。';
else direction = '小幅收口：保留当前方向，只修下面列出的几处问题。';

const hardCount = findings.filter((f) => f.severity === 'hard').length;
const result = { file: abs, findings, direction, summary: findings.length ? '发现 ' + findings.length + ' 类问题（' + hardCount + ' 类硬伤）' : '不用大改' };

if (opt.json) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const L = [];
  L.push('# 设计体检（只读）· ' + name);
  L.push('');
  if (!findings.length) {
    L.push('## 结论');
    L.push('页面已经好，不用大改。');
  } else {
    L.push('## 具体问题');
    findings.forEach((f, i) => {
      L.push((i + 1) + '. [' + f.id + '] ' + f.title + '（' + f.hits.length + ' 处）');
      for (const h of f.hits) L.push('   - ' + h.file + ':' + h.line + '  ' + h.text);
      L.push('   为什么像 AI 模板：' + f.why);
      L.push('   建议：' + f.fix);
    });
    L.push('');
    L.push('## 一个设计方向');
    L.push(direction);
  }
  L.push('');
  L.push('（这是只读体检，没有改动任何文件。确认方向后再改。）');
  const text = L.join('\n');
  console.log(text);
  if (opt.out) writeFileSync(resolve(opt.out), text + '\n', 'utf8');
}
