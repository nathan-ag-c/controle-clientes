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
const G = { cfg: { webClientId: 'web-id.apps.googleusercontent.com' }, sheets: null, ids: null, planilhas: {}, conta: 'amigo@gmail.com', proibido: false, chamadas: 0, criadas: 0 };
const donoDoToken = (auth) => (/^Bearer tok-([^-]+@[^-]+)-/.exec(auth || '') || [])[1];
const colNum = (l) => l.split('').reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0);
function parse(r) {
  r = decodeURIComponent(r); const [aba, ref] = r.split('!'); const g = G.sheets[aba];
  if (!g) throw new Error('aba ' + aba);
  if (!ref) return { aba, r0: 0, r1: Infinity, c0: 0, c1: Infinity };
  let m;
  if ((m = /^(\d+):(\d+)$/.exec(ref))) return { aba, r0: m[1] - 1, r1: m[2] - 1, c0: 0, c1: Infinity };
  if ((m = /^([A-Z]+)(\d+):([A-Z]+)$/.exec(ref))) return { aba, r0: m[2] - 1, r1: Infinity, c0: colNum(m[1]) - 1, c1: colNum(m[3]) - 1 };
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
function apiSheets(method, url, body, auth) {
  G.chamadas++;
  const dono = donoDoToken(auth);
  const acessivel = (P) => P && !P.lixo && (P.dono === dono || ((P.compart || []).includes(dono) && (P.escolhido || []).includes(dono)));
  if (url.startsWith('https://www.googleapis.com/drive/v3/')) { // Drive: só arquivos criados pelo app ou escolhidos no seletor
    const u2 = new URL(url); const path = u2.pathname.replace('/drive/v3/', '');
    let mm;
    if ((mm = /^__picker\/(.+)$/.exec(path))) { const P = G.planilhas[mm[1]]; if (P && (P.compart || []).includes(dono)) (P.escolhido = P.escolhido || []).push(dono); return [200, {}]; }
    if (path === 'files' && method === 'GET') {
      const q = u2.searchParams.get('q'); let lista = Object.entries(G.planilhas).filter(([, P]) => acessivel(P) && !P.publica);
      if ((mm = /name='([^']+)'/.exec(q))) lista = lista.filter(([, P]) => P.titulo === mm[1]);
      if ((mm = /appProperties has \{ key='usuario' and value='([^']+)' \}/.exec(q))) lista = lista.filter(([, P]) => (P.app || {}).usuario === mm[1]);
      return [200, { files: lista.map(([id, P]) => ({ id, name: P.titulo, appProperties: P.app })) }];
    }
    if ((mm = /^files\/([^/]+)$/.exec(path))) { const P = G.planilhas[mm[1]]; if (!acessivel(P)) return [404, { error: { message: 'File not found' } }];
      if (method === 'PATCH') { P.app = Object.assign(P.app || {}, body.appProperties); return [200, { id: mm[1] }]; }
      return [200, { id: mm[1], appProperties: P.app || {} }]; }
    if ((mm = /^files\/([^/]+)\/permissions(?:\/(.+))?$/.exec(path))) { const P = G.planilhas[mm[1]]; if (!P || P.dono !== dono) return [403, { error: { message: 'no' } }];
      P.compart = P.compart || [];
      if (method === 'POST') { P.compart.push(body.emailAddress); return [200, { id: 'perm-' + body.emailAddress }]; }
      if (method === 'GET') return [200, { permissions: [{ id: 'owner', emailAddress: P.dono, role: 'owner' }, ...P.compart.map((e) => ({ id: 'perm-' + e, emailAddress: e, role: 'writer' }))] }];
      if (method === 'DELETE') { P.compart = P.compart.filter((e) => 'perm-' + e !== mm[2]); P.escolhido = (P.escolhido || []).filter((e) => 'perm-' + e !== mm[2]); return [204, null]; }
    }
    return [400, { error: { message: 'drive não simulado ' + method + ' ' + path } }];
  }
  if (method === 'POST' && /\/v4\/spreadsheets$/.test(new URL(url).pathname)) {
    const id = 'PLAN_' + (++G.criadas) + '_abcdefghijklmnopqrstuvwxyz'; const p = { dono, titulo: body.properties.title, sheets: {}, ids: {} };
    body.sheets.forEach((s2, i) => { p.sheets[s2.properties.title] = []; p.ids[s2.properties.title] = i * 10 + 1; });
    G.planilhas[id] = p; return [200, { spreadsheetId: id }];
  }
  const pid = /\/v4\/spreadsheets\/([^/:?]+)/.exec(new URL(url).pathname)[1]; const P = G.planilhas[pid];
  if (!P || P.lixo) return [404, { error: { message: 'Requested entity was not found.' } }];
  const comChave = new URL(url).searchParams.get('key');
  if (comChave) { assert.ok(!auth, 'leitura pública vai sem token'); if (!(P.publica && method === 'GET' && comChave === 'KEY')) return [403, { error: { message: 'no' } }]; }
  else if (!acessivel(P)) return [P.dono === dono ? 404 : 403, { error: { message: 'The caller does not have permission' } }];
  G.sheets = P.sheets; G.ids = P.ids;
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
  if (method === 'POST' && (m = /^\/values\/(.+):clear$/.exec(rest))) { const pr = parse(m[1]); const g = G.sheets[pr.aba];
    for (let i = pr.r0; i < Math.min(g.length, pr.r1 + 1); i++) if (g[i]) for (let j = pr.c0; j <= Math.min(pr.c1, (g[i].length || 1) - 1); j++) g[i][j] = '';
    return [200, {}]; }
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
  const rotas = []; const rota = (pat, fn) => { rotas.push([pat, fn]); return ctx.route(pat, fn); };
  await rota('**/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.APP_CONFIG=' + JSON.stringify(G.cfg) + ';' }));
  await rota('https://accounts.google.com/**', (r) => { // "Google" aprova e devolve o token
    const q = new URL(r.request().url()).searchParams; promptsVistos.push(q.get('prompt'));
    assert.strictEqual(q.get('redirect_uri'), BASE); assert.strictEqual(q.get('response_type'), 'token');
    assert.ok(q.get('scope').includes('drive.file') && !q.get('scope').includes('auth/spreadsheets'));
    const h = new URLSearchParams({ access_token: 'tok-' + G.conta + '-' + Date.now(), expires_in: '3599', token_type: 'Bearer', state: q.get('state'), scope: q.get('scope') });
    r.fulfill({ status: 302, headers: { location: BASE + '#' + h.toString() } });
  });
  await rota('https://www.googleapis.com/oauth2/v3/userinfo', (r) => { const e = donoDoToken(r.request().headers().authorization);
    r.fulfill({ contentType: 'application/json', body: JSON.stringify({ email: e, name: e.split('@')[0].replace(/^./, (c) => c.toUpperCase()) }) }); });
  await rota('https://oauth2.googleapis.com/revoke**', (r) => r.fulfill({ body: '' }));
  await rota('https://apis.google.com/js/api.js', (r) => r.fulfill({ contentType: 'text/javascript', body: `
    window.gapi = { load: (n, o) => setTimeout(o.callback, 10) };
    window.google = { picker: { ViewId: { SPREADSHEETS: 's' }, DocsViewMode: { LIST: 'l' }, Action: { PICKED: 'picked', CANCEL: 'cancel' },
      DocsView: function () { this.setMode = this.setQuery = this.setIncludeFolders = this.setOwnedByMe = () => this; },
      PickerBuilder: function () { const b = this; let cb, tok; ['addView', 'setDeveloperKey', 'setAppId', 'setLocale', 'setTitle'].forEach((k) => { b[k] = () => b; });
        b.setOAuthToken = (t) => { tok = t; return b; }; b.setCallback = (c) => { cb = c; return b; };
        b.build = () => ({ setVisible: async () => { window.__pickerUsado = true; const id = window.__escolher;
          if (!id) return cb({ action: 'cancel' });
          await fetch('https://www.googleapis.com/drive/v3/__picker/' + id, { headers: { Authorization: 'Bearer ' + tok } });
          cb({ action: 'picked', docs: [{ id }] }); } }); } } };` }));
  const google = (r) => {
    const req = r.request(); assert.ok(/^Bearer tok-/.test(req.headers().authorization) || new URL(req.url()).searchParams.get('key'), 'sem token');
    let body = null; try { body = req.postDataJSON(); } catch { /* */ }
    const [status, json] = apiSheets(req.method(), req.url(), body, req.headers().authorization);
    r.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  };
  await rota('https://sheets.googleapis.com/**', google); await rota('https://www.googleapis.com/drive/**', google);
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept());
  p.on('console', (m) => m.type() === 'error' && !/401|403|404/.test(m.text()) && errs.push(m.text()));

  // 0) sessão salva de versão antiga (sem drive.file) é descartada: tenta renovar em vez de usar
  await p.goto(BASE + '#/clientes'); promptsVistos = [];
  await p.evaluate(() => { localStorage.mc_auth = JSON.stringify({ token: 'tok-velho', exp: Date.now() + 3000000, email: 'amigo@gmail.com', nome: 'Amigo' }); });
  await p.goto('about:blank'); await p.goto(BASE + '#/clientes'); await p.waitForSelector('#view h1');
  assert.deepStrictEqual(promptsVistos, ['none'], 'renovou o login por causa da permissão antiga');
  await p.evaluate(() => localStorage.clear()); G.planilhas = {}; G.criadas = 0;

  // 1) primeira vez: tela de login → Google → volta logado
  await p.goto('about:blank'); await p.goto(BASE + '#/clientes');
  await p.waitForSelector('#authBtn'); if (process.env.SHOTS) await p.screenshot({ path: process.env.SHOTS + '/login-iphone.png' }); assert.ok((await p.innerText('.auth-card')).includes('Entrar com Google'));
  await p.click('#authBtn');
  await p.waitForSelector('#view h1'); await p.waitForFunction(() => !document.getElementById('authScreen'));
  assert.ok(!p.url().includes('access_token'), 'token não pode ficar no endereço');
  assert.ok(p.url().endsWith('#/clientes'), 'volta para a tela onde estava: ' + p.url());
  assert.strictEqual(Object.keys(G.planilhas).length, 1, 'criou a planilha da conta'); const ID_A = Object.keys(G.planilhas)[0];
  assert.strictEqual(G.planilhas[ID_A].dono, 'amigo@gmail.com');
  assert.deepStrictEqual(Object.keys(G.sheets).sort(), ['Clientes', 'Config', 'Lancamentos']);
  assert.strictEqual(cabDe('Clientes')[0], 'id'); assert.ok(cabDe('Lancamentos').includes('cliente'));

  // 2) planilha vazia → importar dados da planilha antiga
  await p.goto(BASE + '#/'); await p.waitForSelector('#impArq', { state: 'attached' });
  const REAL = path.resolve(__dirname, '../dados-privados/seed.js'); global.window = {}; require(REAL);
  await p.setInputFiles('#impArq', { name: 'dados-migrados.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(global.window.SEED)) });
  await p.waitForSelector('.panel.danger', { timeout: 15000 });
  assert.strictEqual(G.sheets.Clientes.length, 77); await p.waitForSelector('#toast:has-text("Mensalidades de")'); assert.strictEqual(G.sheets.Lancamentos.length, 1 + 76 + 76, 'importados + mês atual gerado sozinho'); assert.ok(G.sheets.Config.some((l) => l && l[0] === 'mesesGerados'));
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
  const lid = 'm-' + alvo + '-' + (await p.evaluate(() => Core.mesAtual())); assert.ok(linhaDe('Lancamentos', lid), 'mensalidade do mês gerada com id fixo');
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
  await p.waitForSelector('#toast.err'); assert.ok((await p.innerText('#toast')).includes('permissão'));
  G.proibido = false;

  // 11) sair
  await p.click('[data-act=sair]'); await p.waitForSelector('#authBtn');

  // 12) OUTRA pessoa entra no mesmo aparelho: ganha a própria planilha, vazia, sem ver os clientes da primeira
  G.conta = 'socio@gmail.com';
  await p.click('#authBtn'); await p.waitForSelector('#view h1'); await p.waitForFunction(() => !document.getElementById('authScreen'));
  assert.strictEqual(Object.keys(G.planilhas).length, 2); const ID_B = Object.keys(G.planilhas)[1];
  assert.strictEqual(G.planilhas[ID_B].dono, 'socio@gmail.com');
  await p.goto(BASE + '#/'); await p.waitForSelector('#impArq', { state: 'attached' }); // planilha vazia
  await p.click('nav a[data-r=clientes]'); await p.click('.chip:has-text("Todos")');
  assert.ok((await p.innerText('#cliLista')).includes('Nenhum cliente'), 'não vê os clientes da outra conta');
  await p.click('[data-act=novoCliente]'); await p.fill('dialog [name=nome]', 'Cliente do Sócio'); await p.fill('dialog [name=valor]', '50');
  await p.click('dialog button.primary'); await p.waitForSelector('h1:has-text("Cliente do Sócio")');
  assert.strictEqual(G.planilhas[ID_B].sheets.Clientes.length, 2); assert.strictEqual(G.planilhas[ID_A].sheets.Clientes.length, 76, 'planilha da outra conta intacta');

  // 13) primeira pessoa num APARELHO NOVO (ex.: iPhone): acha a planilha que já existe pelo Drive, não cria outra
  G.conta = 'amigo@gmail.com';
  const ctx3 = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
  for (const [pat, fn] of rotas) await ctx3.route(pat, fn);
  const n = await ctx3.newPage(); n.on('pageerror', (e) => errs.push(e.message)); n.on('dialog', (d) => d.accept());
  await n.goto(BASE); await n.click('#authBtn'); await n.waitForFunction(() => !document.getElementById('authScreen'));
  await n.click('nav a[data-r=clientes]'); await n.click('.chip:has-text("Todos")'); await n.waitForSelector('#cliLista .row');
  assert.strictEqual(await n.locator('#cliLista .row').count(), 75); assert.strictEqual(Object.keys(G.planilhas).length, 2, 'não criou planilha nova');

  // 14) se a pessoa apagar a planilha no Drive, o app cria outra em vez de travar
  G.planilhas[ID_A].lixo = true;
  await n.goto('about:blank'); await n.goto(BASE); await n.waitForSelector('#impArq', { state: 'attached' });
  assert.strictEqual(Object.keys(G.planilhas).length, 3);

  // ===== CONTROLE DE ACESSO =====
  G.cfg = { webClientId: 'web-id.apps.googleusercontent.com', admins: ['amigo@gmail.com'], apiKey: 'KEY', acessosId: '' };
  async function pagina(conta) {
    const c = await b.newContext({ viewport: { width: 390, height: 844 }, isMobile: true });
    for (const [pat, fn] of rotas) await c.route(pat, fn);
    const pg = await c.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('dialog', (d) => d.accept());
    G.conta = conta; await pg.goto(BASE); await pg.click('#authBtn'); return pg;
  }
  // A1) quem não foi liberado não tem planilha compartilhada: fica na tela de escolha, sem nada para escolher
  const s1 = await pagina('socio@gmail.com');
  await s1.waitForSelector('#authScreen:has-text("Acesso não liberado")');
  assert.ok((await s1.innerText('#authScreen')).includes('administrador(a)'));
  // A2) administrador(a) vê "Acessos", cria a lista pública e libera o sócio
  const ad = await pagina('amigo@gmail.com'); await ad.waitForFunction(() => !document.getElementById('authScreen'));
  await ad.waitForSelector('#navAcessos:visible', { timeout: 8000 });
  await ad.click('#navAcessos'); await ad.click('[data-act=acCriarLista]'); await ad.waitForSelector('.codigo');
  const idLista = (await ad.innerText('.codigo')).trim(); assert.ok(G.planilhas[idLista]);
  G.planilhas[idLista].publica = true; G.cfg.acessosId = idLista; // = compartilhar "qualquer pessoa com o link" + variável ACESSOS_ID
  const adminP = Object.keys(G.planilhas).find((k) => G.planilhas[k].dono === 'amigo@gmail.com' && G.planilhas[k].sheets.Acessos);
  G.planilhas[adminP].sheets.Acessos.push(['antes@gmail.com', 'Antes', '2026-12-14']); // liberado antes de a lista existir
  await ad.reload(); await ad.waitForSelector('#fAc'); await ad.waitForTimeout(500);
  assert.strictEqual(G.planilhas[idLista].sheets.lista.filter((r) => r && r[0]).length, 1, 'ao abrir Acessos a lista pública é sincronizada');
  await ad.click('[data-act=acDel][data-e="antes@gmail.com"]'); await ad.waitForSelector('#toast:has-text("Acesso retirado")'); await ad.waitForTimeout(300);
  assert.strictEqual(await ad.locator('[data-act=acCriarLista]').count(), 0);
  await ad.fill('#fAc [name=nome]', 'Sócio'); await ad.fill('#fAc [name=email]', ' Socio@Gmail.com '); await ad.click('#fAc button');
  await ad.waitForSelector('#acLista :text("socio@gmail.com")'); if (process.env.SHOTS) await ad.screenshot({ path: process.env.SHOTS + '/acessos.png', fullPage: true });
  const linhaS = G.planilhas[Object.keys(G.planilhas).find((k) => G.planilhas[k].dono === 'amigo@gmail.com' && G.planilhas[k].sheets.Acessos)].sheets.Acessos.find((l) => l && l[0] === 'socio@gmail.com');
  const codSocio = linhaS[4];
  assert.ok(/^[A-Za-z0-9!#$%&*?]{6}$/.test(codSocio), 'código de 6 caracteres: ' + codSocio);
  assert.deepStrictEqual(G.planilhas[idLista].sheets.lista.filter((r) => r && r[0]).map((r) => r[0]), [codSocio], 'lista pública só com o código');
  assert.ok(await ad.locator(`.cod:text("${codSocio}")`).count(), 'código aparece na tela Acessos');
  assert.ok(!JSON.stringify(G.planilhas[idLista].sheets).includes('socio@'), 'lista pública não tem e-mail');
  const adminPlan = Object.keys(G.planilhas).find((k) => G.planilhas[k].dono === 'amigo@gmail.com' && G.planilhas[k].sheets.Acessos);
  assert.ok(adminPlan && G.planilhas[adminPlan].sheets.Acessos[1][0] === 'socio@gmail.com', 'e-mails ficam na planilha privada do(a) administrador(a)');
  const [ID_S, PS] = Object.entries(G.planilhas).find(([, P]) => (P.app || {}).usuario === 'socio@gmail.com');
  assert.strictEqual(PS.dono, 'amigo@gmail.com', 'planilha do sócio fica no Drive do(a) administrador(a)');
  assert.strictEqual(PS.titulo, 'Controle de Clientes – Sócio'); assert.deepStrictEqual(PS.compart, ['socio@gmail.com']);
  assert.strictEqual(G.planilhas[adminPlan].sheets.Acessos[1][3], ID_S, 'guarda o ID da planilha na lista privada');
  await ad.fill('#fAc [name=email]', 'socio@gmail.com'); await ad.click('#fAc button'); await ad.waitForSelector('#toast.err:has-text("já tem acesso")');
  // A3) sócio entra: escolhe no seletor a planilha compartilhada (uma vez) e usa ela
  await s1.reload(); await s1.waitForSelector('#authScreen:has-text("Acesso não liberado")', { timeout: 10000 });
  await s1.evaluate((id) => { window.__escolher = id; }, adminPlan); await s1.click('#authBtn'); // escolhe a planilha errada
  await s1.waitForSelector('.auth-err'); assert.ok(await s1.locator('#authScreen:has-text("Acesso não liberado")').count());
  await s1.evaluate((id) => { window.__escolher = id; }, ID_S); await s1.click('#authBtn');
  await s1.waitForFunction(() => !document.getElementById('authScreen'), null, { timeout: 10000 });
  await s1.goto(BASE + '#/'); await s1.waitForSelector('#impArq', { state: 'attached' }); // planilha nova, vazia
  await s1.click('nav a[data-r=clientes]'); await s1.click('[data-act=novoCliente]'); await s1.fill('dialog [name=nome]', 'Cliente na planilha da Admin');
  await s1.fill('dialog [name=valor]', '40'); await s1.click('dialog button.primary'); await s1.waitForSelector('h1:has-text("Cliente na planilha da Admin")');
  assert.strictEqual(PS.sheets.Clientes[1][1], 'Cliente na planilha da Admin', 'dado gravado na planilha do Drive do(a) administrador(a)');
  assert.strictEqual(await s1.locator('#navAcessos:visible').count(), 0, 'sócio não vê a tela Acessos');
  // aparelho novo do sócio: acha a planilha sem precisar escolher de novo
  const s2 = await pagina('socio@gmail.com'); await s2.waitForFunction(() => !document.getElementById('authScreen'), null, { timeout: 10000 });
  assert.ok(!(await s2.evaluate(() => window.__pickerUsado)), 'não abriu o seletor de novo');
  await s2.click('nav a[data-r=clientes]'); await s2.click('.chip:has-text("Todos")'); await s2.waitForSelector('#cliLista .row');
  assert.ok((await s2.innerText('#cliLista')).includes('Cliente na planilha da Admin'));
  // A4) estranho não passa da escolha de planilha (não tem nenhuma compartilhada)
  const e1 = await pagina('estranho@gmail.com'); await e1.waitForSelector('#authScreen:has-text("Acesso não liberado")');
  await e1.evaluate((id) => { window.__escolher = id; }, ID_S); await e1.click('#authBtn'); await e1.waitForSelector('.auth-err'); // nem escolhendo a do sócio
  // A4b) se o código da planilha não estiver na lista pública, bloqueia
  G.planilhas[idLista].sheets.lista[0][0] = 'XXXXXX'; await s2.reload(); await s2.waitForSelector('#authScreen:has-text("Acesso não liberado")');
  G.planilhas[idLista].sheets.lista[0][0] = codSocio; await s2.reload(); await s2.waitForFunction(() => !document.getElementById('authScreen'), null, { timeout: 10000 });
  // A5) administrador(a) retira o acesso do sócio → ele é barrado na próxima conferência
  await ad.click('[data-act=acDel][data-e="socio@gmail.com"]'); await ad.waitForSelector('#toast:has-text("Acesso retirado")');
  assert.strictEqual(G.planilhas[idLista].sheets.lista.filter((r) => r && r[0]).length, 0);
  assert.deepStrictEqual(PS.compart, [], 'compartilhamento retirado'); assert.ok(G.planilhas[ID_S], 'planilha continua com o(a) administrador(a)');
  await s1.reload(); await s1.waitForSelector('#authScreen:has-text("Acesso não liberado")');

  await b.close(); server.close();
  assert.deepStrictEqual(errs, [], 'erros no console: ' + errs.join(' | '));
  console.log('SHEETS OK');
})().catch((e) => { console.error(e); process.exit(1); });
