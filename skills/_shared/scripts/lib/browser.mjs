// better-design 共享浏览器工具：用 DSH profile 里已有的 puppeteer-core + 本机 Chrome，不新增依赖。
import { createRequire } from 'node:module';
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, delimiter } from 'node:path';

export function loadPuppeteer() {
  const req = createRequire(import.meta.url);
  try { return req('puppeteer-core'); } catch {}
  const roots = [
    process.env.DSH_PROFILE_DIR && join(process.env.DSH_PROFILE_DIR, 'node_modules'),
    join(homedir(), '.dsh', 'profiles', 'desktop', 'node_modules'),
    process.cwd(),
    ...(process.env.NODE_PATH || '').split(delimiter).filter(Boolean),
  ].filter(Boolean);
  for (const name of ['puppeteer-core', 'puppeteer']) {
    for (const root of roots) {
      try { return createRequire(join(root, 'x.js'))(name); } catch {}
    }
  }
  throw new Error('找不到 puppeteer-core：需要 DSH profile 的 node_modules 或 NODE_PATH。');
}

export function chromePath() {
  const list = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe'),
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return list.find((p) => existsSync(p));
}

export async function launchBrowser() {
  const puppeteer = loadPuppeteer();
  const exe = chromePath();
  if (!exe) throw new Error('找不到 Chrome/Chromium：请设置 CHROME_PATH。');
  return puppeteer.launch({ headless: true, executablePath: exe, args: ['--no-sandbox', '--allow-file-access-from-files', '--font-render-hinting=none'] });
}
