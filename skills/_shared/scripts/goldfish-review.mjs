#!/usr/bin/env node
// better-design · 金鱼评审（fresh-context reviewer）
// 用法：
//   node goldfish-review.mjs prepare <deliverable> --spec <spec.md|json> [--shot <png>]... [--material <file>]... [--out <dir>] [--round N] [--no-capture]
//   node goldfish-review.mjs record <reviewDir> --file <reviewer.json> [--round N]
//   node goldfish-review.mjs report <reviewDir>
//
// 评审包只含：规格、截图、引用材料（+ 待评审交付物路径）；不含聊天记录。
import { mkdir, readFile, writeFile, copyFile, readdir, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, extname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const TYPES = ['assumption', 'omission', 'risk'];
const STATUSES = ['fixed', 'open'];

function fail(msg, code = 1) { console.error('goldfish-review: ' + msg); process.exit(code); }

function parseArgs(argv) {
  const rest = []; const opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const v = argv[i + 1];
      if (v === undefined || v.startsWith('--')) { opt[key] = true; continue; }
      if (key === 'shot' || key === 'material') { (opt[key] ??= []).push(v); }
      else opt[key] = v;
      i++;
    } else rest.push(a);
  }
  return { rest, opt };
}

async function nextRound(dir) {
  let max = 0;
  try { for (const f of await readdir(dir)) { const m = f.match(/^round-(\d+)\.json$/); if (m) max = Math.max(max, Number(m[1])); } } catch {}
  return max + 1;
}

async function readRound(dir, n) {
  try { return JSON.parse(await readFile(join(dir, 'round-' + n + '.json'), 'utf8')); } catch { return null; }
}

function openIds(round) {
  if (!round) return [];
  const ids = new Set((round.findings || []).map((f) => f.id));
  for (const r of round.rechecks || []) if (r.status === 'open') ids.add(r.id);
  for (const r of round.rechecks || []) if (r.status === 'fixed') ids.delete(r.id);
  return [...ids];
}

function extractJson(text) {
  const a = text.indexOf('{'), b = text.lastIndexOf('}');
  if (a < 0 || b <= a) fail('评审文件里找不到 JSON 对象');
  try { return JSON.parse(text.slice(a, b + 1)); } catch (e) { fail('评审 JSON 解析失败: ' + e.message); }
}

async function captureShots(deliverable, shotsDir) {
  const { launchBrowser } = await import('./lib/browser.mjs');
  const browser = await launchBrowser();
  try {
    const page = await browser.newPage();
    const url = pathToFileURL(deliverable).href;
    await page.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
    await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    await page.evaluate(async () => { if (document.fonts && document.fonts.ready) await document.fonts.ready; }).catch(() => {});
    await page.screenshot({ path: join(shotsDir, 'desktop-1440.png'), fullPage: true });
    await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1 });
    await page.screenshot({ path: join(shotsDir, 'mobile-390.png'), fullPage: true });
    return ['shots/desktop-1440.png', 'shots/mobile-390.png'];
  } finally { await browser.close(); }
}

async function cmdPrepare(rest, opt) {
  if (!rest[0]) fail('prepare 需要 <deliverable>');
  const deliverable = resolve(rest[0]);
  if (!existsSync(deliverable)) fail('找不到交付物: ' + deliverable);
  if (!opt.spec || opt.spec === true) fail('prepare 需要 --spec <规格文件>');
  const specPath = resolve(String(opt.spec));
  if (!existsSync(specPath)) fail('找不到规格文件: ' + specPath);
  const out = resolve(String(opt.out || join(dirname(deliverable), '.better-design', 'review')));
  const packetDir = join(out, 'packet');
  const shotsDir = join(packetDir, 'shots');
  const materialsDir = join(packetDir, 'materials');
  await mkdir(shotsDir, { recursive: true });
  await mkdir(materialsDir, { recursive: true });

  const round = Number(opt.round || await nextRound(out));
  const specExt = extname(specPath).toLowerCase() === '.json' ? '.json' : '.md';
  const specName = 'spec' + specExt;
  await copyFile(specPath, join(packetDir, specName));
  let specText = await readFile(specPath, 'utf8');
  if (specExt === '.json') { try { specText = JSON.stringify(JSON.parse(specText), null, 2); } catch {} }
  if (specText.length > 20000) specText = specText.slice(0, 20000) + '\n…（截断，完整内容见 spec' + specExt + '）';

  let shotNames = [];
  if (Array.isArray(opt.shot) && opt.shot.length) {
    for (const s of opt.shot) {
      const p = resolve(String(s));
      if (!existsSync(p)) fail('找不到截图: ' + p);
      const name = basename(p);
      await copyFile(p, join(shotsDir, name));
      shotNames.push('shots/' + name);
    }
  } else if (!opt['no-capture'] && /\.html?$/i.test(deliverable)) {
    shotNames = await captureShots(deliverable, shotsDir);
  }

  const materialNames = [];
  for (const m of (Array.isArray(opt.material) ? opt.material : [])) {
    const p = resolve(String(m));
    if (!existsSync(p)) fail('找不到引用材料: ' + p);
    const st = await stat(p);
    if (st.isDirectory()) fail('--material 只接受文件（目录请打包）: ' + p);
    const name = basename(p);
    await copyFile(p, join(materialsDir, name));
    materialNames.push('materials/' + name);
  }

  const prev = round > 1 ? await readRound(out, round - 1) : null;
  const L = [];
  L.push('# 金鱼评审包（fresh context）');
  L.push('');
  L.push('你是独立的 fresh-context 评审人：只依据本包的材料，不知道作者和用户的聊天记录，也不假设作者原本的意图。');
  L.push('你的任务：找出没说清的假设、遗漏和风险。不要夸奖，不要重写作品，不要给笼统建议。');
  L.push('');
  L.push('## 待评审的交付物');
  L.push('`' + deliverable + '`');
  L.push('');
  L.push('## 规格（作者声明的意图、受众与约束）');
  L.push(specText.trim());
  L.push('');
  L.push('## 截图');
  if (shotNames.length) for (const s of shotNames) L.push('- ' + s);
  else L.push('（未提供截图）');
  L.push('');
  L.push('## 引用材料');
  if (materialNames.length) for (const m of materialNames) L.push('- ' + m);
  else L.push('（无）');
  L.push('');
  if (round > 1) {
    L.push('## 上一轮评审意见（复检用）');
    L.push('```json');
    L.push(JSON.stringify(prev || {}, null, 2));
    L.push('```');
    L.push('');
  }
  L.push('## 请只返回一个 JSON 对象');
  L.push('```json');
  L.push('{"verdict":"pass|fail","findings":[{"id":"F1","type":"assumption|omission|risk","text":"…","evidence":"…"}]}');
  L.push('```');
  L.push('');
  L.push('要求：');
  L.push('- 最多 8 条，按影响排序。每条写明具体位置（页面区块 / 截图 / 规格句子）和为什么是问题。');
  L.push('- type 只能是 assumption（没写清的前提）、omission（遗漏）、risk（风险）。');
  L.push('- 没有问题就返回 {"verdict":"pass","findings":[]}，不要硬凑。');
  if (round > 1) L.push('- 复检：对上一轮每一条 finding 给出 rechecks 项 {"id":"F1","status":"fixed|open","note":"…"}；还有 open 的，verdict 必须是 fail。可另加新 findings。');
  L.push('');
  await writeFile(join(packetDir, 'PACKET.md'), L.join('\n').split('`').join("`"), 'utf8');
  await writeFile(join(packetDir, 'manifest.json'), JSON.stringify({ deliverable, spec: specName, shots: shotNames, materials: materialNames, round, createdAt: new Date().toISOString() }, null, 2), 'utf8');

  console.log('评审包已生成: ' + join(packetDir, 'PACKET.md'));
  console.log('请把它交给 fresh-context 评审人（只读此包，不传聊天记录）；拿到 JSON 后运行：');
  console.log('  node goldfish-review.mjs record "' + out + '" --file <reviewer.json>');
}

async function cmdRecord(rest, opt) {
  if (!rest[0]) fail('record 需要 <reviewDir>');
  if (!opt.file || opt.file === true) fail('record 需要 --file <评审 JSON>');
  const dir = resolve(rest[0]);
  const round = Number(opt.round || await nextRound(dir));
  const raw = await readFile(resolve(String(opt.file)), 'utf8');
  const j = extractJson(raw);
  if (j.verdict !== 'pass' && j.verdict !== 'fail') fail('verdict 必须是 pass 或 fail');

  const findings = (j.findings || []).map((f, i) => {
    if (!f || !f.text) fail('findings[' + i + '] 缺少 text');
    const type = TYPES.includes(f.type) ? f.type : 'risk';
    return { id: String(f.id || ('F' + (i + 1))), type, text: String(f.text), ...(f.evidence ? { evidence: String(f.evidence) } : {}) };
  });
  const rechecks = (j.rechecks || []).map((r, i) => {
    if (!r || !r.id) fail('rechecks[' + i + '] 缺少 id');
    if (!STATUSES.includes(r.status)) fail('rechecks[' + i + '].status 必须是 fixed 或 open');
    return { id: String(r.id), status: r.status, note: String(r.note || '') };
  });

  const prev = round > 1 ? await readRound(dir, round - 1) : null;
  if (round > 1) {
    if (!prev) fail('找不到上一轮 round-' + (round - 1) + '.json');
    const need = openIds(prev);
    const seen = new Set(rechecks.map((r) => r.id));
    const missing = need.filter((id) => !seen.has(id));
    if (missing.length) fail('复检缺少对 ' + missing.join(', ') + ' 的结论（rechecks）');
  }
  const ids = new Set(findings.map((f) => f.id));
  if (ids.size !== findings.length) fail('findings 的 id 有重复');
  const open = [...findings.map((f) => f.id), ...rechecks.filter((r) => r.status === 'open').map((r) => r.id)];
  if (j.verdict === 'pass' && (findings.length || open.length)) fail('verdict=pass 但还有未关闭的 finding: ' + [...new Set(open)].join(', '));

  await writeFile(join(dir, 'round-' + round + '.json'), JSON.stringify({ verdict: j.verdict, findings, rechecks }, null, 2), 'utf8');
  const md = [];
  md.push(round === 1 ? '## 第 1 轮评审（fresh context）' : '## 第 ' + round + ' 轮复检（fresh context）');
  md.push('- 结论：' + j.verdict.toUpperCase());
  for (const f of findings) md.push('- ' + f.id + ' [' + f.type + '] ' + f.text + (f.evidence ? ' — 证据：' + f.evidence : ''));
  for (const r of rechecks) md.push('- ' + r.id + ' ' + r.status + (r.note ? ' — ' + r.note : ''));
  if (!findings.length && !rechecks.length) md.push('- （无 finding）');
  await writeFile(join(dir, 'round-' + round + '.md'), md.join('\n') + '\n', 'utf8');
  await writeReport(dir);
  console.log('已记录第 ' + round + ' 轮：' + j.verdict.toUpperCase() + (open.length ? '（还有 ' + open.length + ' 条未关闭）' : ''));
  console.log('报告：' + join(dir, 'report.md'));
  process.exitCode = (j.verdict === 'pass' && !open.length) ? 0 : 2;
}

async function writeReport(dir) {
  let manifest = null;
  try { manifest = JSON.parse(await readFile(join(dir, 'packet', 'manifest.json'), 'utf8')); } catch {}
  const rounds = [];
  for (let n = 1; n < 100; n++) { const r = await readRound(dir, n); if (!r) break; rounds.push([n, r]); }
  const L = ['# 金鱼评审报告', ''];
  if (manifest) {
    L.push('- 交付物：' + manifest.deliverable);
    L.push('- 规格：' + manifest.spec + '；截图：' + (manifest.shots || []).join(', ') + '；引用材料：' + ((manifest.materials || []).join(', ') || '无'));
  }
  L.push('- 轮次：' + rounds.length);
  L.push('');
  for (const [n, r] of rounds) {
    L.push('## ' + (n === 1 ? '第 1 轮评审意见' : '第 ' + n + ' 轮复检结果'));
    L.push('- 结论：' + r.verdict.toUpperCase());
    for (const f of r.findings || []) L.push('- ' + f.id + ' [' + f.type + '] ' + f.text + (f.evidence ? ' — 证据：' + f.evidence : ''));
    for (const c of r.rechecks || []) L.push('- ' + c.id + ' ' + c.status + (c.note ? ' — ' + c.note : ''));
    if (!(r.findings || []).length && !(r.rechecks || []).length) L.push('- （无 finding）');
    L.push('');
  }
  const last = rounds[rounds.length - 1]?.[1];
  const open = last ? openIds(last) : [];
  L.push('## 最终结果');
  L.push(last && last.verdict === 'pass' && !open.length ? '通过（共 ' + rounds.length + ' 轮）' : '未通过：' + (open.length ? '还有 ' + open.length + ' 条未关闭' : '尚无通过的评审记录'));
  L.push('');
  await writeFile(join(dir, 'report.md'), L.join('\n'), 'utf8');
}

async function cmdReport(rest) {
  const dir = resolve(rest[0] || '.');
  const p = join(dir, 'report.md');
  if (!existsSync(p)) fail('还没有 report.md：先运行 prepare 与 record');
  console.log(await readFile(p, 'utf8'));
}

const [cmd, ...argv] = process.argv.slice(2);
const { rest, opt } = parseArgs(argv);
if (cmd === 'prepare') await cmdPrepare(rest, opt);
else if (cmd === 'record') await cmdRecord(rest, opt);
else if (cmd === 'report') await cmdReport(rest);
else fail('用法：goldfish-review.mjs prepare <deliverable> --spec <spec> | record <reviewDir> --file <reviewer.json> | report <reviewDir>');
