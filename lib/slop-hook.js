// better-design · 自动 slop 检查 hook
// 监听 tools/post-execute：代理用 write / edit / apply_patch 改了 .html 文件后，
// 立刻跑确定性 slop 规则，把发现作为 additionalContexts 附回工具结果（不用等用户手动调用）。
import { existsSync, readFileSync } from 'node:fs';
import { basename, isAbsolute, resolve } from 'node:path';
import { scanHtml } from '../skills/_shared/scripts/slop-rules.mjs';

const UI_RE = /\.html?$/i;

/** 从一次工具调用里取出被改的 UI 文件路径（write / edit / apply_patch）。 */
export function uiFilePathsFromCall(name, args) {
  const out = [];
  if (!args || typeof args !== 'object') return out;
  if (name === 'write' || name === 'edit') {
    if (typeof args.file_path === 'string') out.push(args.file_path);
  } else if (name === 'apply_patch' && typeof args.input === 'string') {
    for (const m of args.input.matchAll(/^\*\*\* (?:Add|Update) File: (.+)$/gm)) out.push(m[1].trim());
  }
  return out.filter((p) => UI_RE.test(p)).map((p) => (isAbsolute(p) ? p : resolve(process.cwd(), p)));
}

/** 对一个 UI 文件跑 slop 规则；有发现就返回给代理的提示文本，否则 null。 */
export function slopFeedbackForFile(file) {
  try {
    if (!existsSync(file)) return null;
    const html = readFileSync(file, 'utf8');
    if (html.length > 2_000_000) return null;
    const findings = scanHtml(html, basename(file), []);
    if (!findings.length) return null;
    const sorted = [...findings].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'hard' ? -1 : 1));
    const lines = ['[better-design 自动 slop 检查] 刚改的 UI 文件有 AI 模板味（' + findings.length + ' 类），修完再交付：'];
    for (const f of sorted.slice(0, 6)) {
      const h = f.hits[0];
      lines.push('- ' + (f.severity === 'hard' ? 'P1' : 'P2') + ' [' + f.id + '] ' + f.title + ' @ ' + h.file + ':' + h.line + ' — ' + f.fix);
    }
    lines.push('（完整报告：node skills/_shared/scripts/critique.mjs <file>；只读，不会改文件）');
    return lines.join('\n');
  } catch { return null; }
}

/** 注册 tools/post-execute 监听。用 next() 拿下游决定；只 enrich，不 block。 */
export function registerSlopHook(ctx) {
  if (typeof ctx?.on !== 'function') return;
  ctx.on('tools/post-execute', async (exec, result, next) => {
    const downstream = await next();
    if (!downstream || downstream.kind !== 'accept') return downstream;
    try {
      const files = uiFilePathsFromCall(exec?.name, exec?.arguments);
      if (!files.length) return downstream;
      const notes = [];
      for (const f of files) { const t = slopFeedbackForFile(f); if (t) notes.push(t); }
      if (!notes.length) return downstream;
      const message = {
        role: 'user',
        id: 'better-design-slop-' + (exec.callId || Date.now()),
        content: [{ type: 'text', text: notes.join('\n\n') }],
        source: { kind: 'plugin:better-design', form: 'notice', summary: 'better-design 自动 slop 检查' },
      };
      return { ...downstream, additionalContexts: [message, ...(downstream.additionalContexts ?? [])] };
    } catch { return downstream; }
  });
}
