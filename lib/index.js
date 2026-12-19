// better-design · Host 半边
// 1) 注册 6 个技能（dsh-ppt + 歸藏四个 + 语气档案），旧工具名在正文里改写为新工具
// 2) 注册 2 个统一工具：design(action 分派 13 个 PPT 能力) 与 design_library(作品库 + 语气档案)
// 3) 路由 /better-design/ 提供轻量页面；/better-design/api/* 提供目录与作品库接口
import { createReadStream, existsSync, mkdirSync, readFileSync, realpathSync, statSync, copyFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { designLibraryTool } from './design-library-tools.js';
import { buildDesignTool, DESIGN_ACTIONS } from './design-tools.js';
import { registerSlopHook } from './slop-hook.js';
import { createSkillProvider, readSkills, rewriteBody, skillAddendum } from './skill-provider.js';
import { addWork, dataDir, listWorks, removeWork } from './gz-library.js';
import { corpusPath, voicePath } from './gz-voice.js';
import { nextIssue, nextOfWork, recipesFor, skillsFor, voiceFor } from './gz-recipes.js';
import { writeCorpus } from './gz-history.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const BASE = '/better-design';
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2' };

export const name = 'better-design';
export const inject = ['webServer', 'skills', 'tools'];

function sendJson(res, status, body) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function notFound(res) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('not found'); }

function safeFile(dir, rel) {
  if (!dir || rel.split('/').some((p) => p.startsWith('.'))) return null;
  let base;
  try { base = realpathSync(dir); } catch { return null; }
  const file = normalize(join(base, rel));
  if (!file.startsWith(base + sep) || !existsSync(file)) return null;
  const real = realpathSync(file);
  return real.startsWith(base + sep) && statSync(real).isFile() ? real : null;
}
function serveFile(req, res, file) {
  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, { 'content-type': type, 'content-length': statSync(file).size, 'cache-control': 'no-cache' });
  if (req.method === 'HEAD') return res.end();
  createReadStream(file).pipe(res);
}
function readJson(req, max = 16 * 1024) {
  return new Promise((resolveP, reject) => {
    const origin = req.headers.origin;
    if (req.method !== 'POST') return reject(Object.assign(new Error('method'), { status: 405 }));
    if (!/^application\/json\b/.test(req.headers['content-type'] || '')) return reject(Object.assign(new Error('type'), { status: 415 }));
    if (origin && origin.replace(/^https?:\/\//, '') !== req.headers.host) return reject(Object.assign(new Error('origin'), { status: 403 }));
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > max) req.destroy(); else chunks.push(c); });
    req.on('end', () => { try { resolveP(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')); } catch { reject(Object.assign(new Error('json'), { status: 400 })); } });
    req.on('error', reject);
  });
}

// 旧的 guizang-design 数据（作品库/语气档案）一次性迁移到 better-design 目录，旧文件保留不动
function migrateOldData() {
  try {
    const oldDir = join(process.env.DSH_HOME || join(homedir(), '.dsh'), 'guizang-design');
    const newDir = dataDir();
    if (!existsSync(newDir)) mkdirSync(newDir, { recursive: true });
    for (const f of ['library.json', 'voice.md']) {
      const from = join(oldDir, f); const to = join(newDir, f);
      if (existsSync(from) && !existsSync(to)) copyFileSync(from, to);
    }
  } catch { /* 迁移失败不影响启动 */ }
}

function voiceInfo() {
  const file = voicePath();
  const shown = file.startsWith(homedir() + sep) ? '~' + file.slice(homedir().length) : file;
  if (!existsSync(file)) return { exists: false, path: shown };
  const text = readFileSync(file, 'utf8');
  return { exists: true, path: shown, updated: (text.match(/^(?:更新：|Updated:\s*)(.+)$/m) || [])[1] || '', text };
}
function columns() {
  const by = new Map();
  for (const w of listWorks()) {
    if (!w.column) continue;
    if (!by.has(w.column)) by.set(w.column, []);
    by.get(w.column).push(w);
  }
  return [...by].map(([name, ws]) => {
    const latest = ws.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)))[0];
    return { name, issues: ws.length, latest: { id: latest.id, title: latest.title, skill: latest.skill, updatedAt: latest.updatedAt } };
  });
}
function catalog(lang) {
  const works = listWorks().map((w) => ({
    ...w,
    url: BASE + '/works/' + w.id + '/' + encodeURIComponent(w.entry),
    thumb: existsSync(join(dataDir(), 'thumbs', w.id + '.jpg')) ? BASE + '/thumbs/' + w.id + '.jpg?v=' + encodeURIComponent(w.updatedAt) : null,
    files: w.files.map((f) => BASE + '/works/' + w.id + '/' + encodeURIComponent(f)),
    next: nextOfWork(w, lang),
  }));
  return {
    version: JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
    skills: skillsFor(lang),
    recipes: recipesFor(lang),
    voice: { ...voiceInfo(), prompts: { articles: voiceFor(lang).articles } },
    columns: columns(),
    works,
    tools: { design: DESIGN_ACTIONS, library: ['add', 'list', 'remove', 'voice_show', 'voice_note', 'voice_save', 'voice_collect'] },
  };
}

function registerSkills(ctx) {
  if (ctx.skills?.registerProvider) {
    ctx.effect(() => ctx.skills.registerProvider(() => createSkillProvider()), 'better-design.skills');
    return;
  }
  if (!ctx.skills?.register) return;
  for (const s of readSkills()) {
    const entry = {
      name: s.name, description: s.description, path: join(s.dir, 'SKILL.md'),
      invocation: { modelInvocable: true, userInvocable: true },
      source: 'bundled', provider: 'better-design', rank: 600,
      content: rewriteBody(s.name, s.body) + skillAddendum(s.name),
      resourceBase: { kind: 'directory', path: s.dir },
    };
    try { ctx.effect(() => ctx.skills.register(entry), 'better-design.skill.' + s.name); } catch (e) { ctx.logger?.warn?.('[better-design] 技能 ' + s.name + ' 注册失败：' + (e?.message || e)); }
  }
}

export function apply(ctx, config = {}) {
  migrateOldData();
  try { registerSkills(ctx); } catch (error) { ctx.logger?.warn?.('[better-design] 技能注册失败：' + (error?.message || error)); }
  try { registerSlopHook(ctx); } catch (error) { ctx.logger?.warn?.('[better-design] slop hook 注册失败：' + (error?.message || error)); }
  try {
    const { tool: designTool } = buildDesignTool(config?.ppt || {});
    ctx.tools.register(designTool);
    ctx.tools.register(designLibraryTool);
  } catch (error) { ctx.logger?.warn?.('[better-design] 工具注册失败：' + (error?.message || error)); }

  ctx.effect(() => ctx.webServer.register({
    kind: 'prefix',
    path: BASE,
    async handler(req, res) {
      const url = new URL(req.url || '/', 'http://x');
      const rest = decodeURIComponent(url.pathname.slice(BASE.length)) || '/';
      if (rest === '/api/catalog') return sendJson(res, 200, catalog(url.searchParams.get('lang') === 'en' ? 'en' : 'zh'));
      if (rest === '/api/voice/collect') {
        try {
          const body = await readJson(req);
          const r = { ...writeCorpus(corpusPath()), path: corpusPath() };
          return sendJson(res, 200, { ok: true, ...r, prompt: r.messages ? voiceFor(body.lang).history(r) : null });
        } catch (e) { return sendJson(res, e.status || 500, { ok: false, error: e.message }); }
      }
      if (rest === '/api/works/remove') {
        try {
          const body = await readJson(req);
          return sendJson(res, 200, { ok: removeWork(String(body.id || '')) });
        } catch (e) { return sendJson(res, e.status || 400, { ok: false, error: e.message }); }
      }
      if (rest === '/api/works/add') {
        try {
          const body = await readJson(req);
          const w = addWork(String(body.path || ''), { skill: String(body.skill || ''), title: String(body.title || ''), theme: String(body.theme || ''), column: String(body.column || ''), note: String(body.note || '') });
          return sendJson(res, 200, { ok: true, work: w });
        } catch (e) { return sendJson(res, e.status || 400, { ok: false, error: e.message }); }
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') return notFound(res);
      let m;
      if ((m = rest.match(/^\/thumbs\/([\w-]+\.jpg)$/))) {
        const f = safeFile(join(dataDir(), 'thumbs'), m[1]);
        return f ? serveFile(req, res, f) : notFound(res);
      }
      if ((m = rest.match(/^\/works\/([\w-]+)\/(.+)$/))) {
        const work = listWorks().find((w) => w.id === m[1]);
        const f = work && safeFile(work.root, m[2]);
        return f ? serveFile(req, res, f) : notFound(res);
      }
      const f = safeFile(join(ROOT, 'gallery'), rest === '/' ? 'index.html' : rest.slice(1));
      return f ? serveFile(req, res, f) : notFound(res);
    },
  }), 'better-design.routes');

  ctx.logger?.info?.('[better-design] 已加载：' + readSkills().length + ' 个技能，工具 design / design_library');
}
