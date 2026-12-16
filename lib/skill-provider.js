// better-design 技能提供方：把插件自带的 6 个 skill 注册进 ctx.skills。
// 技能文档里的旧工具名（ppt_*、guizang_voice、guizang_library_add）在加载正文时改写成新工具调用。
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const SKILL_DIR = fileURLToPath(new URL('../skills/', import.meta.url));
export const SKILL_NAMES = ['dsh-ppt', 'guizang-ppt-skill', 'guizang-social-card-skill', 'guizang-page-skill', 'humanizer-zh', 'guizang-voice'];

const PPT_ACTIONS = {
  ppt_create: 'create', ppt_edit: 'edit', ppt_undo: 'undo', ppt_check: 'check', ppt_render: 'render',
  ppt_themes: 'themes', ppt_templates: 'templates', ppt_absorb: 'absorb', ppt_import: 'import',
  ppt_from_office: 'from_office', ppt_data: 'data', ppt_cite: 'cite', ppt_remotion: 'remotion',
};

export function readSkills() {
  const out = [];
  if (!existsSync(SKILL_DIR)) return out;
  for (const d of readdirSync(SKILL_DIR, { withFileTypes: true })) {
    if (!d.isDirectory()) continue;
    const dir = join(SKILL_DIR, d.name);
    const file = join(dir, 'SKILL.md');
    if (!existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    const m = text.match(/^---\n([\s\S]*?)\n---\n?/);
    if (!m) continue;
    const field = (k) => (m[1].match(new RegExp('^' + k + ':\\s*(.+)$', 'm')) || [])[1]?.trim().replace(/^(["'])(.*)\1$/, '$2');
    const name = field('name');
    const description = field('description');
    if (!name || !description) continue;
    out.push({ name, description, dir, body: text.slice(m[0].length) });
  }
  return out;
}

export function rewriteBody(skillName, body) {
  let s = body;
  for (const [old, action] of Object.entries(PPT_ACTIONS)) {
    s = s.split(old).join('design(action: "' + action + '")');
  }
  s = s.replace(/design\(action: "([a-z_]+)"\)\(\{/g, 'design({ action: "$1", ');
  s = s.replace(/design\(action: "([a-z_]+)"\)\(/g, 'design({ action: "$1" })(');
  s = s.split('guizang_library_add').join('design_library(action: "add")');
  s = s.split('guizang_voice').join('design_library');
  s = s.replace(/design_library\(action: "([a-z_]+)"\)\(\{/g, 'design_library({ action: "$1", ');
  const pluginRoot = fileURLToPath(new URL('..', import.meta.url));
  s = s.split('<SKILL_ROOT>').join(skillName + ' 技能目录');
  s = s.split('<PLUGIN_ROOT>').join(pluginRoot);
  if (skillName === 'guizang-ppt-skill') {
    s = s.replace(/### Step 0 · 启动前检查更新[^\n]*\n[\s\S]*?(?=\n### Step 1)/, '### Step 0 · 检查更新\n\n在 better-design 插件里跳过这一步：技能随插件版本一起更新，不是 git 仓库，不要运行 git 命令。\n');
  }
  return s;
}

export function skillAddendum(skillName) {
  if (skillName === 'dsh-ppt') {
    return '\n\n## 在 better-design 里使用\n\n- 原先的 13 个 ppt_* 工具已合并为一个 design 工具，用 design({ action: "create" | "edit" | "undo" | "check" | "render" | "themes" | "templates" | "absorb" | "import" | "from_office" | "data" | "cite" | "remotion", ... }) 调用；参数名不变。\n- 没有手动编辑工作台：需要改稿时直接在对话里让 AI 调用 design({ action: "edit" | "undo", ... })。\n- 技能目录在 ' + SKILL_DIR + 'dsh-ppt/，脚本在 scripts/ 下。\n';
  }
  if (['guizang-ppt-skill', 'guizang-social-card-skill', 'guizang-page-skill'].includes(skillName)) {
    return '\n\n## 在 better-design 里使用\n\n- 本 skill 的目录在上文所写位置，依赖已随插件安装，跳过 git clone 方式里的 npm install 步骤。\n- 作品交付后用 design_library({ action: "add", path, skill: "' + skillName + '", title }) 登记进作品库（path 用绝对路径）。\n- 写要署用户名字的文字前，调用 design_library({ action: "voice_show" }) 读语气档案；有档案就按档案写，没有就照常写。\n';
  }
  if (skillName === 'guizang-voice') {
    return '\n\n## 在 better-design 里使用\n\n- 语气档案用 design_library 工具读写：{ action: "voice_show" | "voice_note" | "voice_save" | "voice_collect", text }。\n- 数据目录是 ~/.dsh/better-design（DSH_HOME 下）。\n';
  }
  return '';
}

export function createSkillProvider() {
  return {
    name: 'better-design',
    async list() {
      return readSkills().map((s) => ({
        name: s.name, description: s.description, path: join(s.dir, 'SKILL.md'),
        invocation: { modelInvocable: true, userInvocable: true },
        source: 'bundled', provider: 'better-design', rank: 600, locator: s.dir,
        resourceBase: { kind: 'directory', path: s.dir },
      }));
    },
    async get(c) {
      const s = readSkills().find((x) => x.dir === c.locator && x.name === c.name);
      if (!s) return undefined;
      return {
        name: s.name, description: s.description, path: join(s.dir, 'SKILL.md'),
        invocation: { modelInvocable: true, userInvocable: true },
        source: 'bundled', provider: 'better-design', rank: 600, locator: s.dir,
        resourceBase: { kind: 'directory', path: s.dir },
        content: rewriteBody(s.name, s.body) + skillAddendum(s.name),
      };
    },
  };
}
