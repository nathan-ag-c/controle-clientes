/* Controle de acesso por CÓDIGO.
 *  - A conta de administrador(a) (APP_CONFIG.admins) sempre entra e vê a tela "Acessos".
 *  - Cada pessoa liberada recebe um código aleatório de 6 caracteres (letras, números e símbolos).
 *    O código fica: (1) na aba privada "Acessos" do(a) administrador(a), ao lado do nome e do e-mail;
 *    (2) na aba Config da planilha da pessoa (chave "codigoAcesso"); (3) na lista pública, sozinho.
 *  - Para entrar, o app lê o código da planilha da pessoa e confere se ele está na lista pública.
 *    A lista pública não tem nomes nem e-mails: só os códigos.
 *  - Retirar o acesso tira o código da lista e o compartilhamento da planilha. */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const admins = (CFG.admins || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const K_CACHE = 'mc_acesso_ok';
  const norm = (e) => String(e || '').trim().toLowerCase();
  // sem letras/números parecidos (O/0, I/l/1) e sem símbolos que a planilha trata como fórmula (= + - @)
  const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!#$%&*?';

  function novoCodigo(existentes) {
    const usados = new Set(existentes || []);
    for (;;) {
      const b = new Uint32Array(6); crypto.getRandomValues(b);
      const c = Array.from(b, (n) => ALFABETO[n % ALFABETO.length]).join('');
      if (!usados.has(c)) return c;
    }
  }

  async function lerLista() {
    const r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${CFG.acessosId}/values/${encodeURIComponent('lista!A:A')}?key=${encodeURIComponent(CFG.apiKey)}`);
    if (!r.ok) throw new Error('Não consegui conferir a lista de acessos (' + r.status + ').');
    const j = await r.json();
    return (j.values || []).flat().map(String);
  }

  const Acessos = {
    ativo: admins.length > 0, // sem administrador(a) configurada, não há controle de acesso
    novoCodigo,
    ALFABETO,
    ehAdmin: (email) => admins.includes(norm(email)),
    listaPublicaId: () => CFG.acessosId || '',

    /* true = o código desta planilha está na lista pública */
    async permitido(codigo) {
      if (!codigo || !CFG.acessosId || !CFG.apiKey) return false;
      try {
        const ok = (await lerLista()).includes(String(codigo));
        if (ok) Auth.LS.set(K_CACHE, JSON.stringify({ c: codigo, t: Date.now() })); else Auth.LS.del(K_CACHE);
        return ok;
      } catch (e) {
        // sem internet: vale a última conferência feita nas últimas 24 h
        const c = JSON.parse(Auth.LS.get(K_CACHE) || 'null');
        if (c && c.c === codigo && Date.now() - c.t < 86400000) return true;
        throw e;
      }
    },

    /* Tela de bloqueio (não resolve) */
    bloquear() {
      const email = Auth.usuario().email || '';
      return new Promise(() => Auth.tela({
        titulo: 'Acesso não liberado',
        texto: `A conta <b>${email.replace(/[<>&"]/g, '')}</b> não tem acesso a este app. Peça para o(a) administrador(a) liberar o seu e-mail.`,
        botao: 'Entrar com outra conta', onClick: async () => { await Auth.sair(); location.reload(); }
      }));
    },

    /* Confere a conta que entrou. config = aba Config da planilha dela. */
    async exigir(config) {
      if (!Acessos.ativo || Acessos.ehAdmin(Auth.usuario().email)) return;
      if (await Acessos.permitido(config && config.codigoAcesso)) return;
      return Acessos.bloquear();
    },

    /* (administrador(a)) cria a lista pública vazia e devolve o ID */
    async criarListaPublica() {
      const r = await Auth.request('POST', 'https://sheets.googleapis.com/v4/spreadsheets', {
        properties: { title: 'Lista de acessos do app (nao editar)' }, // nome sem "Controle de Clientes" para não aparecer no seletor
        sheets: [{ properties: { title: 'lista' } }] });
      if (r.status >= 300) throw new Error('Não consegui criar a lista pública (' + r.status + ').');
      return r.data.spreadsheetId;
    },

    /* (administrador(a)) regrava a lista pública só com os códigos */
    async publicar(codigos) {
      if (!CFG.acessosId) throw new Error('A lista pública ainda não foi configurada.');
      const base = `https://sheets.googleapis.com/v4/spreadsheets/${CFG.acessosId}/values/`;
      let r = await Auth.request('POST', base + encodeURIComponent('lista!A:A') + ':clear', {});
      if (r.status >= 300) throw new Error('Não consegui atualizar a lista pública (' + r.status + ').');
      const cs = codigos.filter(Boolean);
      if (cs.length) {
        r = await Auth.request('PUT', base + encodeURIComponent('lista!A1:A' + cs.length) + '?valueInputOption=RAW', { values: cs.map((c) => [c]) });
        if (r.status >= 300) throw new Error('Não consegui atualizar a lista pública (' + r.status + ').');
      }
    }
  };
  window.Acessos = Acessos;
})();
