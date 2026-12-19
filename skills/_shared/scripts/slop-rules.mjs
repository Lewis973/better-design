// better-design · 确定性 slop 规则（无 LLM）
// 共享引擎：critique.mjs、slop-check.mjs、lib/slop-hook.js 都调用 scanHtml。
// 规则来源：unslop 风格体检（U*）+ impeccable 的 slop 规则思路（S*），中文页面适配。

export function hexToHue(hex) {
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
export function purpleBlue(line) {
  if (/(?:from|to|via)-(?:purple|indigo|blue|violet|cyan|pink|sky|fuchsia)/i.test(line)) return true;
  const hexes = line.match(/#[0-9a-fA-F]{3,6}\b/g) || [];
  return hexes.some((h) => { const c = hexToHue(h); return c && c.sat > 0.35 && c.hue >= 220 && c.hue <= 330; });
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr']);

/** 轻量 HTML 元素扫描（栈式）：给嵌套/标题层级这类规则提供父子关系与行号。 */
export function scanElements(html) {
  const lineStarts = [0];
  for (let i = 0; i < html.length; i++) if (html[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (pos) => {
    let lo = 0, hi = lineStarts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (lineStarts[mid] <= pos) lo = mid; else hi = mid - 1; }
    return lo + 1;
  };
  const nodes = [];
  const stack = [];
  const re = /<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g;
  let m;
  while ((m = re.exec(html))) {
    const closing = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (closing) {
      for (let i = stack.length - 1; i >= 0; i--) if (nodes[stack[i]].tag === tag) { stack.length = i; break; }
      continue;
    }
    if (tag === 'script' || tag === 'style') { // skip their content entirely
      const end = html.toLowerCase().indexOf('</' + tag, m.index + m[0].length);
      if (end > 0) { re.lastIndex = end; continue; }
    }
    const attrs = m[3] || '';
    const cls = (attrs.match(/class\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    const id = (attrs.match(/id\s*=\s*["']([^"']*)["']/i) || [])[1] || '';
    const selfClose = /\/\s*$/.test(attrs) || VOID.has(tag);
    const node = { tag, line: lineOf(m.index), classes: cls.split(/\s+/).filter(Boolean), id, parent: stack.length ? stack[stack.length - 1] : -1 };
    nodes.push(node);
    if (!selfClose) stack.push(nodes.length - 1);
  }
  return nodes;
}

/** 简单的 CSS 规则块（selector { decls }）扫描，带起始行号。 */
export function cssBlocks(lines) {
  const text = lines.join('\n');
  const blocks = [];
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m;
  while ((m = re.exec(text))) {
    const brace = text.indexOf('{', m.index);
    blocks.push({ selector: m[1].trim().split('\n').pop().trim(), decls: m[2], line: text.slice(0, brace).split('\n').length });
  }
  return blocks;
}

export function scanHtml(html, name, extra = []) {
  const lines = html.split(/\r?\n/);
  const findings = [];
  const hit = (line, text, file = name) => ({ file, line, text: String(text || '').trim().slice(0, 180) });
  const sources = [{ path: name, lines }, ...extra];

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
    for (const s of sources) {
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
    for (const s of sources) {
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
    for (const s of sources) {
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

  // ---- S*: 从 impeccable 的 slop 规则思路挑的高价值项 ----
  const nodes = scanElements(html);
  const blocks = cssBlocks(lines);

  // S1 卡片套卡片
  {
    const isCard = (n) => /\b(?:card|tile|panel|bento)\b/i.test(n.classes.join(' '));
    const hits = [];
    nodes.forEach((n, i) => {
      if (!isCard(n)) return;
      let p = n.parent;
      while (p >= 0) { if (isCard(nodes[p])) { hits.push(hit(n.line, lines[n.line - 1] || '')); break; } p = nodes[p].parent; }
    });
    if (hits.length) findings.push({ id: 'S1', title: '卡片套卡片', severity: 'soft', why: '卡片里再套卡片，层次噪杂、阴影叠阴影，是 AI 生成界面常见的堆叠感。', fix: '拍平：内层用分隔线、留白或小标题分组，不要再套一层卡片。', hits: hits.slice(0, 5) });
  }

  // S2 每个标题上方一个圆角方块图标
  {
    const hits = [];
    lines.forEach((l, i) => {
      if (/class=["'][^"']*\b(?:icon|ico|icon-tile|icon-box|icon-wrap|feature-icon|badge-icon|glyph)\b/i.test(l)) {
        const next = lines.slice(i + 1, i + 6).join('\n');
        if (/<h[1-6]\b/i.test(next)) hits.push(hit(i + 1, l));
      }
    });
    if (hits.length) findings.push({ id: 'S2', title: '标题上方叠圆角方块图标', severity: 'soft', why: '每个标题上方放一个小圆角方块图标，是 AI 功能卡片模板最典型的固定装饰。', fix: '删掉图标块，让标题自己说话；真要图标就放进标题同行、尺寸更小。', hits: hits.slice(0, 5) });
  }

  // S3 标题层级跳跃
  {
    const hs = nodes.filter((n) => /^h[1-6]$/.test(n.tag));
    let prev = 0; const hits = [];
    for (const h of hs) { const lv = Number(h.tag[1]); if (prev && lv > prev + 1) hits.push(hit(h.line, lines[h.line - 1] || '')); prev = lv; }
    if (hits.length) findings.push({ id: 'S3', title: '标题层级跳跃', severity: 'soft', why: 'h1 直接跳到 h3 之类会让屏幕阅读器与目录失去结构感，也说明层级是装饰出来的。', fix: '按 h1 → h2 → h3 顺序使用，不要跳级。', hits: hits.slice(0, 5) });
  }

  // S4 小于 12px 的正文
  {
    const hits = [];
    lines.forEach((l, i) => {
      const m = l.match(/font-size\s*:\s*(\d+(?:\.\d+)?)px/i);
      if (m && Number(m[1]) < 12) hits.push(hit(i + 1, l));
    });
    if (hits.length) findings.push({ id: 'S4', title: '小于 12px 的正文', severity: 'soft', why: '12px 以下的文字在高分屏上很难读，是模板为塞信息硬压字号的痕迹。', fix: '正文至少 14–16px；标签/注释不低于 12px。', hits: hits.slice(0, 5) });
  }

  // S5 被用烂的字体
  {
    const hits = [];
    lines.forEach((l, i) => {
      const m = l.match(/font-family\s*:\s*([^;}]+)/i);
      if (m && /\b(?:Inter|Roboto|Fraunces|Geist|Plus Jakarta Sans|Space Grotesk)\b/i.test(m[1])) hits.push(hit(i + 1, l));
    });
    if (hits.length) findings.push({ id: 'S5', title: '被用烂的字体（Inter / Roboto 等）', severity: 'soft', why: 'Inter、Roboto 等默认字体被用得太滥，读者一眼就觉得这是生成的默认稿。', fix: '换成系统字体栈或与品牌相符的字体（中文可用 system-ui / 思源 / 微软雅黑等）。', hits: hits.slice(0, 5) });
  }

  // S6 内边距过紧
  {
    const hits = [];
    for (const b of blocks) {
      if (!/(?:card|panel|tile|box|badge|chip|btn|button)/i.test(b.selector)) continue;
      const pm = b.decls.match(/padding\s*:\s*([^;}]+)/i);
      if (!pm) continue;
      const px = [...pm[1].matchAll(/(\d+(?:\.\d+)?)px/g)].map((x) => Number(x[1]));
      if (px.length && px.every((v) => v < 8)) hits.push(hit(b.line, b.selector + ' { padding: ' + pm[1].trim() + ' }'));
    }
    if (hits.length) findings.push({ id: 'S6', title: '内边距过紧', severity: 'soft', why: '文字离卡片边缘太近，看起来挤，也让点击区域变小。', fix: '卡片内边距至少 16–24px；紧凑的标签也要 ≥ 8px。', hits: hits.slice(0, 5) });
  }

  // S7 弹跳/回弹缓动
  {
    const hits = [];
    lines.forEach((l, i) => {
      if (/cubic-bezier\s*\(/i.test(l)) {
        const m = l.match(/cubic-bezier\s*\(\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*,\s*([-\d.]+)\s*\)/i);
        if (m) { const y1 = Number(m[2]), y2 = Number(m[4]); if (y1 > 1 || y2 > 1 || y1 < 0 || y2 < 0) hits.push(hit(i + 1, l)); }
      } else if (/\b(?:bounce|elastic)\b/i.test(l) && /(?:animation|transition)/i.test(l)) hits.push(hit(i + 1, l));
    });
    if (hits.length) findings.push({ id: 'S7', title: '弹跳 / 回弹缓动', severity: 'soft', why: '回弹缓动显得过时又廉价；真实物体是平滑减速的。', fix: '用 ease-out 一类的平滑减速，例如 cubic-bezier(.2,.8,.2,1)。', hits: hits.slice(0, 5) });
  }

  // S8 灰字压在彩色背景
  {
    const hits = [];
    for (const b of blocks) {
      const cm = b.decls.match(/(?:^|[;\s])color\s*:\s*(#[0-9a-fA-F]{3,6})\b/);
      const bm = b.decls.match(/background(?:-color)?\s*:\s*(#[0-9a-fA-F]{3,6})\b/);
      if (!cm || !bm) continue;
      const fg = hexToHue(cm[1]), bg = hexToHue(bm[1]);
      if (fg && bg && fg.sat < 0.15 && bg.sat > 0.25) hits.push(hit(b.line, b.selector + ' { color: ' + cm[1] + '; background: ' + bm[1] + ' }'));
    }
    if (hits.length) findings.push({ id: 'S8', title: '灰字压在彩色背景', severity: 'soft', why: '灰字在彩色底上会发灰发脏，对比度也往往不够。', fix: '用背景色的更深一档，或近白字；不要用中性灰。', hits: hits.slice(0, 5) });
  }

  return findings;
}

export function directionFor(findings) {
  const ids = new Set(findings.map((f) => f.id));
  if (!findings.length) return '不用大改：页面没有明显的 AI 模板痕迹，保持当前方向。';
  if (ids.has('U1') || ids.has('U1b') || ids.has('U2') || ids.has('U2b')) return '纸感编辑风：去掉渐变与光晕，只留一个强调色，用字号、字重与留白建立层级。';
  if (ids.has('U3') || ids.has('U4') || ids.has('U6')) return '编辑式排版：取消三列卡片墙与眉标小字，改成一栏叙事 + 细分隔线，让标题自己说话。';
  if (ids.has('U5')) return '事实优先：每个小节用一句可验证的结论做标题，删掉口号词。';
  if (ids.has('U7') || ids.has('U8') || ids.has('U9')) return '中文阅读优先：正文 16–18px、行高 1.7、行宽 32–40 字，CTA 写成具体动作，数字给出处。';
  return '小幅收口：保留当前方向，只修下面列出的几处问题。';
}
