import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const script = fileURLToPath(new URL('../scripts/design-audit.mjs', import.meta.url));
const fixture = (n) => fileURLToPath(new URL('./fixtures/' + n, import.meta.url));
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8' });
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex');

test('design audit: clean page says 不用大改 and stays read-only', () => {
  const f = fixture('page-good.html');
  const before = sha(f); const mtime = statSync(f).mtimeMs;
  const r = run(f);
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /不用大改/);
  assert.equal(sha(f), before);
  assert.equal(statSync(f).mtimeMs, mtime);
  const j = JSON.parse(run(f, '--json').stdout);
  assert.equal(j.findings.length, 0);
  assert.match(j.direction, /不用大改/);
});

test('design audit: bad page reports located problems, reasons, fixes and one direction', () => {
  const f = fixture('page-bad.html');
  const before = sha(f);
  const j = JSON.parse(run(f, '--json').stdout);
  const ids = new Set(j.findings.map((x) => x.id));
  for (const id of ['U1', 'U3', 'U5', 'U10']) assert.ok(ids.has(id), 'missing ' + id);
  for (const x of j.findings) {
    assert.ok(x.why && x.fix, x.id + ' needs why + fix');
    assert.ok(x.hits.length > 0, x.id + ' needs located hits');
    assert.ok(x.hits.every((h) => Number.isInteger(h.line) && h.line > 0 && h.file));
  }
  assert.ok(j.direction && j.direction.length > 4);
  assert.equal(sha(f), before, 'audit must not modify the page');
  const out = join(mkdtempSync(join(tmpdir(), 'bd-audit-')), 'report.md');
  const r = run(f, '--out', out);
  assert.equal(r.status, 0);
  assert.match(readFileSync(out, 'utf8'), /为什么像 AI 模板/);
  assert.equal(sha(f), before);
});
