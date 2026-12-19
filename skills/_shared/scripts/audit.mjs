#!/usr/bin/env node
// better-design · audit：技术质量检查（无障碍 / 性能 / 主题 / 响应式，P0–P3）
// 用法：
//   node audit.mjs <page.html> --goal "访客来干什么" --cta "主按钮文字或选择器"
//        [--widths 320,360,390,414,480,768,1024,1280,1440] [--json] [--out report.md]
//        [--baseline baseline.json] [--save-baseline baseline.json]
// 只读检查；不改页面。退出码 0 = 通过，1 = 有失败，2 = 用法错误。
import { existsSync, readFileSync, writeFileSync, statSync } from 'node:fs';
import { resolve, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { launchBrowser } from './lib/browser.mjs';

const DEFAULT_WIDTHS = [320, 360, 390, 414, 480, 768, 1024, 1280, 1440];
const argv = process.argv.slice(2);
const opt = {}; let fileArg = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') opt.json = true;
  else if (a === '--goal' || a === '--cta' || a === '--out' || a === '--widths' || a === '--baseline' || a === '--save-baseline') opt[a.slice(2)] = argv[++i];
  else if (!a.startsWith('--')) fileArg = a;
}
function die(msg) { console.error('audit: ' + msg); process.exit(2); }
if (!fileArg) die('用法：node audit.mjs <page.html> --goal "..." --cta "..."');
if (!opt.goal) die('需要 --goal：访客来这个页面要完成什么');
if (!opt.cta) die('需要 --cta：主按钮的文字或 CSS 选择器');
const abs = resolve(fileArg);
if (!existsSync(abs)) die('找不到文件: ' + abs);
const widths = opt.widths ? String(opt.widths).split(',').map((x) => Number(x.trim())).filter((n) => n > 0) : DEFAULT_WIDTHS;
if (widths.length < 8) die('至少需要 8 个宽度，现在只有 ' + widths.length + ' 个');
const html = readFileSync(abs, 'utf8');
const htmlBytes = statSync(abs).size;

const browser = await launchBrowser();
const page = await browser.newPage();
const requests = []; const pageErrors = [];
page.on('request', (r) => requests.push(r.url()));
page.on('pageerror', (e) => pageErrors.push(String(e.message || e)));
await page.setViewport({ width: 1280, height: 900, deviceScaleFactor: 1 });
await page.goto(pathToFileURL(abs).href, { waitUntil: 'load', timeout: 60000 });
await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; }).catch(() => {});

// ---------- per-width: overflow + CTA ----------
const widthResults = [];
for (const width of widths) {
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
  await new Promise((r) => setTimeout(r, 40));
  const r = await page.evaluate((cta) => {
    const de = document.documentElement;
    const iw = window.innerWidth, vh = window.innerHeight;
    const offenders = [];
    if (de.scrollWidth > iw + 1) {
      for (const el of document.querySelectorAll('body *')) {
        const b = el.getBoundingClientRect();
        if (b.width > 0 && (b.right > iw + 1 || b.left < -1)) {
          offenders.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 50), right: Math.round(b.right), left: Math.round(b.left) });
          if (offenders.length >= 8) break;
        }
      }
    }
    const overflow = { overflow: de.scrollWidth > iw + 1, scrollWidth: de.scrollWidth, innerWidth: iw, offenders };
    const isSelector = /^[#.\[]/.test(cta) || cta.includes('>');
    let el = null;
    if (isSelector) { try { el = document.querySelector(cta); } catch {} }
    if (!el) el = [...document.querySelectorAll('a, button, [role="button"], input[type="submit"], input[type="button"]')].find((e) => ((e.innerText || e.value || '').trim()).includes(cta)) || null;
    if (!el) return { overflow, cta: { found: false, cta } };
    const cs = getComputedStyle(el), b = el.getBoundingClientRect();
    const visible = b.width > 0 && b.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && parseFloat(cs.opacity) > 0;
    const inFirstScreen = visible && b.top >= 0 && b.bottom <= vh && b.left >= -1 && b.right <= iw + 1;
    let hit = null;
    if (visible) {
      const top = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
      hit = !!top && (el === top || el.contains(top) || top.contains(el));
    }
    const tag = el.tagName.toLowerCase();
    let action = 'unknown';
    if (tag === 'a') {
      const href = el.getAttribute('href') || '';
      if (!href || href === '#') action = 'none';
      else if (href.startsWith('#')) action = document.getElementById(href.slice(1)) ? 'anchor-ok' : 'anchor-missing';
      else if (/^javascript:/i.test(href)) action = 'javascript-url';
      else action = 'link';
    } else if (tag === 'button' || tag === 'input') {
      if (el.form || el.getAttribute('form')) action = 'form-submit';
      else if (el.hasAttribute('onclick') || (el.getAttribute('type') || '').toLowerCase() === 'button') action = 'button';
      else action = 'none';
    } else action = 'role-button';
    return {
      overflow,
      cta: {
        found: true, tag, text: (el.innerText || el.value || '').trim().slice(0, 80), visible, inFirstScreen, hit,
        action, href: el.getAttribute('href') || '',
        name: (el.getAttribute('aria-label') || el.innerText || el.value || '').trim().slice(0, 80),
        rect: { top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) },
      },
    };
  }, opt.cta);
  widthResults.push({ width, ...r });
}

// ---------- contrast (all widths; dedupe) ----------
async function contrastAt(width) {
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
  return page.evaluate(() => {
    const toRgb = (c) => { const m = /rgba?\(([^)]+)\)/.exec(c || ''); if (!m) return null; const p = m[1].split(',').map((s) => parseFloat(s)); return { r: p[0], g: p[1], b: p[2], a: p[3] === undefined ? 1 : p[3] }; };
    const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
    const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
    const blend = (c, bg) => ({ r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a), a: 1 });
    const failures = []; let checked = 0, unverified = 0;
    for (const el of document.querySelectorAll('body *')) {
      if (el.children.length > 0) continue;
      const text = (el.textContent || '').trim(); if (!text) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none' || parseFloat(cs.opacity) === 0) continue;
      const b = el.getBoundingClientRect(); if (b.width <= 1 || b.height <= 1) continue;
      const fg = toRgb(cs.color); if (!fg) continue;
      let e = el, bg = null, unknown = false;
      while (e) {
        const s = getComputedStyle(e);
        if (s.backgroundImage && s.backgroundImage !== 'none') { unknown = true; break; }
        const c = toRgb(s.backgroundColor);
        if (c && c.a > 0) { bg = c; break; }
        e = e.parentElement;
      }
      if (unknown) { unverified++; continue; }
      if (!bg) bg = { r: 255, g: 255, b: 255, a: 1 };
      const solidBg = bg.a < 1 ? blend(bg, { r: 255, g: 255, b: 255 }) : bg;
      const solidFg = fg.a < 1 ? blend(fg, solidBg) : fg;
      const fs = parseFloat(cs.fontSize) || 16, fw = parseInt(cs.fontWeight, 10) || 400;
      const large = fs >= 24 || (fs >= 18.66 && fw >= 700);
      const cr = ratio(solidFg, solidBg); const need = large ? 3 : 4.5;
      checked++;
      if (cr < need) failures.push({ tag: el.tagName.toLowerCase(), cls: String(el.className || '').slice(0, 40), text: text.slice(0, 40), ratio: Math.round(cr * 100) / 100, need, fontSize: fs, color: cs.color, bg: 'rgb(' + Math.round(solidBg.r) + ',' + Math.round(solidBg.g) + ',' + Math.round(solidBg.b) + ')' });
    }
    return { checked, unverified, failures: failures.slice(0, 20), failureCount: failures.length };
  });
}
const contrastRuns = [];
for (const w of [widths[0], widths[Math.floor(widths.length / 2)], widths[widths.length - 1]]) contrastRuns.push({ width: w, ...(await contrastAt(w)) });
const contrastFails = new Map();
for (const run of contrastRuns) for (const f of run.failures) { const k = f.tag + '|' + f.cls + '|' + f.text + '|' + f.ratio; if (!contrastFails.has(k)) contrastFails.set(k, { ...f, width: run.width }); }
const contrastUnverified = Math.max(...contrastRuns.map((r) => r.unverified));
const contrast = { ok: contrastFails.size === 0, failures: [...contrastFails.values()].slice(0, 15), checked: contrastRuns[0].checked, unverified: contrastUnverified, widthsChecked: contrastRuns.map((r) => r.width) };

// ---------- keyboard focus (first + last width) ----------
async function focusAt(width) {
  await page.setViewport({ width, height: 900, deviceScaleFactor: 1 });
  await page.evaluate(() => {
    const sel = 'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])';
    document.querySelectorAll(sel).forEach((el, i) => {
      el.setAttribute('data-bd-focus-idx', String(i));
      const s = getComputedStyle(el);
      el.__bdBefore = { outlineStyle: s.outlineStyle, outlineWidth: s.outlineWidth, boxShadow: s.boxShadow, backgroundColor: s.backgroundColor, borderColor: s.borderColor, textDecorationLine: s.textDecorationLine };
    });
    document.body.focus?.();
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  });
  const seq = [];
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => {
      const a = document.activeElement;
      if (!a || a === document.body) return { done: true };
      const idx = a.getAttribute('data-bd-focus-idx');
      if (idx === null) return { done: false, idx: null, tag: a.tagName.toLowerCase() };
      const s = getComputedStyle(a), b = a.__bdBefore || {};
      const changed = (s.outlineStyle !== b.outlineStyle) || (s.outlineWidth !== b.outlineWidth) || (s.boxShadow !== b.boxShadow) || (s.backgroundColor !== b.backgroundColor) || (s.borderColor !== b.borderColor) || (s.textDecorationLine !== b.textDecorationLine);
      const outline = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0;
      return { done: false, idx: Number(idx), tag: a.tagName.toLowerCase(), text: (a.innerText || a.value || '').trim().slice(0, 30), indicator: outline || changed, outline: s.outlineStyle + ' ' + s.outlineWidth };
    });
    if (info.done) break;
    if (info.idx === null) continue;
    if (seq.some((x) => x.idx === info.idx)) break;
    seq.push(info);
  }
  const total = await page.evaluate(() => document.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])').length);
  const noIndicator = seq.filter((x) => !x.indicator).map((x) => ({ tag: x.tag, text: x.text, outline: x.outline }));
  const reached = new Set(seq.map((x) => x.idx));
  return { width, total, reached: reached.size, noIndicator, skipped: total - reached.size, ok: noIndicator.length === 0 && reached.size >= Math.min(total, 1) };
}
const focusRuns = [await focusAt(widths[0]), await focusAt(widths[widths.length - 1])];
const focus = { ok: focusRuns.every((r) => r.ok), runs: focusRuns };

// ---------- a11y / performance / security / inventory ----------
const a11yData = await page.evaluate(() => {
  const issues = [];
  const push = (rule, detail) => issues.push({ rule, detail });
  if (!document.documentElement.lang) push('lang', '<html> 缺少 lang');
  const h1 = document.querySelectorAll('h1');
  if (h1.length !== 1) push('h1-count', 'h1 数量为 ' + h1.length + '（应为 1）');
  const hs = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]; let prev = 0;
  for (const h of hs) { const lv = Number(h.tagName[1]); if (prev && lv > prev + 1) push('heading-skip', h.tagName + ' 跳过级别：' + (h.textContent || '').trim().slice(0, 30)); prev = lv; }
  const imgs = [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt'));
  if (imgs.length) push('img-alt', imgs.length + ' 张图片缺少 alt');
  const unlabeled = [...document.querySelectorAll('input, select, textarea')].filter((el) => el.type !== 'hidden' && !(el.labels && el.labels.length) && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby') && !el.getAttribute('title'));
  if (unlabeled.length) push('label', unlabeled.length + ' 个表单控件没有 label');
  const unnamed = [...document.querySelectorAll('a[href], button')].filter((el) => !((el.getAttribute('aria-label') || el.innerText || '').trim()));
  if (unnamed.length) push('name', unnamed.length + ' 个链接/按钮没有可访问名称');
  const ids = {}; document.querySelectorAll('[id]').forEach((e) => { ids[e.id] = (ids[e.id] || 0) + 1; });
  for (const [k, v] of Object.entries(ids)) if (v > 1) push('dup-id', 'id 重复: ' + k + ' ×' + v);
  const vp = (document.querySelector('meta[name=viewport]') || {}).content || '';
  if (/user-scalable\s*=\s*no/i.test(vp) || /maximum-scale\s*=\s*1(?:\.0)?\b/i.test(vp)) push('zoom', 'viewport 禁止缩放: ' + vp);
  const posTab = [...document.querySelectorAll('[tabindex]')].filter((e) => Number(e.getAttribute('tabindex')) > 0);
  if (posTab.length) push('tabindex', posTab.length + ' 个元素 tabindex > 0');
  const iframes = [...document.querySelectorAll('iframe')].filter((f) => !f.getAttribute('title'));
  if (iframes.length) push('iframe-title', iframes.length + ' 个 iframe 缺少 title');
  return issues;
});

const perfData = await page.evaluate(() => {
  const imgs = [...document.querySelectorAll('img')];
  return {
    domNodes: document.querySelectorAll('*').length,
    scriptTags: document.querySelectorAll('script[src]').length,
    styleLinks: document.querySelectorAll('link[rel=stylesheet]').length,
    renderBlocking: document.querySelectorAll('head script[src]:not([async]):not([defer])').length,
    imagesNoDims: imgs.filter((i) => !i.getAttribute('width') || !i.getAttribute('height')).length,
    images: imgs.length,
  };
});
const external = [...new Set(requests.filter((u) => /^https?:/i.test(u)))];
const perfIssues = [];
if (htmlBytes > 5 * 1024 * 1024) perfIssues.push({ level: 'fail', rule: 'size', detail: 'HTML 超过 5MB：' + Math.round(htmlBytes / 1024) + 'KB' });
else if (htmlBytes > 1024 * 1024) perfIssues.push({ level: 'warn', rule: 'size', detail: 'HTML 超过 1MB：' + Math.round(htmlBytes / 1024) + 'KB' });
if (external.length > 30) perfIssues.push({ level: 'fail', rule: 'external', detail: '外部请求 ' + external.length + ' 个（>30）' });
if (perfData.renderBlocking > 0) perfIssues.push({ level: 'warn', rule: 'render-blocking', detail: perfData.renderBlocking + ' 个 head script 没有 async/defer' });
if (perfData.imagesNoDims > 0) perfIssues.push({ level: 'warn', rule: 'img-dims', detail: perfData.imagesNoDims + ' 张图片没有 width/height（会跳动）' });
if (perfData.domNodes > 1500) perfIssues.push({ level: 'warn', rule: 'dom', detail: 'DOM 节点 ' + perfData.domNodes + '（>1500）' });
const performance = { ok: !perfIssues.some((i) => i.level === 'fail'), issues: perfIssues, htmlBytes, externalRequests: external.length, externalOrigins: [...new Set(external.map((u) => { try { return new URL(u).origin; } catch { return u; } }))].slice(0, 10), ...perfData };

const secData = await page.evaluate(() => {
  let inlineHandlers = 0;
  for (const el of document.querySelectorAll('*')) for (const a of el.attributes) if (/^on/i.test(a.name)) inlineHandlers++;
  const inlineScripts = [...document.querySelectorAll('script:not([src])')].map((s) => s.textContent).join('\n');
  const blankNoRel = [...document.querySelectorAll('a[target="_blank"]')].filter((a) => !/noopener|noreferrer/i.test(a.rel || '')).length;
  return {
    inlineHandlers,
    evalLike: [/eval\s*\(/.test(inlineScripts), /new\s+Function\s*\(/.test(inlineScripts), /document\.write\s*\(/.test(inlineScripts)].filter(Boolean).length,
    blankNoRel,
    jsUrls: document.querySelectorAll('[href^="javascript:"], [src^="javascript:"]').length,
    insecureForms: document.querySelectorAll('form[action^="http://"]').length,
    externalLinks: document.querySelectorAll('a[href^="http"]').length,
  };
});
const secretHit = /(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----)/.exec(html);
const secIssues = [];
if (secretHit) secIssues.push({ level: 'fail', rule: 'secret', detail: '页面里疑似有密钥：' + secretHit[0].slice(0, 12) + '…' });
if (secData.evalLike) secIssues.push({ level: 'fail', rule: 'eval', detail: '内联脚本用了 eval / new Function / document.write' });
if (secData.jsUrls) secIssues.push({ level: 'fail', rule: 'javascript-url', detail: secData.jsUrls + ' 个 javascript: 链接' });
if (secData.insecureForms) secIssues.push({ level: 'fail', rule: 'http-form', detail: '表单 action 是 http://' });
if (secData.inlineHandlers) secIssues.push({ level: 'fail', rule: 'inline-handler', detail: secData.inlineHandlers + ' 个内联 on* 事件处理器（难做 CSP）' });
if (secData.blankNoRel) secIssues.push({ level: 'warn', rule: 'noopener', detail: secData.blankNoRel + ' 个 target=_blank 链接没有 rel=noopener' });
const security = { ok: !secIssues.some((i) => i.level === 'fail'), issues: secIssues, ...secData };

// ---------- theming ----------
const themeData = await page.evaluate(() => {
  const css = [...document.querySelectorAll('style')].map((s) => s.textContent).join('\n');
  const vars = new Set();
  for (const m of css.matchAll(/--([\w-]+)\s*:/g)) vars.add(m[1]);
  return { tokens: vars.size, darkQuery: /prefers-color-scheme\s*:\s*dark/i.test(css), colorScheme: /(?:^|[;{\s])color-scheme\s*:/i.test(css) || !!document.querySelector('meta[name="color-scheme"]') };
});
const themeIssues = [];
if (!themeData.tokens) themeIssues.push({ level: 'warn', rule: 'no-tokens', detail: '没有 CSS 变量（设计令牌）：颜色/间距散落在样式里' });
if (!themeData.darkQuery && !themeData.colorScheme) themeIssues.push({ level: 'warn', rule: 'dark-mode', detail: '未声明深色主题（prefers-color-scheme / color-scheme）' });
const theming = { ok: themeData.tokens > 0, ...themeData, issues: themeIssues };

const inventoryData = await page.evaluate(() => {
  const txt = (e) => (e.innerText || e.textContent || '').replace(/\s+/g, ' ').trim();
  return {
    title: document.title,
    headings: [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')].map((e) => e.tagName.toLowerCase() + ':' + txt(e)),
    links: [...document.querySelectorAll('a[href]')].map((e) => ({ text: txt(e), href: e.getAttribute('href') })),
    forms: [...document.querySelectorAll('form')].map((f) => ({ action: f.getAttribute('action') || '', method: (f.getAttribute('method') || 'get').toLowerCase(), fields: [...f.querySelectorAll('input,select,textarea,button')].map((x) => (x.name || x.id || '') + ':' + (x.type || x.tagName.toLowerCase())) })),
    interactions: [...document.querySelectorAll('button, input, select, textarea, details, summary, [onclick], [role="button"]')].map((e) => ({ tag: e.tagName.toLowerCase(), text: txt(e).slice(0, 60), type: e.getAttribute('type') || '' })),
  };
});
function flattenInv(inv) {
  const out = [];
  out.push('title: ' + inv.title);
  for (const h of inv.headings) out.push('heading: ' + h);
  for (const l of inv.links) out.push('link: ' + JSON.stringify(l));
  for (const f of inv.forms) out.push('form: ' + JSON.stringify(f));
  for (const i of inv.interactions) out.push('interaction: ' + JSON.stringify(i));
  return out;
}
const invItems = flattenInv(inventoryData);
let inventory = { ok: true, hasBaseline: false, missing: [], added: [], baselineCount: 0 };
if (opt.baseline) {
  const base = JSON.parse(readFileSync(resolve(opt.baseline), 'utf8'));
  const baseItems = base.items || flattenInv(base);
  const count = (arr) => { const m = new Map(); for (const x of arr) m.set(x, (m.get(x) || 0) + 1); return m; };
  const bc = count(baseItems), cc = count(invItems);
  const missing = []; const added = [];
  for (const [k, v] of bc) if ((cc.get(k) || 0) < v) missing.push(k);
  for (const [k, v] of cc) if ((bc.get(k) || 0) < v) added.push(k);
  inventory = { ok: missing.length === 0, hasBaseline: true, missing: missing.slice(0, 30), added: added.slice(0, 30), baselineCount: baseItems.length, currentCount: invItems.length };
}
if (opt['save-baseline']) writeFileSync(resolve(opt['save-baseline']), JSON.stringify({ createdAt: new Date().toISOString(), file: abs, items: invItems }, null, 2), 'utf8');
if (pageErrors.length) inventory.ok = inventory.ok && true;

// ---------- verdict ----------
const checks = {
  goal: { ok: opt.goal.trim().length >= 4, detail: opt.goal },
  overflow: { ok: widthResults.every((w) => !w.overflow.overflow), failures: widthResults.filter((w) => w.overflow.overflow).map((w) => ({ width: w.width, scrollWidth: w.overflow.scrollWidth, innerWidth: w.overflow.innerWidth, offenders: w.overflow.offenders })) },
  ctaFirstScreen: { ok: widthResults.every((w) => w.cta.found && w.cta.visible && w.cta.inFirstScreen && w.cta.hit && ['anchor-ok', 'link', 'form-submit', 'button', 'role-button'].includes(w.cta.action)), failures: widthResults.filter((w) => !(w.cta.found && w.cta.visible && w.cta.inFirstScreen && w.cta.hit && ['anchor-ok', 'link', 'form-submit', 'button', 'role-button'].includes(w.cta.action))).map((w) => ({ width: w.width, ...w.cta })) },
  contrast,
  focus,
  a11y: { ok: a11yData.length === 0, issues: a11yData },
  performance,
  security,
  inventory,
  theming,
};
const pass = Object.values(checks).every((c) => c.ok);

// ---------- findings: P0 (blocking) → P3 (polish) ----------
const findings = [];
const F = (priority, id, title, detail) => findings.push({ priority, id, title, detail });
if (!checks.goal.ok) F('P1', 'goal', '页面任务未声明', '需要 --goal：访客来这个页面要完成什么');
if (!checks.overflow.ok) F('P1', 'overflow', '横向溢出（' + checks.overflow.failures.length + ' 个宽度）', checks.overflow.failures.map((f) => f.width + 'px: scrollWidth ' + f.scrollWidth + ' > ' + f.innerWidth + '（' + f.offenders.slice(0, 3).map((o) => o.tag + '.' + o.cls).join('、') + '）').join('； '));
if (!checks.ctaFirstScreen.ok) {
  const ctaFound = widthResults.some((w) => w.cta.found);
  const badAction = widthResults.find((w) => w.cta.found && ['none', 'anchor-missing', 'javascript-url'].includes(w.cta.action));
  if (!ctaFound) F('P0', 'cta', '找不到主按钮', '在页面上找不到 --cta 指定的主按钮');
  else if (badAction) F('P0', 'cta-action', '主按钮没有可用去向', 'action=' + badAction.cta.action + ' href=' + (badAction.cta.href || '') + '：点了不会到任何地方');
  else F('P1', 'cta-first-screen', '主按钮不在首屏 / 被遮挡', checks.ctaFirstScreen.failures.slice(0, 5).map((f) => f.width + 'px: inFirstScreen=' + f.inFirstScreen + ' hit=' + f.hit).join('； '));
}
if (!contrast.ok) F('P1', 'contrast', '对比度不足（' + contrast.failures.length + ' 项）', contrast.failures.slice(0, 5).map((f) => f.tag + '.' + f.cls + ' 「' + f.text + '」 ' + f.ratio + ' < ' + f.need).join('； '));
if (!focus.ok) { const noInd = focus.runs.flatMap((r) => r.noIndicator.map((x) => r.width + 'px ' + x.tag + '「' + x.text + '」')); F('P1', 'focus', '键盘焦点不可见', noInd.slice(0, 5).join('； ') || 'Tab 无法到达全部可聚焦元素'); }
if (!checks.a11y.ok) {
  for (const i of a11yData) {
    const p1 = ['label', 'img-alt', 'name'].includes(i.rule) ? 'P1' : 'P2';
    F(p1, 'a11y-' + i.rule, '无障碍：' + i.rule, i.detail);
  }
}
for (const i of perfIssues) F(i.level === 'fail' ? 'P1' : 'P3', 'perf-' + i.rule, '性能：' + i.rule, i.detail);
for (const i of secIssues) F(i.level === 'fail' ? 'P1' : 'P3', 'security-' + i.rule, '安全：' + i.rule, i.detail);
if (!checks.inventory.ok) F('P1', 'inventory', '改版前后清单少了 ' + inventory.missing.length + ' 项', inventory.missing.slice(0, 5).join('； '));
if (!theming.ok) F('P2', 'theming-tokens', '没有 CSS 变量（设计令牌）', '把颜色/间距收敛成 :root 变量，改主题时不必满文件找');
if (!themeData.darkQuery && !themeData.colorScheme) F('P3', 'theming-dark', '未声明深色主题', '可加 prefers-color-scheme / color-scheme');
if (pageErrors.length) F('P1', 'pageerror', '页面加载有 JS 错误', pageErrors.slice(0, 3).join('； '));
const PRANK = { P0: 0, P1: 1, P2: 2, P3: 3 };
findings.sort((a, b) => PRANK[a.priority] - PRANK[b.priority]);

const result = { file: abs, goal: opt.goal, cta: opt.cta, widths, checks, findings, pass, pageErrors };

if (opt.json) console.log(JSON.stringify(result, null, 2));
else {
  const L = [];
  L.push('# Audit · ' + basename(abs));
  L.push('');
  L.push('- 页面任务（访客来干什么）：' + opt.goal);
  L.push('- 主按钮：' + opt.cta);
  L.push('- 宽度：' + widths.join(', ') + '（共 ' + widths.length + ' 个）');
  L.push('- 结果：' + (pass ? 'PASS' : 'FAIL'));
  L.push('');
  L.push('| 检查 | 结果 |');
  L.push('| --- | --- |');
  const label = { goal: '页面任务', overflow: '横向溢出', ctaFirstScreen: '主按钮在首屏且可点', contrast: '对比度', focus: '键盘焦点', a11y: '无障碍', performance: '性能', security: '安全', inventory: '改版前后清单', theming: '主题（设计令牌）' };
  for (const [k, c] of Object.entries(checks)) L.push('| ' + label[k] + ' | ' + (c.ok ? 'PASS' : 'FAIL') + ' |');
  L.push('');
  if (!findings.length) L.push('没有发现技术问题。');
  for (const p of ['P0', 'P1', 'P2', 'P3']) {
    const fsx = findings.filter((f) => f.priority === p);
    if (!fsx.length) continue;
    L.push('## ' + p);
    for (const f of fsx) L.push('- [' + f.id + '] ' + f.title + ' — ' + f.detail);
  }
  if (inventory.hasBaseline && inventory.ok) L.push('');
  if (inventory.hasBaseline && inventory.ok) L.push('改版前后清单：基线 ' + inventory.baselineCount + ' 项全部保留（新增 ' + inventory.added.length + ' 项）。');
  if (!inventory.hasBaseline) L.push('改版前后清单：未提供 --baseline（可用 --save-baseline 先存一份）。');
  L.push('');
  L.push('（只读检查，没有改动页面。修完再跑一遍 audit / critique。）');
  console.log(L.join('\n'));
  if (opt.out) writeFileSync(resolve(opt.out), L.join('\n') + '\n', 'utf8');
}
await browser.close();
process.exitCode = pass ? 0 : 1;
