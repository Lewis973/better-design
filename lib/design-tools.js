// better-design 统一工具：把 dsh-ppt 的 13 个工具合成为一个 action 分派工具。
// 每次调用只按 exec 与本参数执行，不保存跨调用状态，因此多个会话/进程并发调用互不影响。
import { buildPptTools } from './ppt-tools.js';

export const PPT_TOOL_PREFIX = 'ppt_';

const ACTION_ALIASES = {
  'from-office': 'from_office',
  'themes': 'themes',
  'templates': 'templates',
  'absorb': 'absorb',
  'create': 'create',
  'edit': 'edit',
  'undo': 'undo',
  'check': 'check',
  'render': 'render',
  'import': 'import',
  'data': 'data',
  'cite': 'cite',
  'remotion': 'remotion',
};

const ACTION_ORDER = ['create', 'edit', 'undo', 'check', 'render', 'themes', 'templates', 'absorb', 'import', 'from_office', 'data', 'cite', 'remotion'];

/** 把 13 个 ppt_* 工具整理成 action -> 原工具定义 的映射。 */
export function buildPptActionTable(config) {
  const list = buildPptTools(config);
  const table = new Map();
  for (const tool of list) {
    table.set(tool.name.slice(PPT_TOOL_PREFIX.length), tool);
  }
  return table;
}

/** 校验：未知 action 给出可用列表。 */
function normalizeAction(raw) {
  if (typeof raw !== 'string' || !raw.trim()) {
    throw new Error('design：缺少 action。可用：' + ACTION_ORDER.join(' / '));
  }
  const rawKey = raw.trim();
  const key = ACTION_ALIASES[rawKey] ?? rawKey.replace(/^ppt_/, '');
  if (!ACTION_ORDER.includes(key)) {
    throw new Error('design：未知 action "' + rawKey + '"。可用：' + ACTION_ORDER.join(' / '));
  }
  return key;
}

export function buildDesignTool(config) {
  const table = buildPptActionTable(config);
  const tool = {
    name: 'design',
    description: [
      '设计工坊的统一工具：制作、修改、检查、渲染、导出演示文稿（PPTX/HTML/JSON），以及吸收参考 PPTX、导入 Office/LaTeX/PDF 文档、主题列表、范本与蓝图、数据推演、引用与 Remotion 分镜。',
      '调用方式：design({ action: "<动作>", ...该动作的参数 })。不用经过旧的 ppt_* 工具名。',
      '动作：',
      '• create — 生成：title（必填）+ content（Markdown）或 slides（结构化页面）；theme、taste、exemplar、persona、lang、motion、exports、dataModel、referencePptx 等可选。',
      '• edit — 改稿：deckPath（必填）+ edits/order/duplicate/remove/append/theme/referencePptx/brand/translations/remixPreset 等；先 check 拿 revision 再传 expectedRevision。',
      '• undo — 撤销最近一次编辑：deckPath。',
      '• check — 检查工程：deckPath，可选 feedbackPath、renderReceipt。',
      '• render — 把 PPTX 渲染为逐页 PNG/PDF：pptxPath，可选 format(png|pdf|both)、outputDir、width、timeoutMs。',
      '• themes — 列出 24 套主题与 6 套母版骨架：可选 lang、preview、outputDir、overwrite。',
      '• templates — 列出 20 套行业蓝图 + 20 套黄金范本 + 导演词：可选 topic、exemplarId、persona、lang、evidence。',
      '• absorb — 吸收参考 .pptx 或目录语料：pptxPath（文件或目录必填），可配合 extractLogo/extractMaster/saveBrandKit/saveExemplarAs/saveTasteAs 等。',
      '• import — 导入外部 .pptx 翻新或回导已有工程：pptxPath（必填），可选 projectId、theme、persona、modernize、preserveSourceTheme。',
      '• from_office — 导入 .html/.htm/.xlsx/.csv/.tsv/.docx/.pdf 或 .tex/Beamer 或混合目录：filePath（必填），可选 filePaths、inspectOnly、instructions、latexPlan、bindDataModel、evidence、maxSlides、exports 等。',
      '• data — 数据模型预览/应用：deckPath + action(preview|apply)；apply 需 previewToken、expectedRevision、confirmed。',
      '• cite — 附加已核验文摘引用：deckPath，可选 citePath、bibtex、dois、citeKeys、style、appendReferences、expectedRevision、saveAs。',
      '• remotion — 导出 Remotion 视频分镜工程：deckPath，可选 outputDir、format(landscape|portrait|square)、fps、overwrite。',
      '改稿与追加修改一律在对话中由 AI 完成（没有手动编辑界面）；参数名与旧 ppt_* 工具完全一致，只是把 action 放到最外层。',
    ].join(String.fromCharCode(10)),
    parameters: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ACTION_ORDER,
          description: '要执行的动作：create / edit / undo / check / render / themes / templates / absorb / import / from_office / data / cite / remotion',
        },
      },
      required: ['action'],
      additionalProperties: true,
    },
    output: {
      schema: {
        type: 'object',
        properties: { action: { type: 'string' }, text: { type: 'string' } },
        required: ['action', 'text'],
        additionalProperties: true,
      },
      render: (_args, value) => [{ type: 'text', text: String(value?.text ?? '') }],
    },
    async execute(args, exec) {
      const raw = args && typeof args === 'object' ? args : {};
      const action = normalizeAction(raw.action);
      const sub = table.get(action);
      if (!sub) throw new Error('design：未注册动作 ' + action);
      const { action: _a, args: nested, ...rest } = raw;
      // 允许 design({ action, args: {...} }) 或 design({ action, ...参数 }) 两种写法
      const subArgs = nested && typeof nested === 'object' && !Array.isArray(nested) ? nested : rest;
      const value = await sub.execute(subArgs, exec);
      const rendered = Array.isArray(sub.output?.render) ? '' : (typeof sub.output?.render === 'function' ? sub.output.render(subArgs, value) : null);
      const text = Array.isArray(rendered) ? rendered.filter((b) => b && b.type === 'text').map((b) => b.text).join('\n') : (typeof rendered === 'string' ? rendered : '');
      return { action, text: text || (typeof value === 'string' ? value : JSON.stringify(value)), data: value };
    },
  };
  return { tool, table };
}

/** 只保留 design 一个调用入口时，供技能文本与调试使用的动作映射。 */
export const DESIGN_ACTIONS = ACTION_ORDER;