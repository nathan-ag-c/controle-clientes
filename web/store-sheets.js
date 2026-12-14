/* Camada de dados no GOOGLE SHEETS (API v4). Mesma interface de store-demo.js.
 * Cada pessoa tem a SUA planilha: no primeiro acesso o app cria "Controle de Clientes" no Google
 * Drive da conta que entrou; nos outros aparelhos ele encontra essa mesma planilha pelo Drive.
 * Abas: Clientes, Lancamentos, Config (criadas automaticamente se faltarem).
 * Cada linha tem um "id". Antes de alterar/excluir, o app relê a coluna de ids para achar a
 * linha certa, mesmo que outra pessoa tenha incluído ou apagado linhas nesse meio tempo.
 * Se o Google não estiver configurado (config.js vazio), o store-demo continua valendo. */
(function () {
  'use strict';
  if (!window.Auth || !Auth.modo) return; // modo demonstração

  const ABAS = {
    Clientes: ['id', 'nome', 'telefone', 'email', 'valor', 'diaVencimento', 'observacao', 'ativo', 'isento', 'atualizadoEm', 'atualizadoPor'],
    Lancamentos: ['id', 'clienteId', 'cliente', 'referencia', 'valor', 'vencimento', 'forma', 'pago', 'dataPagamento', 'obs', 'atualizadoEm', 'atualizadoPor'],
    Config: ['chave', 'valor']
  };
  const K_PLAN = 'mc_planilha';
  let planilhaId = '', sheetIds = {}, cab = {}, brutos = { Clientes: {}, Lancamentos: {} }, nomes = {};

  /* ---------- utilidades ---------- */
  const base = () => 'https://sheets.googleapis.com/v4/spreadsheets/' + planilhaId;
  const rng = (s) => encodeURIComponent(s);
  const letra = (n) => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const agora = () => new Date().toLocaleString('sv-SE', { timeZone: 'America/Sao_Paulo' }).slice(0, 16);

  async function api(method, caminho, body) {
    const r = await Auth.request(method, base() + caminho, body);
    if (r.status >= 200 && r.status < 300) return r.data || {};
    const msg = (r.data && r.data.error && r.data.error.message) || '';
    if (r.status === 403) throw new Error(`A conta ${Auth.usuario().email} não tem permissão nessa planilha.`);
    if (r.status === 404) throw new Error('Planilha não encontrada.');
    if (r.status === 429) throw new Error('O Google pediu para esperar um pouco (muitos acessos). Tente de novo em 1 minuto.');
    throw new Error('Erro do Google (' + r.status + ')' + (msg ? ': ' + msg : ''));
  }

  // leitura tolerante: aceita o que alguém digitar à mão na planilha
  const serialParaISO = (n) => new Date(Math.round((Math.floor(n) - 25569) * 86400000)).toISOString().slice(0, 10); // nº de série de data do Sheets
  function data(v) {
    if (v === '' || v == null) return '';
    if (typeof v === 'number') return serialParaISO(v);
    const s = String(v).trim(); let m;
    if ((m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s))) return `${m[1]}-${m[2]}-${m[3]}`;
    if ((m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(s))) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return s;
  }
  function mes(v) {
    if (typeof v === 'number') return serialParaISO(v).slice(0, 7);
    const s = String(v || '').trim(); let m;
    if ((m = /^(\d{4})-(\d{1,2})/.exec(s))) return `${m[1]}-${m[2].padStart(2, '0')}`;
    if ((m = /^(\d{1,2})\/(\d{4})$/.exec(s))) return `${m[2]}-${m[1].padStart(2, '0')}`;
    return s;
  }
  const num = (v) => typeof v === 'number' ? v : (parseFloat(String(v || '').replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.')) || 0);
  const bool = (v, padrao) => v === '' || v == null ? padrao : v === true || /^(sim|s|true|verdadeiro|1|x)$/i.test(String(v).trim());

  const LER = {
    Clientes: (o) => ({ id: String(o.id), nome: String(o.nome || ''), telefone: String(o.telefone || ''), email: String(o.email || ''),
      valor: num(o.valor), diaVencimento: Math.min(31, Math.max(1, parseInt(o.diaVencimento, 10) || 10)),
      observacao: String(o.observacao || ''), ativo: bool(o.ativo, true), isento: bool(o.isento, false) }),
    Lancamentos: (o) => ({ id: String(o.id), clienteId: String(o.clienteId || ''), referencia: mes(o.referencia), valor: num(o.valor),
      vencimento: data(o.vencimento), forma: String(o.forma || 'PIX'), pago: String(o.pago || 'NÃO').toUpperCase().replace('NAO', 'NÃO'),
      dataPagamento: data(o.dataPagamento), obs: String(o.obs || '') })
  };
  const ESCREVER = {
    Clientes: (c) => ({ ...c, ativo: c.ativo === false ? 'NÃO' : 'SIM', isento: c.isento ? 'SIM' : 'NÃO' }),
    Lancamentos: (l) => ({ ...l, cliente: nomes[l.clienteId] || '' })
  };

  function linha(aba, obj) {
    const o = ESCREVER[aba]({ ...obj, atualizadoEm: agora(), atualizadoPor: Auth.usuario().email });
    const antigo = brutos[aba][obj.id] || [];
    return cab[aba].map((h, i) => ABAS[aba].includes(h) ? (o[h] ?? '') : (antigo[i] ?? '')); // colunas extras da planilha são preservadas
  }

  async function idsAtuais(aba) {
    const col = letra(cab[aba].indexOf('id') + 1);
    const r = await api('GET', `/values/${rng(`${aba}!${col}:${col}`)}?majorDimension=COLUMNS`);
    const v = (r.values && r.values[0]) || [];
    const mapa = {}; v.forEach((id, i) => { if (i > 0 && id !== '') mapa[String(id)] = i + 1; }); // nº da linha
    return mapa;
  }

  async function gravar(aba, objs) {
    if (!objs.length) return [];
    const linhas = await idsAtuais(aba), fim = letra(cab[aba].length), upd = [], novos = [];
    for (const o of objs) {
      if (!o.id) o.id = Core.novoId();
      const vals = linha(aba, o);
      if (linhas[o.id]) upd.push({ range: `${aba}!A${linhas[o.id]}:${fim}${linhas[o.id]}`, values: [vals] });
      else novos.push(vals);
      brutos[aba][o.id] = vals;
    }
    if (upd.length) await api('POST', '/values:batchUpdate', { valueInputOption: 'RAW', data: upd });
    if (novos.length) await api('POST', `/values/${rng(aba + '!A1')}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`, { values: novos });
    return objs;
  }

  async function apagar(aba, ids) {
    const linhas = await idsAtuais(aba);
    const ns = ids.map((id) => linhas[id]).filter(Boolean).sort((a, b) => b - a); // de baixo para cima
    if (ns.length) await api('POST', ':batchUpdate', { requests: ns.map((n) => ({ deleteDimension: { range: { sheetId: sheetIds[aba], dimension: 'ROWS', startIndex: n - 1, endIndex: n } } })) });
    ids.forEach((id) => delete brutos[aba][id]);
  }

  /* ---------- qual planilha: a de cada conta ---------- */
  const NOME = 'Controle de Clientes';
  const chavePlan = () => K_PLAN + ':' + (Auth.usuario().email || '?');
  async function acharOuCriarPlanilha() {
    const salvo = Auth.LS.get(chavePlan());
    if (salvo) return salvo;
    // procura no Drive (só enxerga arquivos criados por este app)
    const q = encodeURIComponent(`name='${NOME}' and mimeType='application/vnd.google-apps.spreadsheet' and trashed=false`);
    const r = await Auth.request('GET', `https://www.googleapis.com/drive/v3/files?q=${q}&orderBy=createdTime&fields=files(id,name)&spaces=drive`);
    if (r.status >= 300) throw new Error('Não consegui procurar sua planilha no Google Drive (' + r.status + ').');
    let id = r.data && r.data.files && r.data.files[0] && r.data.files[0].id;
    if (!id) {
      const c = await Auth.request('POST', 'https://sheets.googleapis.com/v4/spreadsheets', {
        properties: { title: NOME, locale: 'pt_BR', timeZone: 'America/Sao_Paulo' },
        sheets: Object.keys(ABAS).map((title) => ({ properties: { title, gridProperties: { frozenRowCount: 1 } } })) });
      if (c.status >= 300) throw new Error('Não consegui criar sua planilha no Google Drive (' + c.status + ').');
      id = c.data.spreadsheetId;
    }
    Auth.LS.set(chavePlan(), id);
    return id;
  }

  /* ---------- preparar abas e cabeçalhos ---------- */
  async function prepararAbas() {
    const meta = await api('GET', '?fields=sheets.properties(sheetId,title)');
    (meta.sheets || []).forEach((s) => { sheetIds[s.properties.title] = s.properties.sheetId; });
    const faltam = Object.keys(ABAS).filter((a) => sheetIds[a] === undefined);
    if (faltam.length) {
      const r = await api('POST', ':batchUpdate', { requests: faltam.map((title) => ({ addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } } })) });
      (r.replies || []).forEach((rep) => { const p = rep.addSheet.properties; sheetIds[p.title] = p.sheetId; });
    }
    const r = await api('GET', '/values:batchGet?' + Object.keys(ABAS).map((a) => 'ranges=' + rng(a + '!1:1')).join('&'));
    const upd = [];
    Object.keys(ABAS).forEach((a, i) => {
      const atual = ((r.valueRanges[i] || {}).values || [[]])[0].map(String);
      const novo = atual.slice(); ABAS[a].forEach((h) => { if (!novo.includes(h)) novo.push(h); });
      if (novo.length !== atual.length) upd.push({ range: `${a}!A1`, values: [novo] });
      cab[a] = novo;
    });
    if (upd.length) await api('POST', '/values:batchUpdate', { valueInputOption: 'RAW', data: upd });
  }

  async function abaAcessos() {
    if (sheetIds.Acessos !== undefined) return;
    const r = await api('POST', ':batchUpdate', { requests: [{ addSheet: { properties: { title: 'Acessos', gridProperties: { frozenRowCount: 1 } } } }] });
    sheetIds.Acessos = r.replies[0].addSheet.properties.sheetId;
    await api('PUT', `/values/${rng('Acessos!A1:C1')}?valueInputOption=RAW`, { values: [['email', 'nome', 'adicionadoEm']] });
  }

  let pronto = null;
  async function iniciar() {
    await Auth.garantir();
    await Acessos.exigir(); // conta fora da lista de acessos fica bloqueada aqui
    planilhaId = await acharOuCriarPlanilha();
    try { await prepararAbas(); }
    catch (e) { // planilha apagada ou sem acesso: esquece e procura/cria de novo
      if (/não encontrada|permissão/.test(e.message) && Auth.LS.get(chavePlan())) { Auth.LS.del(chavePlan()); planilhaId = await acharOuCriarPlanilha(); await prepararAbas(); }
      else throw e;
    }
    Auth.tela(null);
  }
  const pronta = () => { if (!pronto) pronto = iniciar().catch((e) => { pronto = null; throw e; }); return pronto; };

  window.Store = {
    mode: 'sheets',
    init: pronta,
    usuario: () => Auth.usuario(),
    async sair() { await Auth.sair(); pronto = null; planilhaId = ''; brutos = { Clientes: {}, Lancamentos: {} }; },
    planilhaUrl: () => planilhaId ? 'https://docs.google.com/spreadsheets/d/' + planilhaId + '/edit' : '',

    async carregar() {
      await Auth.garantir(); await pronta();
      await Acessos.exigir(); // confere de novo: acesso pode ter sido retirado
      const r = await api('GET', '/values:batchGet?valueRenderOption=UNFORMATTED_VALUE&' + Object.keys(ABAS).map((a) => 'ranges=' + rng(a)).join('&'));
      const out = { clientes: [], lancamentos: [], config: {} };
      Object.keys(ABAS).forEach((a, i) => {
        const vals = (r.valueRanges[i] || {}).values || [];
        const h = (vals[0] || cab[a]).map(String); cab[a] = h;
        if (a !== 'Config') brutos[a] = {};
        vals.slice(1).forEach((row) => {
          const o = {}; h.forEach((k, j) => { o[k] = row[j] ?? ''; });
          if (a === 'Config') { if (o.chave) out.config[o.chave] = o.valor; return; }
          if (o.id === '' || o.id == null) return; // linha sem id (vazia ou digitada à mão) é ignorada
          brutos[a][String(o.id)] = row;
          (a === 'Clientes' ? out.clientes : out.lancamentos).push(LER[a](o));
        });
      });
      if (out.config.diasAlerta !== undefined) out.config.diasAlerta = parseInt(out.config.diasAlerta, 10) || 3;
      nomes = {}; out.clientes.forEach((c) => { nomes[c.id] = c.nome; });
      return out;
    },

    async salvarCliente(c) { const o = clone(c); await gravar('Clientes', [o]); nomes[o.id] = o.nome; return o; },
    async removerCliente(id) {
      const ls = await idsAtuais('Lancamentos'); // apaga também o histórico do cliente
      const r = await api('GET', `/values/${rng('Lancamentos!' + letra(cab.Lancamentos.indexOf('clienteId') + 1) + ':' + letra(cab.Lancamentos.indexOf('clienteId') + 1))}?majorDimension=COLUMNS`);
      const col = (r.values && r.values[0]) || [], idsL = Object.keys(ls).filter((lid) => String(col[ls[lid] - 1]) === id);
      if (idsL.length) await apagar('Lancamentos', idsL);
      await apagar('Clientes', [id]);
    },
    async salvarLancamento(l) { const [o] = await gravar('Lancamentos', [clone(l)]); return o; },
    async salvarLancamentos(arr) { return gravar('Lancamentos', clone(arr)); },
    async removerLancamento(id) { await apagar('Lancamentos', [id]); },
    async salvarConfig(cfg) {
      const linhas = [['chave', 'valor'], ...Object.entries(cfg).map(([k, v]) => [k, v])];
      await api('PUT', `/values/${rng('Config!A1:B' + linhas.length)}?valueInputOption=RAW`, { values: linhas });
      return clone(cfg);
    },

    /* ----- administradora: lista de acessos (aba "Acessos" da planilha dela) ----- */
    async listarAcessos() {
      await pronta(); await abaAcessos();
      const r = await api('GET', `/values/${rng('Acessos!A2:C')}`);
      return (r.values || []).filter((l) => l[0]).map((l) => ({ email: String(l[0]).trim().toLowerCase(), nome: l[1] || '', adicionadoEm: l[2] || '' }));
    },
    async salvarAcessos(lista) {
      await pronta(); await abaAcessos();
      await api('POST', `/values/${rng('Acessos!A2:C')}:clear`, {});
      if (lista.length) await api('PUT', `/values/${rng('Acessos!A2:C' + (lista.length + 1))}?valueInputOption=RAW`, { values: lista.map((a) => [a.email, a.nome, a.adicionadoEm]) });
      await Acessos.publicar(lista.map((a) => a.email));
      return lista;
    },

    /* Copia os dados migrados (seed.js) para a planilha. Só é oferecido com a planilha vazia. */
    async importar(dados) {
      nomes = {}; dados.clientes.forEach((c) => { nomes[c.id] = c.nome; });
      await gravar('Clientes', clone(dados.clientes));
      await gravar('Lancamentos', clone(dados.lancamentos));
      if (dados.config) await window.Store.salvarConfig(dados.config);
    }
  };
})();
