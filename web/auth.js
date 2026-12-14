/* Login com a conta Google.
 *  - No computador (.exe): quem faz o login é o main.js (abre o navegador do Windows e guarda
 *    o acesso de forma criptografada). Aqui só conversamos com ele via window.desktopAuth.
 *  - No celular/navegador: redireciona para a página do Google e volta com um token de 1 hora.
 *    Quando o token vence, o app tenta renovar sozinho na próxima vez que carregar os dados.
 * Interface: Auth.modo ('desktop' | 'web' | null = demonstração), Auth.garantir(), Auth.request(),
 *            Auth.usuario(), Auth.sair(), Auth.tela() */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const SCOPES = 'openid email profile https://www.googleapis.com/auth/spreadsheets';
  const desk = window.desktopAuth;
  const forcarDemo = /[?&]demo\b/.test(location.search);
  const modo = forcarDemo ? null
    : desk ? (CFG.desktopClientId ? 'desktop' : null)
    : (CFG.webClientId && /^https?:$/.test(location.protocol) ? 'web' : null);

  const mem = {};
  const LS = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
    del: (k) => { try { localStorage.removeItem(k); } catch { delete mem[k]; } }
  };
  const ler = (k) => { try { return JSON.parse(LS.get(k) || 'null'); } catch { return null; } };
  const K_SESS = 'mc_auth', K_STATE = 'mc_auth_state', K_TENT = 'mc_auth_tentativa';
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /* ---------- tela de login (cobre o app) ---------- */
  function tela(o) {
    let el = document.getElementById('authScreen');
    if (!o) { if (el) el.remove(); return null; }
    if (!el) { el = document.createElement('div'); el.id = 'authScreen'; el.className = 'auth-screen'; document.body.appendChild(el); }
    el.innerHTML = `<div class="auth-card"><div class="logo">R$</div><h1>${esc(o.titulo)}</h1>
      ${o.texto ? `<p>${o.texto}</p>` : ''}
      ${o.campo ? `<input id="authCampo" placeholder="${esc(o.campo)}" autocomplete="off">` : ''}
      ${o.erro ? `<p class="auth-err">${esc(o.erro)}</p>` : ''}
      ${o.botao ? `<button class="btn primary" id="authBtn">${esc(o.botao)}</button>` : ''}
      ${o.botao2 ? `<button class="btn link" id="authBtn2">${esc(o.botao2)}</button>` : ''}</div>`;
    if (o.botao) document.getElementById('authBtn').onclick = () => o.onClick(document.getElementById('authCampo')?.value || '');
    if (o.botao2) document.getElementById('authBtn2').onclick = () => o.onClick2();
    return el;
  }

  /* ---------- WEB: fluxo de redirecionamento do Google ---------- */
  let sess = ler(K_SESS); // { token, exp, email, nome }
  let erroRetorno = '', silenciosoFalhou = false;
  const redirectUri = () => location.origin + location.pathname.replace(/index\.html$/, '');
  const tokenValido = () => sess && sess.token && sess.exp - 60000 > Date.now();

  function irParaGoogle(silencioso) {
    const state = Core.novoId();
    LS.set(K_STATE, JSON.stringify({ state, rota: location.hash, silencioso }));
    if (silencioso) LS.set(K_TENT, String(Date.now()));
    const p = new URLSearchParams({ client_id: CFG.webClientId, redirect_uri: redirectUri(), response_type: 'token',
      scope: SCOPES, include_granted_scopes: 'true', state, prompt: silencioso ? 'none' : 'select_account' });
    if (sess && sess.email) p.set('login_hint', sess.email);
    location.assign('https://accounts.google.com/o/oauth2/v2/auth?' + p.toString());
  }

  // volta do Google: o token chega depois do "#" no endereço. Roda antes do app.js ler a rota.
  if (modo === 'web') (function () {
    const h = location.hash.slice(1);
    if (!/(^|&)(access_token|error)=/.test(h)) return;
    const q = new URLSearchParams(h), st = ler(K_STATE);
    LS.del(K_STATE);
    history.replaceState(null, '', location.pathname + location.search + ((st && st.rota) || ''));
    if (!st || q.get('state') !== st.state) { erroRetorno = 'O login não foi concluído. Tente de novo.'; return; }
    if (q.get('error')) {
      if (st.silencioso) silenciosoFalhou = true;
      else erroRetorno = q.get('error') === 'access_denied' ? 'Você cancelou o login ou não deu permissão.' : 'O Google recusou o login (' + q.get('error') + ').';
      return;
    }
    if (!(q.get('scope') || '').includes('spreadsheets')) {
      erroRetorno = 'Na tela do Google, marque a permissão de ver e editar planilhas. Sem ela o app não funciona.';
      return;
    }
    sess = { token: q.get('access_token'), exp: Date.now() + (+q.get('expires_in') || 3600) * 1000,
      email: sess && sess.email, nome: sess && sess.nome, precisaPerfil: true };
    LS.set(K_SESS, JSON.stringify(sess)); LS.del(K_TENT);
  })();

  async function perfilWeb() {
    if (!sess.precisaPerfil && sess.email) return;
    try {
      const r = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: 'Bearer ' + sess.token } });
      if (r.ok) { const u = await r.json(); sess.email = u.email; sess.nome = u.name || u.email; }
    } catch { /* sem perfil não impede o uso */ }
    sess.precisaPerfil = false; LS.set(K_SESS, JSON.stringify(sess));
  }

  function telaEntrar(erro) {
    return new Promise(() => tela({
      titulo: 'Controle de Clientes',
      texto: sess && sess.email ? `Sua sessão terminou. Entre de novo com <b>${esc(sess.email)}</b> ou outra conta.` : 'Entre com a sua conta Google para abrir a planilha de clientes.',
      erro, botao: 'Entrar com Google', onClick: () => irParaGoogle(false)
    })); // não resolve: a página sai para o Google e volta recarregada
  }

  /* ---------- API comum ---------- */
  const Auth = {
    modo, tela, LS,

    /* Garante que há login. No navegador, se o token venceu, tenta renovar sem perguntar nada. */
    async garantir() {
      if (modo === 'desktop') {
        const st = await desk.status();
        if (st.logado) { Auth._u = st; return; }
        return new Promise((resolve) => {
          const mostrar = (erro) => tela({ titulo: 'Controle de Clientes', texto: 'Entre com a sua conta Google para abrir a planilha de clientes.',
            erro, botao: 'Entrar com Google', onClick: entrar });
          async function entrar() {
            tela({ titulo: 'Continue no navegador', texto: 'Abrimos a página de login do Google no seu navegador. Escolha a conta, permita o acesso e depois volte para cá.',
              botao2: 'Cancelar', onClick2: () => { desk.cancelar(); mostrar(); } });
            const r = await desk.login();
            if (r.logado) { Auth._u = r; tela(null); resolve(); } else if (r.erro) mostrar(r.erro);
          }
          mostrar();
        });
      }
      if (tokenValido()) { await perfilWeb(); return; }
      const ult = +LS.get(K_TENT) || 0;
      if (sess && sess.email && !silenciosoFalhou && !erroRetorno && Date.now() - ult > 120000) {
        tela({ titulo: 'Entrando…', texto: 'Renovando o acesso ao Google.' });
        irParaGoogle(true); return new Promise(() => {});
      }
      return telaEntrar(erroRetorno);
    },

    /* Chamada à API do Google. Devolve { status, data }. */
    async request(method, url, body) {
      if (modo === 'desktop') {
        const r = await desk.request(method, url, body === undefined ? null : JSON.stringify(body));
        if (r.precisaLogin) { Auth.garantir().then(() => location.reload()); throw new Error('Sua sessão do Google terminou. Entre de novo.'); }
        if (r.erroRede) throw new Error('Sem conexão com a internet.');
        return r;
      }
      if (!tokenValido()) { sessaoVenceu(); throw new Error('Seu acesso ao Google venceu (acontece a cada 1 hora no navegador). Nada foi salvo nessa última ação.'); }
      let r;
      try {
        r = await fetch(url, { method, headers: { Authorization: 'Bearer ' + sess.token, 'Content-Type': 'application/json' },
          body: body === undefined ? undefined : JSON.stringify(body) });
      } catch { throw new Error('Sem conexão com a internet.'); }
      if (r.status === 401) { sess.exp = 0; LS.set(K_SESS, JSON.stringify(sess)); sessaoVenceu(); throw new Error('Seu acesso ao Google venceu. Nada foi salvo nessa última ação.'); }
      let data = null; try { data = await r.json(); } catch { /* sem corpo */ }
      return { status: r.status, data };
    },

    usuario() {
      const u = modo === 'desktop' ? Auth._u : sess;
      return u && u.email ? { nome: u.nome || u.email, email: u.email } : { nome: 'Conta Google', email: '' };
    },

    async sair() {
      if (modo === 'desktop') { await desk.logout(); Auth._u = null; return; }
      if (sess && sess.token) fetch('https://oauth2.googleapis.com/revoke?token=' + encodeURIComponent(sess.token), { method: 'POST' }).catch(() => {});
      sess = null; LS.del(K_SESS); LS.del(K_TENT);
    }
  };
  function sessaoVenceu() {
    tela({ titulo: 'Acesso vencido', texto: 'Por segurança, o acesso ao Google no navegador vale 1 hora. Toque abaixo para continuar de onde parou.',
      botao: 'Entrar de novo', onClick: () => irParaGoogle(false), botao2: 'Agora não', onClick2: () => tela(null) });
  }
  window.Auth = Auth;
})();
