// better-design 第二个工具：作品库 + 个人语气档案（合并旧 guizang_library_add 与 guizang_voice）。
import { isAbsolute, join } from 'node:path';
import { addWork, dataDir, listWorks, removeWork } from './gz-library.js';
import { addNote, corpusPath, NO_PROFILE, readProfile, saveProfile, voicePath } from './gz-voice.js';
import { makeThumb } from './gz-thumbs.js';
import { writeCorpus } from './gz-history.js';

export const LIBRARY_ACTIONS = ['add', 'list', 'remove', 'voice_show', 'voice_note', 'voice_save', 'voice_collect'];
export const LIBRARY_SKILLS = ['dsh-ppt', 'guizang-ppt-skill', 'guizang-social-card-skill', 'guizang-page-skill', 'humanizer-zh', 'guizang-voice'];

const str = (description, extra = {}) => ({ type: 'string', description, ...extra });
const text = (value) => [{ type: 'text', text: value }];

function checkAdd(args) {
  const errs = [];
  if (!args || typeof args !== 'object') errs.push('参数必须是对象');
  for (const k of ['path', 'skill', 'title']) {
    if (!args?.[k] || typeof args[k] !== 'string') errs.push('缺少 ' + k);
  }
  if (args?.skill && !LIBRARY_SKILLS.includes(args.skill)) errs.push('skill 只能是 ' + LIBRARY_SKILLS.join(' / '));
  if (args?.path && !isAbsolute(args.path)) errs.push('path 要用绝对路径');
  if (errs.length) throw new Error('design_library：' + errs.join('；'));
}
function checkText(action, args) {
  if ((action === 'voice_note' || action === 'voice_save') && (!args?.text || typeof args.text !== 'string')) {
    throw new Error('design_library：' + action + ' 需要 text');
  }
}

export const designLibraryTool = {
  name: 'design_library',
  description: [
    '设计工坊的作品库与语气档案工具（旧 guizang_library_add + guizang_voice 合并）。',
    'action：',
    '• add — 把交付作品登记进作品库：path（绝对路径；PPT/网页给 HTML 文件，卡片给任务目录）、skill（做这份作品的 skill 名）、title；可选 theme、column、note。同一个文件重复登记只会更新。',
    '• list — 列出作品库全部作品（id、skill、标题、路径、是否缺失）。',
    '• remove — 按 id 移出作品库（不删除作品文件）。',
    '• voice_show — 读个人语气档案；没有档案时返回说明（不是错误）。',
    '• voice_note — 追加一条对话里学到的语气观察：text 写清用户原话和改法。',
    '• voice_save — 用 text 整份覆盖语气档案（Markdown，需以 "# 语气档案" 之类的 "# " 一级标题开头）。',
    '• voice_collect — 把用户在 DSH 聊过的大段消息整理成语气学习素材文件。',
    '写要署用户名字的文字前先 voice_show 读一次；作品交付后 add 登记。',
  ].join('\n'),
  parameters: {
    type: 'object',
    properties: {
      action: { type: 'string', enum: LIBRARY_ACTIONS, description: 'add / list / remove / voice_show / voice_note / voice_save / voice_collect' },
      path: str('add：交付物绝对路径（HTML 文件或卡片任务目录）'),
      skill: str('add：做这份作品的 skill 名', { enum: LIBRARY_SKILLS }),
      title: str('add：作品标题'),
      theme: str('add：主题 id，例如 ink-classic、ikb'),
      column: str('add：专栏名（连载时把同一专栏的期放一起）'),
      note: str('add：给以后做同款看的一句备注'),
      id: str('remove：作品 id'),
      text: str('voice_note / voice_save：观察内容或整份档案 Markdown'),
    },
    required: ['action'],
    additionalProperties: false,
  },
  output: {
    schema: {
      type: 'object',
      properties: { text: { type: 'string' } },
      required: ['text'],
      additionalProperties: true,
    },
    render: (_args, v) => text(String(v?.text ?? '')),
  },
  timeoutMs: 60_000,
  async execute(rawArgs) {
    const args = rawArgs && typeof rawArgs === 'object' ? rawArgs : {};
    const action = args.action;
    if (!LIBRARY_ACTIONS.includes(action)) {
      throw new Error('design_library：未知 action "' + String(action) + '"。可用：' + LIBRARY_ACTIONS.join(' / '));
    }
    if (action === 'add') {
      checkAdd(args);
      const w = addWork(args.path, { skill: args.skill, title: args.title, theme: args.theme || '', column: args.column || '', note: args.note || '' });
      let thumb = true;
      if (w.kind === 'html') {
        try { thumb = await makeThumb(join(w.root, w.entry), join(dataDir(), 'thumbs', w.id + '.jpg')); } catch { thumb = false; }
      }
      return { text: '已登记：' + w.title + '（' + w.id + '，' + w.files.length + ' 个文件）。用户可以在侧栏「设计工坊 → 我的作品」里看到它。' + (thumb ? '' : '（没能截缩略图，作品库会用实时预览）') };
    }
    if (action === 'list') {
      const works = listWorks();
      if (!works.length) return { text: '作品库还是空的。做完作品后用 design_library({ action: "add", ... }) 登记。' };
      return { text: works.map((w) => '- ' + w.id + '  ' + (w.skill || '—') + '  ' + w.title + (w.missing ? '（文件已不在）' : '') + '  → ' + w.root + '/' + w.entry).join('\n') };
    }
    if (action === 'remove') {
      if (!args.id || typeof args.id !== 'string') throw new Error('design_library：remove 需要 id');
      const removed = removeWork(args.id);
      return { text: removed ? '已从作品库移除 ' + args.id + '（作品文件没有动）' : '作品库里没有 ' + args.id };
    }
    if (action === 'voice_show') {
      const body = readProfile();
      return { text: body ?? NO_PROFILE };
    }
    if (action === 'voice_note') {
      checkText(action, args);
      const path = addNote(args.text);
      return { text: '已记下（' + path + '）' };
    }
    if (action === 'voice_save') {
      checkText(action, args);
      if (!/^# /.test(args.text.trimStart())) throw new Error('design_library：档案要以 "# 语气档案" 这样的一级标题开头');
      const path = saveProfile(args.text);
      return { text: '已保存（' + path + '）。把档案内容给用户过目。' };
    }
    // voice_collect
    const r = writeCorpus(corpusPath());
    if (r.messages) {
      return { text: '从 ' + r.sessions + ' 个会话里整理了 ' + r.messages + ' 条消息（约 ' + r.chars + ' 字），素材在 ' + corpusPath() + '，读这个文件建档。' };
    }
    return { text: r.sessions + ' 个会话里还没有 30 字以上的用户消息。请用户给几篇自己写过的文章。' };
  },
};
