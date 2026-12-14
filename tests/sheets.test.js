// Teste do modo Google Sheets com um Google SIMULADO (login + API do Sheets falsos).
// Uso: node tests/sheets.test.js   (exige playwright)
const { chromium } = require('playwright'); const assert = require('assert');
const http = require('http'); const fs = require('fs'); const path = require('path');

const WEB = path.resolve(__dirname, '../web');
const TIPOS = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  let f = decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/^\/app\//, '/');
  if (f.endsWith('/')) f += 'index.html';
  const p = path.join(WEB, f);
  if (!p.startsWith(WEB) || !fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(res);
});

/* ---------- Google Sheets falso ---------- */
const G = { sheets: { Planilha1: [] }, ids: { Planilha1: 0 }, proibido: false, chamadas: 0 };
const colNum = (l) => l.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function parse(r) {
  r = decodeURIComponent(r); const [aba, ref] = r.split('!'); const g = G.sheets[aba];
  if (!g) throw new Error('aba ' + aba);
  if (!ref) return { aba, r0: 0, r1: Infinity, c0: 0, c1: Infinity };
  let m;
  if ((m = /^(\d+):(\d+)$/.exec(ref))) return { aba, r0: m[1] - 1, r1: m[2] - 1, c0: 0, c1: Infinity };
  if ((m = /^([A-Z]+):([A-Z]+)$/.exec(ref))) return { aba, r0: 0, r1: Infinity, c0: colNum(m[1]) - 1, c1: colNum(m[2]) - 1 };
  if ((m = /^([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?$/.exec(ref))) return { aba, r0: m[2] - 1, r1: (m[4] || m[2]) - 1, c0: colNum(m[1]) - 1, c1: colNum(m[3] || m[1]) - 1 };
  throw new Error('range ' + r);
}
function ler(r, colunas) {
  const p = parse(r), g = G.sheets[p.aba];
  const linhas = g.slice(p.r0, Math.min(p.r1 + 1, g.length)).map((row) => (row || []).slice(p.c0, p.c1 === Infinity ? undefined : p.c1 + 1));
  let v = linhas;
  if (colunas) { v = []; linhas.forEach((row, i) => { (row.length ? row : []).forEach((x, j) => { (v[j] = v[j] || [])[i] = x; }); }); v = v.map((c) => Array.from(c, (x) => x ?? '')); }
  while (v.length && !v[v.length - 1].some((x) => x !== '' && x != null)) v.pop();
  return { range: r, values: v.length ? v : undefined };
}
function escrever(r, values) {
  const p = parse(r), g = G.sheets[p.aba];
  values.forEach((row, i) => { const ri = p.r0 + i; g[ri] = g[ri] || []; row.forEach((x, j) => { g[ri][p.c0 + j] = x; }); });
}
function apiSheets(method, url, body) {
  G.chamadas++;
  if (G.expirar) return [401, { error: { message: 'expired' } }];
  if (G.proibido) return [403, { error: { message: 'The caller does not have permission' } }];
  const u = new URL(url); const rest = decodeURIComponent(u.pathname.replace(/^\/v4\/spreadsheets\/[^/:]+/, ''));
  if (method === 'GET' && rest === '') return [200, { sheets: Object.keys(G.sheets).map((t) => ({ properties: { title: t, sheetId: G.ids[t] } })) }];
  if (method === 'POST' && rest === ':batchUpdate') {
    const replies = body.requests.map((q) => {
      if (q.addSheet) { const t = q.addSheet.properties.title; G.sheets[t] = []; G.ids[t] = Object.keys(G.ids).length * 10; return { addSheet: { properties: { title: t, sheetId: G.ids[t] } } }; }
      if (q.deleteDimension) { const rg = q.deleteDimension.range; const t = Object.keys(G.ids).find((k) => G.ids[k] === rg.sheetId); G.sheets[t].splice(rg.startIndex, rg.endIndex - rg.startIndex); return {}; }
      return {};
    });
    return [200, { replies }];
  }
  if (method === 'GET' && rest === '/values:batchGet') return [200, { valueRanges: u.searchParams.getAll('ranges').map((r) => ler(r)) }];
  if (method === 'POST' && rest === '/values:batchUpdate') { body.data.forEach((d) => escrever(d.range, d.values)); return [200, {}]; }
  let m;
  if (method === 'POST' && (m = /^\/values\/(.+):append$/.exec(rest))) { const aba = m[1].split('!')[0]; const g = G.sheets[aba]; body.values.forEach((row) => g.push(row.slice())); return [200, {}]; }
  if (method === 'PUT' && (m = /^\/values\/(.+)$/.exec(rest))) { escrever(m[1], body.values); return [200, {}]; }
  if (method === 'GET' && (m = /^\/values\/(.+)$/.exec(rest))) return [200, ler(m[1], u.searchParams.get('majorDimension') === 'COLUMNS')];
  return [400, { error: { message: 'não simulado: ' + method + ' ' + rest } }];
}
const linhaDe = (aba, id) => G.sheets[aba].find((r) => r && r[0] === id);
const cabDe = (aba) => G.sheets[aba][0];
const campo = (aba, id, nome) => linhaDe(aba, id)[cabDe(aba).indexOf(nome)];

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const BASE = `http://127.0.0.1:${server.address().port}/app/`;
  const b = await chromium.launch(); const errs = []; let promptsVistos = [];
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ctx.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.APP_CONFIG={"webClientId":"web-id.apps.googleusercontent.com","desktopClientId":"","desktopClientSecret":"","spreadsheetId":"PLANILHA_TESTE_1234567890"};' }));
  await ctx.route('https://accounts.google.com/**', (r) => { // "Google" aprova e devolve o token
    const q = new URL(r.request().url()).searchParams; promptsVistos.push(q.get('prompt'));
    assert.strictEqual(q.get('redirect_uri'), BASE); assert.strictEqual(q.get('response_type'), 'token');
    assert.ok(q.get('scope').includes('spreadsheets'));
    const h = new URLSearchParams({ access_token: 'tok-' + Date.now(), expires_in: '3599', token_type: 'Bearer', state: q.get('state'), scope: q.get('scope') });
    r.fulfill({ status: 302, headers: { location: BASE + '#' + h.toString() } });
  });
  await ctx.route('https://www.googleapis.com/oauth2/v3/userinfo', (r) => r.fulfill({ contentType: 'application/json', body: JSON.stringify({ email: 'amigo@gmail.com', name: 'Amigo' }) }));
  await ctx.route('https://oauth2.googleapis.com/revoke**', (r) => r.fulfill({ body: '' }));
  await ctx.route('https://sheets.googleapis.com/**', (r) => {
    const req = r.request(); assert.ok(/^Bearer tok-/.test(req.headers().authorization), 'sem token');
    let body = null; try { body = req.postDataJSON(); } catch { /* */ }
    const [status, json] = apiSheets(req.method(), req.url(), body);
    r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  });
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  p.on('console', (m) => m.type() === 'error' && !/401|403|404/.test(m.text()) && errs.push(m.text()));

  // 1) primeira vez: tela de login → Google → volta logado
  await p.goto(BASE + '#/clientes');
  await p.waitForSelector('#authBtn'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/login-iphone.png' }); assert.ok((await p.innerText('.auth-card')).includes('Entrar com Google'));
  await p.click('#authBtn');
  await p.waitForSelector('#view h1'); await p.waitForFunction(() => !document.getElementById('authScreen'));
  assert.ok(!p.url().includes('access_token'), 'token não pode ficar no endereço');
  assert.ok(p.url().endsWith('#/clientes'), 'volta para a tela onde estava: ' + p.url());
  assert.deepStrictEqual(Object.keys(G.sheets).sort(), ['Clientes', 'Config', 'Lancamentos', 'Planilha1']);
  assert.strictEqual(cabDe('Clientes')[0], 'id'); assert.ok(cabDe('Lancamentos').includes('cliente'));

  // 2) planilha vazia → importar dados da planilha antiga
  await p.goto(BASE + '#/'); await p.waitForSelector('#impArq', { state: 'attached' });
  const REAL = path.resolve(__dirname, '../dados-privados/seed.js'); global.window = {}; require(REAL);
  await p.setInputFiles('#impArq', { name: 'dados-migrados.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(global.window.SEED)) });
  await p.waitForSelector('.panel.danger', { timeout: 15000 });
  assert.strictEqual(G.sheets.Clientes.length, 77); assert.strictEqual(G.sheets.Lancamentos.length, 77);
  assert.ok(await p.locator('#impArq').count() === 0);
  assert.strictEqual(campo('Lancamentos', G.sheets.Lancamentos[1][0], 'cliente') !== '', true, 'nome do cliente na aba de lançamentos');
  assert.strictEqual(campo('Clientes', 'c028', 'ativo'), 'SIM');
  const userInfo = await p.innerText('#userInfo'); assert.ok(userInfo.includes('Amigo'), userInfo);

  // 3) outra pessoa apaga uma linha lá em cima na planilha; editar cliente tem que achar a linha certa
  G.sheets.Clientes.splice(1, 1); // apaga o 1º cliente direto na planilha
  const alvo = G.sheets.Clientes[10][0]; const nomeAlvo = campo('Clientes', alvo, 'nome');
  await p.goto(BASE + '#/cliente/' + alvo); await p.waitForSelector(`h1:has-text("${nomeAlvo}")`);
  await p.fill('#obsCli', 'Paga sempre no dia 5'); await p.click('[data-act=salvarObs]'); await p.waitForSelector('#toast:not([hidden])'); await p.waitForSelector('#toast:has-text("Observação salva")');
  assert.strictEqual(campo('Clientes', alvo, 'observacao'), 'Paga sempre no dia 5');
  assert.strictEqual(campo('Clientes', alvo, 'atualizadoPor'), 'amigo@gmail.com');
  assert.strictEqual(G.sheets.Clientes.length, 76, 'não pode criar linha duplicada');

  // 4) marcar como pago
  const lid = linhaDe('Lancamentos', G.sheets.Lancamentos.find((r) => r[1] === alvo)[0])[0];
  await p.click('.row.static [data-act=pagar]'); await p.waitForTimeout(300);
  assert.strictEqual(campo('Lancamentos', lid, 'pago'), 'SIM');
  assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(campo('Lancamentos', lid, 'dataPagamento')));

  // 5) algo digitado à mão na planilha (data no formato do Sheets e "sim" minúsculo) é lido certo
  const cab = cabDe('Lancamentos'); const nova = cab.map(() => '');
  nova[cab.indexOf('id')] = 'manual1'; nova[cab.indexOf('clienteId')] = alvo; nova[cab.indexOf('referencia')] = '2026-10';
  nova[cab.indexOf('valor')] = '35,00'; nova[cab.indexOf('vencimento')] = 46305; nova[cab.indexOf('pago')] = 'não'; nova[cab.indexOf('forma')] = 'PIX';
  G.sheets.Lancamentos.push(nova);
  await p.click('nav a[data-r=config]'); await p.click('[data-act=atualizar]'); await p.waitForTimeout(300);
  await p.goto(BASE + '#/cliente/' + alvo); await p.waitForSelector('.row.static');
  const hist = await p.innerText('#view'); assert.ok(hist.toLowerCase().includes('outubro/2026') && hist.includes('10/10/2026'), 'lançamento manual: ' + hist);

  // 6) excluir lançamento
  await p.click('[data-act=delLanc][data-l=manual1]'); await p.waitForSelector('#toast:has-text("excluído")');
  assert.ok(!G.sheets.Lancamentos.find((r) => r[0] === 'manual1')); assert.ok(linhaDe('Lancamentos', lid), 'só apagou a linha certa');

  // 7) ajustes → aba Config
  await p.goto(BASE + '#/config'); await p.fill('#cfgDias', '5'); await p.click('[data-act=salvarDias]'); await p.waitForTimeout(300);
  assert.deepStrictEqual(G.sheets.Config.find((r) => r[0] === 'diasAlerta'), ['diasAlerta', 5]);
  assert.ok(await p.locator('a:has-text("Abrir a planilha")').count());

  // 8) token vencido ao abrir: renova sozinho (prompt=none) sem pedir nada
  promptsVistos = [];
  await p.evaluate(() => { const s = JSON.parse(localStorage.mc_auth); s.exp = Date.now() - 1000; localStorage.mc_auth = JSON.stringify(s); localStorage.removeItem('mc_auth_tentativa'); });
  await p.goto('about:blank'); await p.goto(BASE + '#/clientes'); await p.waitForSelector('#cliLista .row', { timeout: 10000 });
  assert.deepStrictEqual(promptsVistos, ['none']);

  // 9) token vence durante o uso: Google responde 401 → não grava, avisa e oferece "Entrar de novo"
  G.expirar = true; await p.goto(BASE + '#/config'); await p.waitForSelector('#cfgDias');
  await p.fill('#cfgDias', '7'); await p.click('[data-act=salvarDias]');
  await p.waitForSelector('#authScreen'); assert.ok((await p.innerText('#authScreen')).includes('Entrar de novo'));
  assert.ok((await p.innerText('#toast')).includes('Nada foi salvo'));
  G.expirar = false; promptsVistos = [];
  await p.click('#authBtn'); await p.waitForSelector('#cfgDias'); await p.waitForFunction(() => !document.getElementById('authScreen'));
  assert.deepStrictEqual(promptsVistos, ['select_account']); assert.ok(p.url().endsWith('#/config'));

  // 10) conta sem permissão na planilha
  G.proibido = true; await p.goto(BASE + '#/config'); await p.click('[data-act=atualizar]');
  await p.waitForSelector('#toast.err'); assert.ok((await p.innerText('#toast')).includes('não tem permissão'));
  G.proibido = false;

  // 11) sair
  await p.click('[data-act=sair]'); await p.waitForSelector('#authBtn');

  // 12) mesmo app no modo computador (.exe): login e API passam pelo main.js (aqui simulado)
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 820 } });
  await ctx2.route('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.APP_CONFIG={"webClientId":"","desktopClientId":"desk","desktopClientSecret":"s","spreadsheetId":"PLANILHA_TESTE_1234567890"};' }));
  await ctx2.exposeFunction('__api', (m, u, body) => { const [status, data] = apiSheets(m, u, body ? JSON.parse(body) : null); return { status, data }; });
  await ctx2.addInitScript(() => { let logado = false;
    window.desktopAuth = { status: async () => logado ? { logado, email: 'pc@gmail.com', nome: 'PC' } : { logado: false },
      login: async () => { await new Promise((r) => setTimeout(r, 100)); logado = true; return { logado, email: 'pc@gmail.com', nome: 'PC' }; },
      cancelar: async () => {}, logout: async () => { logado = false; }, request: (m, u, b2) => window.__api(m, u, b2) }; });
  const d = await ctx2.newPage(); d.on('pageerror', (e) => errs.push(e.message)); d.on('dialog', (x) => x.accept());
  await d.goto(BASE); await d.click('#authBtn'); await d.waitForSelector('#view h1'); await d.waitForFunction(() => !document.getElementById('authScreen'));
  await d.click('nav a[data-r=clientes]'); await d.click('.chip:has-text("Todos")'); await d.waitForSelector('#cliLista .row'); assert.strictEqual(await d.locator('#cliLista .row').count(), G.sheets.Clientes.length - 1);
  if (process.env.SHOTS) await d.screenshot({ path: process.env.SHOTS + '/pc-clientes.png' });

  await b.close(); server.close();
  assert.deepStrictEqual(errs, [], 'erros no console: ' + errs.join(' | '));
  console.log('SHEETS OK');
})().catch((e) => { console.error(e); process.exit(1); });
