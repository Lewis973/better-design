// 设计工坊 · 页面脚本。读 /better-design/api/catalog，按 #/ 路由渲染。
// 点技能卡片/工作流/做同款：把草稿 postMessage 给外层插件（开新对话并填好输入框）。
const $ = (s, el = document) => el.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const h = (tag, attrs, ...kids) => { const el = document.createElement(tag); for (const [k, v] of Object.entries(attrs || {})) { if (k === 'class') el.className = v; else if (k.startsWith('on')) el.addEventListener(k.slice(2), v); else el.setAttribute(k, v); } for (const kid of kids.flat()) { if (kid == null) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))); } return el; };

let data = null;
let lang = new URLSearchParams(location.search).get('lang') === 'en' ? 'en' : 'zh';
let view = (location.hash.replace(/^#\/?/, '') || 'overview').split('?')[0];
let filter = 'all';
let query = '';
const T = {
  zh: { title: '设计工坊', sub: '演示文稿 · 网页 · 卡片 · 排版 · 去 AI 味 · 语气档案', overview: '概览', works: '我的作品', workflows: '内容生产工作流', voice: '语气档案', skills: '技能与工具', recent: '最近作品', all: '全部', copy: '做同款', open: '打开', remove: '移出作品库', start: '开始创作', use: '使用工作流', empty: '还没有作品。做的作品交付后会自动登记，也可以让 AI 用 design_library 登记。', search: '搜索作品…', noVoice: '还没有语气档案。可以让 AI 从你的对话或文章里学出来。', learnChat: '从我的 DeepSeek 对话学习', learnArticles: '用我写过的文章补充', collect: '整理对话素材', voiceDone: '素材已整理', copied: '已复制草稿', opened: '已在新对话里填好草稿，补完内容再发。', tools: '工具', skillsTab: '技能', copyDraft: '复制草稿' },
  en: { title: 'Design Studio', sub: 'Decks · Web pages · Cards · Layout · De-AI · Voice profile', overview: 'Overview', works: 'My works', workflows: 'Workflows', voice: 'Voice profile', skills: 'Skills & tools', recent: 'Recent works', all: 'All', copy: 'Make one like this', open: 'Open', remove: 'Remove', start: 'Start', use: 'Use workflow', empty: 'No works yet. Finished works register automatically.', search: 'Search works…', noVoice: 'No voice profile yet.', learnChat: 'Learn from my chats', learnArticles: 'Add my articles', collect: 'Collect chat material', voiceDone: 'Material collected', copied: 'Draft copied', opened: 'Draft placed in a new chat.', tools: 'Tools', skillsTab: 'Skills', copyDraft: 'Copy draft' },
};
const t = (k) => (T[lang] || T.zh)[k] ?? k;

function toast(text) { const el = $('#toast'); el.textContent = text; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2400); }
function start(prompt) {
  if (window.parent !== window) { window.parent.postMessage({ type: 'better-design:start', prompt }, location.origin); return; }
  navigator.clipboard?.writeText(prompt).then(() => toast(t('copied')), () => toast(t('copied')));
}
addEventListener('message', (e) => {
  if (e.origin !== location.origin) return;
  if (e.data?.type === 'better-design:start-failed') toast(e.data.message || 'failed');
  if (e.data?.type === 'better-design:locale' && e.data.lang && e.data.lang !== lang) { lang = e.data.lang === 'en' ? 'en' : 'zh'; render(); }
  if (e.data?.type === 'better-design:scheme' && e.data.scheme) { document.documentElement.dataset.scheme = e.data.scheme === 'dark' ? 'dark' : 'light'; }
});

async function api(path, options) {
  const res = await fetch('/better-design' + path, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok || body.ok === false) throw new Error(body.error || ('HTTP ' + res.status));
  return body;
}
async function refresh() {
  try { data = await api('/api/catalog?lang=' + lang); render(); }
  catch (e) { const main = $('.bd-main'); if (main) main.innerHTML = ''; main?.append(h('div', { class: 'bd-status err' }, e.message)); }
}

const SKILL_COLOR = { 'dsh-ppt': '#3b82f6', 'guizang-ppt-skill': '#002FA7', 'guizang-social-card-skill': '#FF6B35', 'guizang-page-skill': '#C5E803', 'humanizer-zh': '#FFD500', 'guizang-voice': '#737373' };
function workCard(w) {
  const meta = h('div', { class: 'meta' },
    h('span', { class: 'bd-tag' }, h('i', { style: 'background:' + (SKILL_COLOR[w.skill] || '#888') }), w.skill || '—'),
    w.column ? h('span', { class: 'bd-tag' }, w.column) : null);
  const thumb = h('div', { class: 'thumb' + (w.missing || !w.thumb ? ' empty' : '') },
    w.missing ? '文件已不在' : (w.thumb ? h('img', { src: w.thumb, alt: '' }) : h('span', {}, w.files?.length ? w.files[0] : 'HTML')));
  return h('div', { class: 'bd-work' },
    w.missing || !w.url ? thumb : h('a', { href: w.url, target: '_blank', rel: 'noopener' }, thumb),
    h('div', { class: 'info' }, meta, h('div', { class: 'title', title: w.title }, w.title), h('div', { class: 'sub' }, w.note || w.root)),
    h('div', { class: 'act' },
      h('button', { class: 'bd-btn', onclick: () => start(w.next || ('/guizang-page-skill ' + w.title)) }, t('copy')),
      h('button', { class: 'bd-btn ghost', onclick: async () => { try { await api('/api/works/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: w.id }) }); await refresh(); } catch (e) { toast(e.message); } } }, t('remove'))));
}

function viewWorks() {
  const works = (data?.works || []).filter((w) => (filter === 'all' || w.skill === filter) && (!query || (w.title + ' ' + (w.note || '')).toLowerCase().includes(query.toLowerCase())));
  const skills = [...new Set((data?.works || []).map((w) => w.skill).filter(Boolean))];
  return h('div', {},
    h('div', { class: 'bd-toolbar' },
      h('div', { class: 'left' },
        h('button', { class: 'bd-tab' + (filter === 'all' ? ' on' : ''), onclick: () => { filter = 'all'; render(); } }, t('all')),
        skills.map((s) => h('button', { class: 'bd-tab' + (filter === s ? ' on' : ''), onclick: () => { filter = s; render(); } }, s.replace(/-skill$/, '').replace(/^guizang-/, '')))),
      h('input', { class: 'bd-input', style: 'max-width:220px', placeholder: t('search'), value: query, oninput: (e) => { query = e.target.value; render(); } })),
    works.length ? h('div', { class: 'bd-grid' }, works.map(workCard)) : h('div', { class: 'bd-empty' }, t('empty')));
}

function viewOverview() {
  const works = data?.works || [];
  const recent = works.slice(0, 6);
  return h('div', {},
    h('div', { class: 'bd-split' },
      h('div', {},
        h('div', { class: 'bd-sec' }, h('h2', {}, t('skills')), h('div', { class: 'bd-grid' }, (data?.skills || []).map((s) => h('div', { class: 'bd-card' }, h('h4', {}, s.title + (s.family ? ' · ' + s.family : '')), h('p', {}, s.blurb || s.short), h('div', { class: 'bd-row' }, h('button', { class: 'bd-btn primary', onclick: () => start(s.starter) }, t('start'))))))),
        h('div', { class: 'bd-sec' }, h('h2', {}, t('workflows')), (data?.recipes || []).map((r) => h('div', { class: 'bd-card' }, h('h4', {}, r.title), h('p', {}, r.summary), h('div', { class: 'bd-row' }, h('button', { class: 'bd-btn', onclick: () => start(r.prompt) }, t('use'))))))),
      h('div', {},
        h('div', { class: 'bd-sec' }, h('h2', {}, t('recent')), recent.length ? h('div', { class: 'bd-list' }, recent.map((w) => h('div', { class: 'bd-line' }, h('span', { class: 'name' }, w.title), h('span', { class: 'desc' }, w.skill), h('button', { class: 'bd-btn ghost', onclick: () => start(w.next) }, t('copy'))))) : h('div', { class: 'bd-empty' }, t('empty'))),
        h('div', { class: 'bd-sec' }, h('h2', {}, t('voice')), voicePanel(true)))));
}

function viewWorkflows() {
  return h('div', {}, (data?.recipes || []).map((r) => h('div', { class: 'bd-card' },
    h('h4', {}, r.title), h('p', {}, r.summary),
    h('div', { class: 'bd-row' }, (r.steps || []).map((s) => h('span', { class: 'bd-tag' }, s)), h('span', { style: 'flex:1' }), h('button', { class: 'bd-btn primary', onclick: () => start(r.prompt) }, t('use'))))));
}

function md(text) {
  const box = h('div', {});
  for (const line of String(text || '').split('\n')) {
    if (/^#{1,6}\s/.test(line)) box.append(h('h5', {}, line.replace(/^#{1,6}\s*/, '')));
    else if (/^[-*]\s/.test(line)) { let ul = box.lastElementChild?.tagName === 'UL' ? box.lastElementChild : null; if (!ul) { ul = h('ul', {}); box.append(ul); } ul.append(h('li', {}, line.replace(/^[-*]\s*/, ''))); }
    else if (line.trim()) box.append(h('div', {}, line));
  }
  return box;
}
function voicePanel(compact) {
  const v = data?.voice || {};
  const body = v.exists ? md(v.text) : h('div', { class: 'bd-hint' }, t('noVoice'));
  const learnChat = () => start('/guizang-voice 从我的对话里学习我的语气。');
  const learnArticles = () => start(data?.voice?.prompts?.articles || '/guizang-voice 用我写过的文章补充我的语气档案：\n\n');
  const collect = async () => {
    try {
      const r = await api('/api/voice/collect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang }) });
      if (r.prompt) start(r.prompt);
      else toast(t('voiceDone') + '：' + (r.messages || 0));
    } catch (e) { toast(e.message); }
  };
  const row = h('div', { class: 'bd-row', style: 'margin-bottom:8px' },
    h('button', { class: 'bd-btn', onclick: learnChat }, t('learnChat')),
    h('button', { class: 'bd-btn', onclick: learnArticles }, t('learnArticles')),
    h('button', { class: 'bd-btn ghost', onclick: collect }, t('collect')));
  return h('div', {}, row, h('div', { class: 'bd-voice' }, body));
}
function viewVoice() { return h('div', {}, h('div', { class: 'bd-sec' }, voicePanel(false))); }

function viewSkills() {
  const tools = data?.tools || {};
  return h('div', {},
    h('div', { class: 'bd-sec' }, h('h2', {}, t('skillsTab')), (data?.skills || []).map((s) => h('div', { class: 'bd-line' }, h('span', { class: 'name' }, s.name), h('span', { class: 'desc' }, s.blurb || s.short), h('code', {}, '/' + s.name), h('button', { class: 'bd-btn', onclick: () => start(s.starter) }, t('copyDraft'))))),
    h('div', { class: 'bd-sec' }, h('h2', {}, 'design'), h('div', { class: 'bd-row' }, (tools.design || []).map((a) => h('span', { class: 'bd-tag' }, a)))),
    h('div', { class: 'bd-sec' }, h('h2', {}, 'design_library'), h('div', { class: 'bd-row' }, (tools.library || []).map((a) => h('span', { class: 'bd-tag' }, a)))));
}

function render() {
  const app = $('#app');
  app.innerHTML = '';
  const nav = h('nav', { class: 'bd-nav' },
    h('div', { class: 'grp' }, '工坊'),
    [['overview', t('overview')], ['works', t('works') + ((data?.works || []).length ? ' (' + data.works.length + ')' : '')], ['workflows', t('workflows')], ['voice', t('voice')], ['skills', t('skills')]].map(([id, label]) => h('button', { class: (view === id ? 'on' : ''), onclick: () => { view = id; location.hash = '#/' + id; render(); } }, label)));
  const main = h('main', { class: 'bd-main' },
    view === 'works' ? viewWorks() : view === 'workflows' ? viewWorkflows() : view === 'voice' ? viewVoice() : view === 'skills' ? viewSkills() : viewOverview());
  app.append(h('div', { class: 'bd-head' }, h('span', { class: 'brand' }, t('title')), h('span', { class: 'sub' }, t('sub')), h('span', { class: 'sp' }), h('span', { class: 'ver' }, 'v' + (data?.version || ''))));
  app.append(h('div', { class: 'bd-body' }, nav, main));
  const toastEl = document.createElement('div'); toastEl.className = 'bd-toast'; toastEl.id = 'toast'; document.body.append(toastEl);
}
addEventListener('hashchange', () => { const v = (location.hash.replace(/^#\/?/, '') || 'overview').split('?')[0]; if (v !== view) { view = v; render(); } });
refresh();