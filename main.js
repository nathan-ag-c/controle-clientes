/* Casca do app de computador (Electron).
 * Login Google pelo fluxo de "app para computador": abre o navegador padrão do Windows, o Google
 * devolve um código para um endereço local temporário (127.0.0.1) e o app troca esse código por
 * um token. O token de renovação fica guardado criptografado (safeStorage / DPAPI do Windows). */
const { app, BrowserWindow, shell, ipcMain, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs');
const http = require('http');
const crypto = require('crypto');

const SCOPES = 'openid email profile https://www.googleapis.com/auth/spreadsheets';
const CFG = (() => { // lê web/config.js (gerado pelo GitHub Actions)
  try { const t = fs.readFileSync(path.join(__dirname, 'web', 'config.js'), 'utf8'); return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); }
  catch { return {}; }
})();
const ARQ = () => path.join(app.getPath('userData'), 'conta-google.bin');
let win = null, conta = null, acesso = null, cancelarLogin = null; // conta: {refresh, email, nome}; acesso: {token, exp}

/* ---------- conta salva ---------- */
function carregarConta() {
  try {
    const buf = fs.readFileSync(ARQ());
    const txt = safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(buf) : buf.toString('utf8');
    conta = JSON.parse(txt);
  } catch { conta = null; }
}
function salvarConta() {
  const txt = JSON.stringify(conta);
  fs.writeFileSync(ARQ(), safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(txt) : Buffer.from(txt, 'utf8'));
}
function apagarConta() { conta = null; acesso = null; try { fs.unlinkSync(ARQ()); } catch { /* já não existia */ } }

/* ---------- OAuth ---------- */
async function postToken(params) {
  const body = new URLSearchParams({ client_id: CFG.desktopClientId, ...(CFG.desktopClientSecret ? { client_secret: CFG.desktopClientSecret } : {}), ...params });
  const r = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error_description || j.error || 'Falha no login (' + r.status + ')'); e.codigo = j.error; throw e; }
  return j;
}
async function perfil(token) {
  const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + token } });
  return r.ok ? r.json() : {};
}
const b64url = (b) => b.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

function login() {
  if (cancelarLogin) cancelarLogin();
  return new Promise((resolve) => {
    const verifier = b64url(crypto.randomBytes(32));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    let terminou = false;
    const fim = (res) => { if (terminou) return; terminou = true; clearTimeout(timer); cancelarLogin = null; server.close(); resolve(res); if (win) { if (win.isMinimized()) win.restore(); win.focus(); } };
    const pagina = (ok, msg) => `<!doctype html><meta charset="utf-8"><title>Controle de Clientes</title><body style="font-family:system-ui;text-align:center;padding:60px;color:#134e4a">
      <h2>${ok ? '✅ Pronto!' : '⚠️ Não deu certo'}</h2><p>${msg}</p></body>`;

    const server = http.createServer(async (req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname !== '/') { res.writeHead(404); return res.end(); }
      const code = u.searchParams.get('code'), err = u.searchParams.get('error');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (err || u.searchParams.get('state') !== state || !code) {
        res.end(pagina(false, 'Pode fechar esta aba e tentar de novo no app.'));
        return fim({ logado: false, erro: err === 'access_denied' ? 'Você cancelou o login ou não deu permissão.' : 'O login não foi concluído. Tente de novo.' });
      }
      try {
        const t = await postToken({ code, code_verifier: verifier, grant_type: 'authorization_code', redirect_uri: redirect });
        if (!(t.scope || '').includes('spreadsheets')) {
          res.end(pagina(false, 'Faltou marcar a permissão de planilhas. Feche esta aba e tente de novo no app.'));
          return fim({ logado: false, erro: 'Na tela do Google, marque a permissão de ver e editar planilhas. Sem ela o app não funciona.' });
        }
        const p = await perfil(t.access_token);
        conta = { refresh: t.refresh_token || (conta && conta.refresh), email: p.email || '', nome: p.name || p.email || '' };
        acesso = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 };
        salvarConta();
        res.end(pagina(true, 'Login feito. Pode fechar esta aba e voltar para o Controle de Clientes.'));
        fim({ logado: true, email: conta.email, nome: conta.nome });
      } catch (e) {
        res.end(pagina(false, 'Pode fechar esta aba e tentar de novo no app.'));
        fim({ logado: false, erro: 'Falha no login: ' + e.message });
      }
    });
    let redirect = '';
    const timer = setTimeout(() => fim({ logado: false, erro: 'O tempo para fazer o login acabou. Tente de novo.' }), 5 * 60000);
    cancelarLogin = () => fim({ logado: false });
    server.listen(0, '127.0.0.1', () => {
      redirect = 'http://127.0.0.1:' + server.address().port;
      const q = new URLSearchParams({ client_id: CFG.desktopClientId, redirect_uri: redirect, response_type: 'code', scope: SCOPES,
        code_challenge: challenge, code_challenge_method: 'S256', state, access_type: 'offline', prompt: 'consent select_account' });
      shell.openExternal('https://accounts.google.com/o/oauth2/v2/auth?' + q.toString());
    });
  });
}

async function tokenValido() {
  if (acesso && acesso.exp - 60000 > Date.now()) return acesso.token;
  if (!conta || !conta.refresh) return null;
  try {
    const t = await postToken({ refresh_token: conta.refresh, grant_type: 'refresh_token' });
    acesso = { token: t.access_token, exp: Date.now() + (t.expires_in || 3600) * 1000 };
    return acesso.token;
  } catch (e) {
    if (e.codigo === 'invalid_grant') { apagarConta(); return null; } // acesso revogado ou expirado
    throw e;
  }
}

/* ---------- IPC (o que a tela pode pedir) ---------- */
const PERMITIDO = /^https:\/\/sheets\.googleapis\.com\/v4\/spreadsheets\//;
ipcMain.handle('auth:status', () => conta && conta.refresh ? { logado: true, email: conta.email, nome: conta.nome } : { logado: false });
ipcMain.handle('auth:login', () => login());
ipcMain.handle('auth:cancelar', () => { if (cancelarLogin) cancelarLogin(); });
ipcMain.handle('auth:logout', async () => {
  const r = conta && conta.refresh;
  apagarConta();
  if (r) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(r), { method: 'POST' }).catch(() => {});
});
ipcMain.handle('api:request', async (_e, method, url, body) => {
  if (!PERMITIDO.test(url)) return { status: 400, data: { error: { message: 'Endereço não permitido' } } };
  let token;
  try { token = await tokenValido(); } catch { return { erroRede: true }; }
  if (!token) return { precisaLogin: true };
  try {
    let r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body || undefined });
    if (r.status === 401) { acesso = null; token = await tokenValido(); if (!token) return { precisaLogin: true };
      r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, body: body || undefined }); }
    const data = await r.json().catch(() => null);
    return { status: r.status, data };
  } catch { return { erroRede: true }; }
});

/* ---------- janela ---------- */
function createWindow() {
  win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 900, minHeight: 600,
    title: 'Controle de Clientes', backgroundColor: '#f4f6f7', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, preload: path.join(__dirname, 'preload.js') }
  });
  win.setMenuBarVisibility(false);
  // links externos (WhatsApp, etc.) abrem no navegador padrão do Windows
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.on('closed', () => { win = null; });
  win.loadFile(path.join(__dirname, 'web', 'index.html'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    carregarConta();
    createWindow();
    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
