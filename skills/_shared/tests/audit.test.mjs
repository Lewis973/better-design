import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const script = fileURLToPath(new URL('../scripts/audit.mjs', import.meta.url));
const fixture = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const runJson = (...args) => {
  const r = spawnSync(process.execPath, [script, ...args, '--json'], { encoding: 'utf8', maxBuffer: 30e6, timeout: 240000 });
  let j; try { j = JSON.parse(r.stdout); } catch { throw new Error('bad json: ' + r.stdout.slice(0, 300) + ' / ' + r.stderr.slice(0, 300)); }
  return { status: r.status, json: j, stderr: r.stderr };
};
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

test('audit: clean page passes at 9 widths and stays read-only', () => {
  const f = fixture('page-good.html'); const before = sha(f); const mtime = statSync(f).mtimeMs;
  const { status, json } = runJson(f, '--goal', '访客来预约演示', '--cta', '预约演示');
  assert.equal(status, 0, JSON.stringify(json.checks).slice(0, 1500));
  assert.equal(json.pass, true);
  assert.ok(json.widths.length >= 8, 'need >= 8 widths');
  for (const k of ['overflow', 'ctaFirstScreen', 'contrast', 'focus', 'a11y', 'performance', 'security']) assert.equal(json.checks[k].ok, true, k + ' should pass');
  assert.ok(json.checks.theming.ok);
  assert.ok(!json.findings.some((f) => f.priority === 'P0' || f.priority === 'P1'));
  assert.equal(sha(f), before); assert.equal(statSync(f).mtimeMs, mtime);
});

test('audit: bad page fails overflow, CTA first screen, contrast, focus, a11y, security with P0-P3', () => {
  const f = fixture('page-bad.html'); const before = sha(f);
  const { status, json } = runJson(f, '--goal', '访客了解 AI 周报', '--cta', '立即体验');
  assert.equal(status, 1);
  assert.equal(json.pass, false);
  assert.equal(json.checks.overflow.ok, false);
  assert.ok(json.checks.overflow.failures.length >= 5);
  assert.ok(json.checks.overflow.failures.some((x) => x.width === 320));
  assert.equal(json.checks.ctaFirstScreen.ok, false);
  assert.ok(json.checks.ctaFirstScreen.failures.every((x) => x.inFirstScreen === false));
  assert.equal(json.checks.contrast.ok, false);
  assert.ok(json.checks.contrast.failures.some((x) => /对比度很低/.test(x.text)));
  assert.equal(json.checks.focus.ok, false);
  assert.ok(json.checks.focus.runs.some((r) => r.noIndicator.some((x) => x.text === '了解更多')));
  assert.equal(json.checks.a11y.ok, false);
  const rules = new Set(json.checks.a11y.issues.map((i) => i.rule));
  for (const r of ['lang', 'img-alt', 'label', 'heading-skip']) assert.ok(rules.has(r), 'missing a11y ' + r);
  assert.equal(json.checks.security.ok, false);
  const prios = new Set(json.findings.map((f) => f.priority));
  for (const p of ['P0', 'P1', 'P2', 'P3']) assert.ok(prios.has(p), 'missing priority ' + p);
  assert.ok(json.findings.some((f) => f.id === 'cta-action' && f.priority === 'P0'));
  assert.ok(json.findings.some((f) => f.id === 'overflow' && f.priority === 'P1'));
  assert.ok(json.findings.some((f) => f.id === 'a11y-lang' && f.priority === 'P2'));
  const order = json.findings.map((f) => Number(f.priority[1]));
  assert.deepEqual(order, [...order].sort((x, y) => x - y));
  assert.equal(json.checks.theming.ok, false);
  assert.equal(sha(f), before);
});

test('audit: baseline comparison fails when a link disappears', () => {
  const good = fixture('page-good.html');
  const basePath = join(mkdtempSync(join(tmpdir(), 'bd-base-')), 'baseline.json');
  const a = runJson(good, '--goal', '访客来预约演示', '--cta', '预约演示', '--save-baseline', basePath);
  assert.equal(a.status, 0);
  const b = runJson(fixture('page-good-after.html'), '--goal', '访客来预约演示', '--cta', '预约演示', '--baseline', basePath);
  assert.equal(b.status, 1);
  assert.equal(b.json.checks.inventory.ok, false);
  assert.ok(b.json.checks.inventory.missing.some((m) => /预约演示/.test(m)));
});

test('audit: markdown shows P0/P1 sections; fewer than 8 widths is rejected', () => {
  const r = spawnSync(process.execPath, [script, fixture('page-bad.html'), '--goal', '访客了解 AI 周报', '--cta', '立即体验'], { encoding: 'utf8' });
  assert.match(r.stdout, /# Audit/);
  assert.match(r.stdout, /## P0/);
  assert.match(r.stdout, /## P1/);
  const w = spawnSync(process.execPath, [script, fixture('page-good.html'), '--goal', 'x', '--cta', '预约演示', '--widths', '390,1280'], { encoding: 'utf8' });
  assert.equal(w.status, 2);
  assert.match(w.stderr, /至少需要 8 个宽度/);
});
