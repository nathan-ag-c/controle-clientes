/* Controle de acesso: só entra quem está na lista de e-mails liberados.
 *  - A conta administradora (APP_CONFIG.admins) sempre entra e vê a tela "Acessos".
 *  - A lista com os e-mails fica numa aba "Acessos" da planilha PRIVADA da administradora.
 *  - Para os outros aparelhos conseguirem conferir, o app publica uma "lista pública" só com o
 *    código (hash SHA-256) de cada e-mail, sem os e-mails em si. Ela é lida com a chave de API.
 * Observação: quem barra é o código do app (não o Google). Mesmo assim ninguém de fora chega aos
 * dados: cada planilha só pode ser aberta pela conta dona dela. */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const admins = (CFG.admins || []).map((e) => String(e).trim().toLowerCase()).filter(Boolean);
  const K_CACHE = 'mc_acesso_ok';
  const norm = (e) => String(e || '').trim().toLowerCase();

  async function hash(email) {
    const dados = new TextEncoder().encode('controle-clientes|' + norm(email));
    const h = await crypto.subtle.digest('SHA-256', dados);
    return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join('');
  }

  const Acessos = {
    ativo: admins.length > 0, // sem administradora configurada, não há controle de acesso
    hash,
    ehAdmin: (email) => admins.includes(norm(email)),
    listaPublicaId: () => CFG.acessosId || '',

    /* true = pode entrar; false = não está na lista. */
    async permitido(email) {
      if (!Acessos.ativo || Acessos.ehAdmin(email)) return true;
      if (!CFG.acessosId || !CFG.apiKey) return false; // lista pública ainda não criada: só a administradora entra
      const h = await hash(email);
      let r;
      try {
        r = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${CFG.acessosId}/values/${encodeURIComponent('lista!A:A')}?key=${encodeURIComponent(CFG.apiKey)}`);
      } catch {
        // sem internet: vale a última conferência feita nas últimas 24 h
        const c = JSON.parse(Auth.LS.get(K_CACHE) || 'null');
        if (c && c.h === h && Date.now() - c.t < 86400000) return true;
        throw new Error('Sem conexão para conferir seu acesso.');
      }
      if (!r.ok) throw new Error('Não consegui conferir a lista de acessos (' + r.status + ').');
      const j = await r.json();
      const ok = ((j.values || []).flat()).includes(h);
      if (ok) Auth.LS.set(K_CACHE, JSON.stringify({ h, t: Date.now() })); else Auth.LS.del(K_CACHE);
      return ok;
    },

    /* Bloqueia o app se a conta não estiver liberada. Não resolve nesse caso. */
    async exigir() {
      const email = Auth.usuario().email;
      if (await Acessos.permitido(email)) return;
      return new Promise(() => Auth.tela({
        titulo: 'Acesso não liberado',
        texto: `A conta <b>${email.replace(/[<>&"]/g, '')}</b> não tem acesso a este app. Peça para a administradora liberar o seu e-mail.`,
        botao: 'Entrar com outra conta', onClick: async () => { await Auth.sair(); location.reload(); }
      }));
    },

    /* (administradora) cria a lista pública vazia e devolve o ID */
    async criarListaPublica() {
      const r = await Auth.request('POST', 'https://sheets.googleapis.com/v4/spreadsheets', {
        properties: { title: 'Lista de acessos do app (nao editar)' }, // nome sem "Controle de Clientes" para não aparecer no seletor
        sheets: [{ properties: { title: 'lista' } }] });
      if (r.status >= 300) throw new Error('Não consegui criar a lista pública (' + r.status + ').');
      return r.data.spreadsheetId;
    },

    /* (administradora) regrava a lista pública com os hashes dos e-mails liberados */
    async publicar(emails) {
      if (!CFG.acessosId) throw new Error('A lista pública ainda não foi configurada.');
      const hs = await Promise.all(emails.map(hash));
      const base = `https://sheets.googleapis.com/v4/spreadsheets/${CFG.acessosId}/values/`;
      let r = await Auth.request('POST', base + encodeURIComponent('lista!A:A') + ':clear', {});
      if (r.status >= 300) throw new Error('Não consegui atualizar a lista pública (' + r.status + ').');
      if (hs.length) {
        r = await Auth.request('PUT', base + encodeURIComponent('lista!A1:A' + hs.length) + '?valueInputOption=RAW', { values: hs.map((h) => [h]) });
        if (r.status >= 300) throw new Error('Não consegui atualizar a lista pública (' + r.status + ').');
      }
    }
  };
  window.Acessos = Acessos;
})();
