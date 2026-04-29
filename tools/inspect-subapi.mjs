import { spawn } from 'node:child_process';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const chromePath = process.env.CHROME_PATH ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const email = process.env.SUBAPI_EMAIL;
const password = process.env.SUBAPI_PASSWORD;
const base = 'https://subapi.loucer.cn';
const port = 9333;
const outDir = path.resolve('subapi-inspection');

if (!email || !password) {
  throw new Error('SUBAPI_EMAIL and SUBAPI_PASSWORD are required');
}

await rm(outDir, { recursive: true, force: true });
await mkdir(outDir, { recursive: true });

const chrome = spawn(chromePath, [
  '--headless=new',
  '--disable-gpu',
  '--no-first-run',
  '--no-default-browser-check',
  `--remote-debugging-port=${port}`,
  `--user-data-dir=${path.resolve('tmp-subapi-profile')}`,
  '--window-size=1440,1000',
  `${base}/login`,
], { stdio: 'ignore' });

async function getJson(url, tries = 40) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
      last = `${res.status} ${res.statusText}`;
    } catch (error) {
      last = error.message;
    }
    await delay(250);
  }
  throw new Error(`Failed to fetch ${url}: ${last}`);
}

await getJson(`http://127.0.0.1:${port}/json/version`);
let targets = await getJson(`http://127.0.0.1:${port}/json/list`);
let target = targets.find((item) => item.type === 'page');
if (!target) {
  target = await getJson(`http://127.0.0.1:${port}/json/new?${encodeURIComponent(`${base}/login`)}`);
}
const ws = new WebSocket(target.webSocketDebuggerUrl);
let seq = 0;
const pending = new Map();
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.id && pending.has(data.id)) {
    const { resolve, reject } = pending.get(data.id);
    pending.delete(data.id);
    data.error ? reject(new Error(JSON.stringify(data.error))) : resolve(data.result);
  }
};
await new Promise((resolve) => ws.onopen = resolve);

function cdp(method, params = {}) {
  const id = ++seq;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

async function evalJs(expression, awaitPromise = false) {
  const result = await cdp('Runtime.evaluate', {
    expression,
    awaitPromise,
    returnByValue: true,
  });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

async function navigate(url) {
  await cdp('Page.navigate', { url });
  for (let i = 0; i < 30; i++) {
    await delay(500);
    const state = await evalJs('document.readyState').catch(() => '');
    const textLength = await evalJs('(document.body && document.body.innerText || "").length').catch(() => 0);
    if (state === 'complete' && textLength > 0) {
      await delay(1200);
      return;
    }
  }
}

async function screenshot(name) {
  const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  await writeFile(path.join(outDir, `${name}.png`), Buffer.from(shot.data, 'base64'));
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

await cdp('Page.enable');
await cdp('Runtime.enable');
await navigate(`${base}/login`);
for (let i = 0; i < 20; i++) {
  const ready = await evalJs('document.readyState');
  const hasBody = await evalJs('document.body && document.body.innerText.length > 0');
  const inputCount = await evalJs('document.querySelectorAll("input").length');
  if (ready === 'complete' && (hasBody || inputCount > 0)) break;
  await delay(500);
}

const loginText = await evalJs('document.body.innerText');
await writeFile(path.join(outDir, '00-login.txt'), loginText);
await screenshot('00-login');

await evalJs(`(() => {
  const set = (el, value) => {
    el.focus();
    el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const inputs = [...document.querySelectorAll('input')];
  const emailInput = inputs.find(i => /email|mail|账号|邮箱|username/i.test([i.type, i.name, i.placeholder, i.autocomplete].join(' '))) || inputs[0];
  const passwordInput = inputs.find(i => i.type === 'password') || inputs[1];
  set(emailInput, ${JSON.stringify(email)});
  set(passwordInput, ${JSON.stringify(password)});
  const buttons = [...document.querySelectorAll('button')];
  const loginButton = buttons.find(b => /登录|Login|Sign in/i.test(b.innerText)) || buttons[0];
  loginButton.click();
})()`);
await delay(5000);

const afterLogin = await evalJs('({ url: location.href, text: document.body.innerText, storage: Object.keys(localStorage) })');
await writeFile(path.join(outDir, '01-after-login.json'), JSON.stringify(afterLogin, null, 2));
await screenshot('01-after-login');

const routes = [
  '/dashboard',
  '/keys',
  '/usage',
  '/redeem',
  '/available-channels',
  '/monitor',
  '/profile',
  '/subscriptions',
  '/purchase',
  '/orders',
  '/image-studio',
  '/admin/dashboard',
  '/admin/ops',
  '/admin/users',
  '/admin/groups',
  '/admin/channels/pricing',
  '/admin/channels/monitor',
  '/admin/subscriptions',
  '/admin/accounts',
  '/admin/announcements',
  '/admin/proxies',
  '/admin/redeem',
  '/admin/promo-codes',
  '/admin/settings',
  '/admin/usage',
  '/admin/orders/dashboard',
  '/admin/orders',
  '/admin/orders/plans',
];

const summary = [];
for (const route of routes) {
  await navigate(`${base}${route}`);
  const safe = route.replace(/^\//, '').replace(/[\/:]/g, '__') || 'root';
  const info = await evalJs(`(() => {
    const buttons = [...document.querySelectorAll('button')].map(b => b.innerText.trim()).filter(Boolean).slice(0, 80);
    const inputs = [...document.querySelectorAll('input, textarea, select')].map(i => ({
      tag: i.tagName.toLowerCase(),
      type: i.type || '',
      placeholder: i.placeholder || '',
      name: i.name || '',
      text: i.innerText || ''
    })).slice(0, 80);
    const headings = [...document.querySelectorAll('h1,h2,h3,[class*=title]')].map(e => e.innerText.trim()).filter(Boolean).slice(0, 40);
    return { url: location.href, title: document.title, headings, buttons, inputs, text: (document.body && document.body.innerText || '').slice(0, 8000) };
  })()`);
  summary.push({ route, url: info.url, title: info.title, headings: info.headings, buttons: info.buttons, inputs: info.inputs });
  await writeFile(path.join(outDir, `${safe}.json`), JSON.stringify(info, null, 2));
  await screenshot(safe);
}

await writeFile(path.join(outDir, 'summary.json'), JSON.stringify(summary, null, 2));
ws.close();
chrome.kill();
console.log(JSON.stringify({ outDir, routes: summary.length, afterLoginUrl: afterLogin.url }, null, 2));
