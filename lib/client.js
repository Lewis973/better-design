// better-design · 浏览器半边：侧栏「设计工坊」入口 + 主区一页式工作台（React 直出，不再用 iframe）。
// 文案走 ctx.locale；颜色只吃 --dsw-* 主题变量；点「开始」→ 在新对话里填好草稿（不直接发送）。
window.__ModuleLoader__.load({
  id: 'better-design',
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const h = React.createElement;
    const PANEL = 'better-design';
    const CATALOG = '/better-design/api/catalog';

    const T = {
      zh: {
        title: '设计工坊', sub: '演示文稿、图文卡片、网页排版、去 AI 味——选一个开始。',
        loading: '正在载入…', loadFail: '载入失败', retry: '重试', start: '开始',
        moreWorkflows: '工作流', moreWorks: '我的作品', moreVoice: '语气档案', moreTools: '技能与工具',
        noWorks: '还没有作品。交付后可以让 AI 用 design_library 登记。', noVoice: '还没有语气档案。',
        copyDraft: '做同款', remove: '移出', useWorkflow: '用这个工作流',
        learnChat: '从我的对话学习', learnArticles: '用写过的文章补充', collect: '整理对话素材', collected: '素材已整理',
        started: '已在新对话里填好草稿，补充内容后发送。', startFailed: '开新对话失败：',
      },
      en: {
        title: 'Design Studio', sub: 'Decks, social cards, page layout, de-AI editing — pick one to start.',
        loading: 'Loading…', loadFail: 'Failed to load', retry: 'Retry', start: 'Start',
        moreWorkflows: 'Workflows', moreWorks: 'My works', moreVoice: 'Voice profile', moreTools: 'Skills & tools',
        noWorks: 'No works yet.', noVoice: 'No voice profile yet.',
        copyDraft: 'Make one like this', remove: 'Remove', useWorkflow: 'Use this workflow',
        learnChat: 'Learn from my chats', learnArticles: 'Add my articles', collect: 'Collect chat material', collected: 'Material collected',
        started: 'Draft placed in a new chat.', startFailed: 'Could not open a new chat: ',
      },
    };
    const say = (lang, k) => (T[lang] || T.zh)[k];

    const CSS = [
      '.bd-page{box-sizing:border-box;height:100%;overflow:auto;padding:24px 28px 48px;max-width:960px;margin:0 auto;color:var(--dsw-alias-label-primary,#f5f5f7);font-family:var(--dsh-font-family-content,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif);font-size:14px;line-height:1.6}',
      '.bd-page *{box-sizing:border-box}',
      '.bd-head{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin-bottom:18px}',
      '.bd-h1{font-size:20px;font-weight:650;margin:0}',
      '.bd-sub{color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:13px;margin:0}',
      '.bd-ver{margin-left:auto;color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:12px}',
      '.bd-h2{font-size:14px;font-weight:650;margin:0 0 10px}',
      '.bd-sec{margin-bottom:22px}',
      '.bd-cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:12px}',
      '.bd-card{border:1px solid var(--dsw-alias-border-l2,#3a3a3e);border-radius:10px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}',
      '.bd-card-title{font-size:14px;font-weight:650;margin:0}',
      '.bd-card-text{color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:12.5px;margin:0 0 6px;flex:1}',
      '.bd-btn{display:inline-flex;align-items:center;padding:5px 12px;border:1px solid var(--dsw-alias-border-l2,#3a3a3e);border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:12.5px;cursor:pointer;white-space:nowrap;transition:border-color .15s}',
      '.bd-btn:hover{border-color:var(--dsw-alias-label-secondary,#a1a1aa)}',
      '.bd-btn.primary{background:var(--dsw-alias-brand-primary,#f5f5f7);color:var(--dsw-alias-bg-layer-1,#161618);border-color:var(--dsw-alias-brand-primary,#f5f5f7);font-weight:600}',
      '.bd-btn.ghost{border-color:transparent;color:var(--dsw-alias-label-secondary,#a1a1aa)}',
      '.bd-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary,#f5f5f7);outline-offset:2px}',
      '.bd-btn:disabled{opacity:.5;cursor:default}',
      '.bd-fold{border-top:1px solid var(--dsw-alias-border-l2,#3a3a3e);padding:10px 0}',
      '.bd-sum{cursor:pointer;font-size:13px;font-weight:600}',
      '.bd-list{list-style:none;margin:10px 0 0;padding:0;display:flex;flex-direction:column;gap:6px}',
      '.bd-item{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:8px 10px;border:1px solid var(--dsw-alias-border-l2,#3a3a3e);border-radius:8px}',
      '.bd-itemtext{flex:1;min-width:200px}',
      '.bd-dim{color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:12px}',
      '.bd-note{color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:12.5px;margin:8px 0 0}',
      '.bd-err{color:var(--dsw-alias-state-error-primary,#ff6b6b)}',
      '.bd-voice{white-space:pre-wrap;font:inherit;font-size:12.5px;margin:8px 0 0;max-height:240px;overflow:auto}',
      '.bd-row{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}',
      '.bd-toast{position:sticky;bottom:0;margin-top:12px;color:var(--dsw-alias-label-secondary,#a1a1aa);font-size:12px}',
      '@media (max-width:640px){.bd-page{padding:16px 14px 32px}}',
      '@media (prefers-reduced-motion:reduce){.bd-btn{transition:none}}',
    ].join('\n');

    function StudioIcon(props) {
      const s = (props && props.size) || 18;
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' },
        h('path', { d: 'M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1v13c-3-1-6-1-9 1-3-2-6-2-9-1z' }),
        h('path', { d: 'M12 6.5v13' }));
    }

    function apply(ctx) {
      let lang = /^en\b/i.test(navigator.language) ? 'en' : 'zh';
      const listeners = new Set();
      ctx.inject(['locale'], (c) => {
        const push = (snap) => { lang = snap.active === 'en' ? 'en' : 'zh'; listeners.forEach((fn) => fn(lang)); };
        push(c.locale.getSnapshot());
        c.on('locale/change', push);
      });
      const LABEL = { zh: '设计工坊', en: 'Design Studio' };

      function StudioPanel() {
        const [l, setL] = React.useState(lang);
        const [state, setState] = React.useState({ status: 'loading' });
        const [notice, setNotice] = React.useState('');
        React.useEffect(() => {
          const fn = (v) => setL(v);
          listeners.add(fn);
          return () => listeners.delete(fn);
        }, []);
        const load = React.useCallback(() => {
          setState({ status: 'loading' });
          fetch(CATALOG + '?lang=' + encodeURIComponent(l), { cache: 'no-store' })
            .then((r) => r.json().then((b) => ({ ok: r.ok, b })))
            .then(({ ok, b }) => { if (!ok || b.ok === false) throw new Error((b && b.error) || ('HTTP')); setState({ status: 'ready', data: b }); })
            .catch((e) => setState({ status: 'error', message: String((e && e.message) || e) }));
        }, [l]);
        React.useEffect(() => { load(); }, [load]);
        const t = (k) => say(l, k);
        const fail = (m) => setNotice(t('startFailed') + m);
        const doStart = (prompt) => {
          try { ctx.uiWorkspace.startSession(undefined, { prompt, whenDraftExists: 'replace' }); setNotice(t('started')); }
          catch (err) { fail(String((err && err.message) || err)); }
        };
        const removeWork = (id) => {
          fetch('/better-design/api/works/remove', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id }) }).then(() => load()).catch(() => {});
        };
        const collectVoice = () => {
          fetch('/better-design/api/voice/collect', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ lang: l }) })
            .then((r) => r.json()).then((r) => { if (r.prompt) doStart(r.prompt); else setNotice(t('collected') + ' · ' + (r.messages || 0)); })
            .catch((e) => setNotice(String(e)));
        };
        if (state.status === 'loading') return h('div', { className: 'bd-page' }, h('style', {}, CSS), h('p', { role: 'status', className: 'bd-note' }, t('loading')));
        if (state.status === 'error') return h('div', { className: 'bd-page' }, h('style', {}, CSS), h('div', { role: 'alert', className: 'bd-err' }, t('loadFail') + '：' + state.message, ' ', h('button', { type: 'button', className: 'bd-btn', onClick: load }, t('retry'))));
        const d = state.data;
        const skills = d.skills || [];
        const recipes = d.recipes || [];
        const works = d.works || [];
        return h('div', { className: 'bd-page' },
          h('style', {}, CSS),
          h('header', { className: 'bd-head' }, h('h1', { className: 'bd-h1' }, t('title')), h('p', { className: 'bd-sub' }, t('sub')), h('span', { className: 'bd-ver' }, 'v' + (d.version || ''))),
          h('section', { className: 'bd-sec' },
            h('h2', { className: 'bd-h2' }, t('start')),
            h('div', { className: 'bd-cards' }, skills.map((s) => h('article', { key: s.name, className: 'bd-card' },
              h('h3', { className: 'bd-card-title' }, s.title),
              h('p', { className: 'bd-card-text' }, s.blurb),
              h('button', { type: 'button', className: 'bd-btn primary', onClick: () => doStart(s.starter) }, t('start')))))),
          h('details', { className: 'bd-fold' },
            h('summary', { className: 'bd-sum' }, t('moreWorkflows') + ' · ' + recipes.length),
            h('ul', { className: 'bd-list' }, recipes.map((r) => h('li', { key: r.id, className: 'bd-item' },
              h('div', { className: 'bd-itemtext' }, h('strong', {}, r.title), h('span', { className: 'bd-dim' }, ' — ' + r.summary)),
              h('button', { type: 'button', className: 'bd-btn', onClick: () => doStart(r.prompt) }, t('useWorkflow')))))),
          h('details', { className: 'bd-fold' },
            h('summary', { className: 'bd-sum' }, t('moreWorks') + ' · ' + works.length),
            works.length ? h('ul', { className: 'bd-list' }, works.map((w) => h('li', { key: w.id, className: 'bd-item' },
              h('div', { className: 'bd-itemtext' }, h('strong', {}, w.title), h('span', { className: 'bd-dim' }, ' · ' + (w.skill || ''))),
              h('button', { type: 'button', className: 'bd-btn', onClick: () => doStart(w.next) }, t('copyDraft')),
              h('button', { type: 'button', className: 'bd-btn ghost', onClick: () => removeWork(w.id) }, t('remove')))))
              : h('p', { className: 'bd-note' }, t('noWorks'))),
          h('details', { className: 'bd-fold' },
            h('summary', { className: 'bd-sum' }, t('moreVoice')),
            h('div', { className: 'bd-row' },
              h('button', { type: 'button', className: 'bd-btn', onClick: () => doStart('/guizang-voice 从我的对话里学习我的语气。') }, t('learnChat')),
              h('button', { type: 'button', className: 'bd-btn', onClick: () => doStart((d.voice && d.voice.prompts && d.voice.prompts.articles) || '/guizang-voice 用我写过的文章补充我的语气档案：\n\n') }, t('learnArticles')),
              h('button', { type: 'button', className: 'bd-btn ghost', onClick: collectVoice }, t('collect'))),
            d.voice && d.voice.exists ? h('pre', { className: 'bd-voice' }, d.voice.text) : h('p', { className: 'bd-note' }, t('noVoice'))),
          h('details', { className: 'bd-fold' },
            h('summary', { className: 'bd-sum' }, t('moreTools')),
            h('p', { className: 'bd-note' }, skills.map((s) => '/' + s.name).join('  ')),
            h('p', { className: 'bd-note' }, 'design: ' + ((d.tools && d.tools.design) || []).join(', ')),
            h('p', { className: 'bd-note' }, 'design_library: ' + ((d.tools && d.tools.library) || []).join(', '))),
          notice ? h('p', { className: 'bd-toast', role: 'status' }, notice) : null);
      }

      ctx.slots.inject('sidebar.panellist', () =>
        ctx.slots.register({ name: 'sidebar.panellist', id: PANEL, order: 6, label: () => LABEL[lang] }, StudioIcon));
      ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: PANEL }, StudioPanel));
    }

    exports.isPlugin = true;
    exports.inject = ['slots', 'uiWorkspace'];
    exports.apply = apply;
    return module.exports;
  },
});
