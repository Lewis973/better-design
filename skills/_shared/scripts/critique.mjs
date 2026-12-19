#!/usr/bin/env node
// better-design · critique：设计质量评审（评分 + 修复优先级）
// 用法：node critique.mjs <page.html> [--json] [--out report.md]
// 只读：不改页面。规则来自 slop-rules.mjs（无 LLM）；评分是确定性的。
// 与 audit 的分工：critique 评设计质量/可用性；audit 查无障碍/性能/主题/响应式技术项。
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { basename, dirname, resolve } from 'node:path';
import { scanHtml, directionFor } from './slop-rules.mjs';

const argv = process.argv.slice(2);
const opt = {};
let fileArg = '';
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--json') opt.json = true;
  else if (a === '--out') opt.out = argv[++i];
  else if (!a.startsWith('--')) fileArg = a;
}
if (!fileArg) { console.error('用法：node critique.mjs <page.html> [--json] [--out report.md]'); process.exit(1); }
const abs = resolve(fileArg);
if (!existsSync(abs)) { console.error('找不到文件: ' + abs); process.exit(1); }
const html = readFileSync(abs, 'utf8');
const name = basename(abs);

const extra = [];
for (const m of html.matchAll(/<link[^>]+rel=["']?stylesheet["']?[^>]*>/gi)) {
  const href = (m[0].match(/href=["']([^"']+)["']/i) || [])[1];
  if (!href || /^https?:|^\/\//i.test(href)) continue;
  const p = resolve(dirname(abs), href);
  if (existsSync(p)) extra.push({ path: basename(p), lines: readFileSync(p, 'utf8').split(/\r?\n/) });
}

const raw = scanHtml(html, name, extra);
const P3 = new Set(['U10b', 'U10c', 'S7', 'U8c']);
const DIMENSIONS = [
  { key: 'restraint', label: '视觉克制', ids: ['U1', 'U1b', 'U2', 'U2b', 'U3', 'U3b', 'U4', 'U10c', 'S2', 'S7'] },
  { key: 'typography', label: '层级与排版', ids: ['U4', 'U8', 'U8b', 'U8c', 'U10', 'U10b', 'U10c', 'S3', 'S4', 'S5'] },
  { key: 'content', label: '内容与措辞', ids: ['U5', 'U7', 'U9'] },
  { key: 'usability', label: '可用性与行动', ids: ['U6', 'U7', 'U9', 'S1', 'S6', 'S8'] },
];
const findings = raw.map((f) => ({ ...f, priority: f.severity === 'hard' ? 'P1' : P3.has(f.id) ? 'P3' : 'P2' }));
const rank = { P1: 1, P2: 2, P3: 3 };
findings.sort((a, b) => (rank[a.priority] - rank[b.priority]) || (b.hits.length - a.hits.length) || a.id.localeCompare(b.id));

const dimensions = DIMENSIONS.map((d) => {
  let score = 4;
  for (const f of findings) if (d.ids.includes(f.id)) score -= f.severity === 'hard' ? 1.5 : 0.75;
  score = Math.max(0, Math.round(score * 10) / 10);
  return { key: d.key, label: d.label, score, max: 4 };
});
const total = Math.round((dimensions.reduce((s, d) => s + d.score, 0) / 16) * 100);
const band = total >= 90 ? '优秀' : total >= 75 ? '良好' : total >= 55 ? '可接受' : total >= 35 ? '较差' : '严重';
const direction = directionFor(raw);
const result = { file: abs, name, score: { total, max: 100, band, dimensions }, findings, direction,
  summary: findings.length ? '总分 ' + total + '/100（' + band + '），' + findings.length + ' 类问题' : '总分 100/100（优秀）· 不用大改' };

if (opt.json) console.log(JSON.stringify(result, null, 2));
else {
  const L = [];
  L.push('# Critique · ' + name);
  L.push('');
  L.push('**总分 ' + total + ' / 100 · ' + band + '**');
  L.push('');
  L.push('| 维度 | 分数 |');
  L.push('| --- | --- |');
  for (const d of dimensions) L.push('| ' + d.label + ' | ' + d.score + ' / 4 |');
  L.push('');
  if (!findings.length) {
    L.push('页面已经好，不用大改。');
  } else {
    L.push('## 修复优先级（先修 P1）');
    findings.forEach((f, i) => {
      L.push((i + 1) + '. ' + f.priority + ' [' + f.id + '] ' + f.title + '（' + f.hits.length + ' 处）');
      for (const h of f.hits.slice(0, 3)) L.push('   - ' + h.file + ':' + h.line + '  ' + h.text);
      L.push('   为什么：' + f.why);
      L.push('   怎么改：' + f.fix);
    });
    L.push('');
    L.push('## 一个设计方向');
    L.push(direction);
  }
  L.push('');
  L.push('（这是只读评审，没有改动任何文件。修完再跑一遍 critique / audit。）');
  const text = L.join('\n');
  console.log(text);
  if (opt.out) writeFileSync(resolve(opt.out), text + '\n', 'utf8');
}
