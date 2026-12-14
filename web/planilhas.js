/* Planilhas no Drive da ADMINISTRADORA.
 *  - Administradora: usa a planilha "Controle de Clientes" dela (criada pelo app no Drive dela).
 *  - Cada pessoa liberada: a administradora cria, pelo app, "Controle de Clientes – Nome" no Drive DELA
 *    e compartilha com a pessoa como editora. A planilha leva uma marca invisível (appProperties)
 *    com o e-mail da pessoa.
 *  - No 1º acesso, a pessoa escolhe essa planilha no seletor do Google (Google Picker). Com a
 *    permissão drive.file, é isso que libera o app a abrir o arquivo. Vale para todos os aparelhos.
 * Usado por store-sheets.js (achar a planilha) e pela tela Acessos (criar/compartilhar/descompartilhar). */
(function () {
  'use strict';
  const CFG = window.APP_CONFIG || {};
  const DRIVE = 'https://www.googleapis.com/drive/v3/files';
  const ABAS_PADRAO = ['Clientes', 'Lancamentos', 'Config'];
  const norm = (e) => String(e || '').trim().toLowerCase();
  const q = (s) => encodeURIComponent(s);

  async function req(method, url, body, erro) {
    const r = await Auth.request(method, url, body);
    if (r.status >= 300) throw new Error(erro + ' (' + r.status + (r.data && r.data.error && r.data.error.message ? ': ' + r.data.error.message : '') + ').');
    return r.data || {};
  }

  async function criar(titulo, marca) {
    const c = await req('POST', 'https://sheets.googleapis.com/v4/spreadsheets', {
      properties: { title: titulo, locale: 'pt_BR', timeZone: 'America/Sao_Paulo' },
      sheets: ABAS_PADRAO.map((title) => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } })) }, 'Não consegui criar a planilha');
    const id = c.spreadsheetId;
    if (marca) await req('PATCH', `${DRIVE}/${id}?fields=id`, { appProperties: marca }, 'Não consegui marcar a planilha');
    return id;
  }

  /* procura entre os arquivos que o app pode abrir */
  async function buscar(filtro) {
    const d = await req('GET', `${DRIVE}?q=${q(filtro + " and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false")}&orderBy=createdTime&fields=files(id,name,appProperties)&spaces=drive&supportsAllDrives=true&includeItemsFromAllDrives=true`, undefined, 'Não consegui procurar sua planilha no Google Drive');
    return d.files || [];
  }

  /* ---------- seletor do Google (Picker) ---------- */
  let carregando = null;
  function carregarPicker() {
    if (window.google && google.picker) return Promise.resolve();
    if (!carregando) carregando = new Promise((ok, falha) => {
      const s = document.createElement('script'); s.src = 'https://apis.google.com/js/api.js';
      s.onload = () => gapi.load('picker', { callback: ok, onerror: () => falha(new Error('Não consegui abrir o seletor do Google.')) });
      s.onerror = () => { carregando = null; falha(new Error('Não consegui abrir o seletor do Google. Confira a internet.')); };
      document.head.appendChild(s);
    });
    return carregando;
  }
  async function escolher() {
    await carregarPicker();
    return new Promise((ok) => {
      const view = new google.picker.DocsView(google.picker.ViewId.SPREADSHEETS)
        .setMode(google.picker.DocsViewMode.LIST).setQuery('Controle de Clientes').setIncludeFolders(false)
        .setOwnedByMe(false); // só planilhas que a administradora compartilhou (esconde as da própria pessoa)
      new google.picker.PickerBuilder()
        .addView(view).setOAuthToken(Auth.token()).setDeveloperKey(CFG.apiKey)
        .setAppId(String(CFG.webClientId || '').split('-')[0]).setLocale('pt-BR')
        .setTitle('Escolha a planilha "Controle de Clientes" compartilhada com você')
        .setCallback((d) => {
          if (d.action === google.picker.Action.PICKED) ok(d.docs[0].id);
          else if (d.action === google.picker.Action.CANCEL) ok(null);
        }).build().setVisible(true);
    });
  }

  const Planilhas = {
    /* Planilha da conta que entrou. Não resolve enquanto a pessoa não escolher no seletor. */
    async daConta(email, admin, erro) {
      email = norm(email);
      if (admin) {
        const f = (await buscar("name='Controle de Clientes'"))[0];
        return f ? f.id : criar('Controle de Clientes', { dono: 'admin' });
      }
      const minha = (await buscar(`appProperties has { key='usuario' and value='${email.replace(/'/g, '')}' }`))[0];
      if (minha) return minha.id;
      // ainda não escolheu: mostra o seletor
      return new Promise((resolve) => {
        const pedir = (msg) => Auth.tela({
          titulo: 'Abra sua planilha',
          texto: 'Na próxima tela, escolha a planilha <b>"Controle de Clientes"</b> que foi compartilhada com você. Isso só é preciso uma vez.<br><br><small>Se nenhuma planilha aparecer, o seu acesso ainda não foi liberado: peça para a administradora.</small>',
          erro: msg, botao: 'Escolher minha planilha',
          onClick: async () => {
            try {
              const id = await escolher();
              if (!id) return pedir('Você fechou o seletor sem escolher a planilha.');
              const f = await req('GET', `${DRIVE}/${id}?fields=id,appProperties&supportsAllDrives=true`, undefined, 'Não consegui abrir essa planilha');
              if (norm(f.appProperties && f.appProperties.usuario) !== email) return pedir('Essa não é a sua planilha. Escolha a "Controle de Clientes" com o seu nome.');
              Auth.tela(null); resolve(id);
            } catch (e) { pedir(e.message); }
          },
          botao2: 'Entrar com outra conta', onClick2: async () => { await Auth.sair(); location.reload(); }
        });
        pedir(erro);
      });
    },

    /* (administradora) cria a planilha da pessoa no Drive dela e compartilha como editora */
    async criarPara(email, nome) {
      email = norm(email);
      const id = await criar(`Controle de Clientes – ${nome || email}`, { usuario: email });
      await req('POST', `${DRIVE}/${id}/permissions?sendNotificationEmail=true&emailMessage=${q('Esta é a sua planilha do Controle de Clientes. Abra o app pelo link que você recebeu.')}`,
        { type: 'user', role: 'writer', emailAddress: email }, 'Criei a planilha, mas não consegui compartilhar com ' + email);
      return id;
    },

    /* (administradora) tira o compartilhamento; a planilha continua com a administradora */
    async descompartilhar(id, email) {
      email = norm(email);
      const d = await req('GET', `${DRIVE}/${id}/permissions?fields=permissions(id,emailAddress,role)`, undefined, 'Não consegui ver o compartilhamento da planilha');
      for (const p of d.permissions || []) {
        if (norm(p.emailAddress) === email && p.role !== 'owner') await req('DELETE', `${DRIVE}/${id}/permissions/${p.id}`, undefined, 'Não consegui retirar o compartilhamento');
      }
    },
    linkPara: (id) => 'https://docs.google.com/spreadsheets/d/' + id + '/edit'
  };
  window.Planilhas = Planilhas;
})();
