// better-design · 浏览器半边（轻量）：侧栏加一个「设计工坊」入口，主区域显示插件页面（/better-design/）。
// 页面里点技能/工作流/做同款：页面 postMessage 一段草稿，这里开一个新对话并填进输入框（不直接发送）。
window.__ModuleLoader__.load({
  id: 'better-design',
  factory: (require) => {
    const module = { exports: {} };
    const exports = module.exports;
    Object.defineProperty(exports, Symbol.toStringTag, { value: 'Module' });

    const React = require('react');
    const h = React.createElement;
    const PANEL = 'better-design';
    const SRC = '/better-design/';

    function StudioIcon(props) {
      const s = (props && props.size) || 18;
      return h('svg', { width: s, height: s, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinejoin: 'round' },
        h('path', { d: 'M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1v13c-3-1-6-1-9 1-3-2-6-2-9-1z' }),
        h('path', { d: 'M12 6.5v13' }));
    }

    function apply(ctx) {
      const frames = new Set();
      let scheme = null;
      const post = (frame) => scheme && frame.contentWindow && frame.contentWindow.postMessage({ type: 'better-design:scheme', scheme }, location.origin);
      ctx.inject(['theme'], (c) => {
        const push = (snap) => { scheme = snap.active.colorScheme; frames.forEach(post); };
        push(c.theme.getTheme());
        c.on('theme/change', push);
      });

      let lang = /^en\b/i.test(navigator.language) ? 'en' : 'zh';
      const postLang = (frame) => frame.contentWindow && frame.contentWindow.postMessage({ type: 'better-design:locale', lang }, location.origin);
      ctx.inject(['locale'], (c) => {
        const push = (snap) => { lang = snap.active; frames.forEach(postLang); };
        push(c.locale.getSnapshot());
        c.on('locale/change', push);
      });

      const LABEL = { zh: '设计工坊', en: 'Design Studio' };

      function StudioPanel() {
        const ref = React.useRef(null);
        const [src] = React.useState(() => SRC + '?lang=' + lang);
        React.useEffect(() => {
          const self = ref.current;
          if (self) frames.add(self);
          function onMessage(e) {
            const frame = ref.current;
            if (!frame || e.source !== frame.contentWindow || e.origin !== location.origin) return;
            const m = e.data;
            if (!m || m.type !== 'better-design:start' || typeof m.prompt !== 'string') return;
            try {
              ctx.uiWorkspace.startSession(undefined, { prompt: m.prompt, whenDraftExists: 'replace' });
            } catch (err) {
              console.error('[better-design] 开新对话失败', err);
              frame.contentWindow.postMessage({ type: 'better-design:start-failed', message: String((err && err.message) || err) }, location.origin);
            }
          }
          addEventListener('message', onMessage);
          return () => { removeEventListener('message', onMessage); frames.delete(self); };
        }, []);
        return h('iframe', {
          ref,
          src,
          title: LABEL[lang],
          allow: 'fullscreen',
          onLoad: (e) => { post(e.currentTarget); postLang(e.currentTarget); },
          style: { width: '100%', height: '100%', border: 0, display: 'block' },
        });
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
