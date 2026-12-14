// Teste do login do app de computador (main.js) sem Electron e sem Google de verdade:
// simula o Electron, o navegador do Windows e o servidor de tokens do Google.
// Uso: node tests/desktop-auth.test.js
const assert = require('assert'); const Module = require('module'); const os = require('os'); const fs = require('fs'); const path = require('path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'cc-'));
const handlers = {}; let aberto = null;
const fakeElectron = {
  app: { getPath: () => tmp, requestSingleInstanceLock: () => true, on() {}, whenReady: () => Promise.resolve(), quit() {} },
  BrowserWindow: class { static getAllWindows() { return []; } constructor() { this.webContents = { setWindowOpenHandler() {}, on() {} }; } setMenuBarVisibility() {} on() {} loadFile() {} isMinimized() { return false; } focus() {} },
  shell: { openExternal: (u) => { aberto = u; } },
  ipcMain: { handle: (n, f) => { handlers[n] = f; } },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('ENC:' + s), decryptString: (b) => b.toString().slice(4) }
};
const orig = Module._load;
Module._load = function (req, ...a) { return req === 'electron' ? fakeElectron : orig.call(this, req, ...a); };

// "Google"
const G = { tokens: 0, refreshes: 0, revogado: false, ultimoCorpo: null };
const realFetch = global.fetch;
global.fetch = async (url, o = {}) => {
  url = String(url);
  if (url.startsWith('http://127.0.0.1')) return realFetch(url, o);
  const json = (status, j) => ({ ok: status < 300, status, json: async () => j });
  if (url === 'https://oauth2.googleapis.com/token') {
    const q = new URLSearchParams(o.body.toString()); G.ultimoCorpo = q;
    assert.strictEqual(q.get('client_id'), 'desk-id'); assert.strictEqual(q.get('client_secret'), 'GOCSPX-teste');
    if (q.get('grant_type') === 'authorization_code') { assert.strictEqual(q.get('code'), 'CODIGO'); assert.ok(q.get('code_verifier').length >= 43); G.tokens++;
      return json(200, { access_token: 'at1', expires_in: 3599, refresh_token: 'rt1', scope: 'openid https://www.googleapis.com/auth/spreadsheets email' }); }
    if (q.get('grant_type') === 'refresh_token') { G.refreshes++; return G.revogado ? json(400, { error: 'invalid_grant' }) : json(200, { access_token: 'at' + (G.refreshes + 1), expires_in: 3599 }); }
  }
  if (url.startsWith('https://www.googleapis.com/oauth2/v3/userinfo')) return json(200, { email: 'amigo@gmail.com', name: 'Amigo' });
  if (url.startsWith('https://sheets.googleapis.com/')) return json(200, { ok: true, auth: o.headers.Authorization });
  if (url.startsWith('https://oauth2.googleapis.com/revoke')) return json(200, {});
  throw new Error('fetch inesperado ' + url);
};

fs.mkdirSync(path.join(tmp, 'web'));
(async () => {
  // carrega main.js com um config.js de teste
  const cfgPath = path.resolve(__dirname, '../web/config.js'); const cfgOrig = fs.readFileSync(cfgPath, 'utf8');
  fs.writeFileSync(cfgPath, 'window.APP_CONFIG = {"webClientId":"","desktopClientId":"desk-id","desktopClientSecret":"GOCSPX-teste","spreadsheetId":"X"};\n');
  try { require('../main.js'); } finally { fs.writeFileSync(cfgPath, cfgOrig); }
  await new Promise((r) => setTimeout(r, 20));
  const call = (n, ...a) => handlers[n]({}, ...a);

  assert.deepStrictEqual(await call('auth:status'), { logado: false });
  assert.deepStrictEqual(await call('api:request', 'GET', 'https://sheets.googleapis.com/v4/spreadsheets/X', null), { precisaLogin: true });
  assert.strictEqual((await call('api:request', 'GET', 'https://evil.com/', null)).status, 400, 'só fala com o Sheets');

  // login: o "navegador" abre a URL do Google e o Google redireciona de volta para o 127.0.0.1
  const p = call('auth:login');
  await new Promise((r) => setTimeout(r, 50));
  const u = new URL(aberto); const q = u.searchParams;
  assert.strictEqual(u.origin + u.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.ok(/^http:\/\/127\.0\.0\.1:\d+$/.test(q.get('redirect_uri'))); assert.strictEqual(q.get('code_challenge_method'), 'S256');
  assert.strictEqual(q.get('access_type'), 'offline'); assert.ok(q.get('scope').includes('spreadsheets'));
  const pagina = await (await realFetch(q.get('redirect_uri') + '/?state=' + q.get('state') + '&code=CODIGO&scope=x')).text();
  assert.ok(pagina.includes('Pronto'));
  assert.deepStrictEqual(await p, { logado: true, email: 'amigo@gmail.com', nome: 'Amigo' });
  assert.ok(fs.readFileSync(path.join(tmp, 'conta-google.bin')).toString().startsWith('ENC:'), 'guardado criptografado');

  // chamadas ao Sheets usam o token; quando vence, renova com o refresh token
  let r = await call('api:request', 'GET', 'https://sheets.googleapis.com/v4/spreadsheets/X', null);
  assert.strictEqual(r.data.auth, 'Bearer at1');

  // state errado (ataque) é recusado
  const p2 = call('auth:login'); await new Promise((r2) => setTimeout(r2, 50));
  const q2 = new URL(aberto).searchParams;
  await realFetch(q2.get('redirect_uri') + '/?state=ERRADO&code=CODIGO');
  assert.strictEqual((await p2).logado, false);

  // logout apaga a conta; login cancelado
  await call('auth:logout'); assert.deepStrictEqual(await call('auth:status'), { logado: false });
  assert.ok(!fs.existsSync(path.join(tmp, 'conta-google.bin')));
  const p3 = call('auth:login'); await new Promise((r3) => setTimeout(r3, 50)); await call('auth:cancelar');
  assert.deepStrictEqual(await p3, { logado: false });

  // reabrir o app: conta salva é lida e o token é renovado; acesso revogado pede login de novo
  const p4 = call('auth:login'); await new Promise((r4) => setTimeout(r4, 50));
  const q4 = new URL(aberto).searchParams; await realFetch(q4.get('redirect_uri') + '/?state=' + q4.get('state') + '&code=CODIGO'); await p4;
  delete require.cache[require.resolve('../main.js')];
  fs.writeFileSync(cfgPath, 'window.APP_CONFIG = {"webClientId":"","desktopClientId":"desk-id","desktopClientSecret":"GOCSPX-teste","spreadsheetId":"X"};\n');
  try { require('../main.js'); } finally { fs.writeFileSync(cfgPath, cfgOrig); }
  await new Promise((r5) => setTimeout(r5, 20));
  assert.strictEqual((await call('auth:status')).logado, true, 'lembra do login');
  r = await call('api:request', 'GET', 'https://sheets.googleapis.com/v4/spreadsheets/X', null);
  assert.ok(/^Bearer at\d/.test(r.data.auth) && G.refreshes >= 1, 'renovou com refresh token');
  G.revogado = true; delete require.cache[require.resolve('../main.js')];
  fs.writeFileSync(cfgPath, 'window.APP_CONFIG = {"webClientId":"","desktopClientId":"desk-id","desktopClientSecret":"GOCSPX-teste","spreadsheetId":"X"};\n');
  try { require('../main.js'); } finally { fs.writeFileSync(cfgPath, cfgOrig); }
  await new Promise((r6) => setTimeout(r6, 20));
  assert.deepStrictEqual(await call('api:request', 'GET', 'https://sheets.googleapis.com/v4/spreadsheets/X', null), { precisaLogin: true });
  assert.deepStrictEqual(await call('auth:status'), { logado: false });

  console.log('DESKTOP AUTH OK'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
