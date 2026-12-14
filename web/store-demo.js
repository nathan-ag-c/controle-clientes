/* Camada de dados de DEMONSTRAÇÃO (guarda no navegador, com os dados migrados da planilha antiga).
 * Na etapa 2 ela é trocada por store-sheets.js (Google Sheets) com EXATAMENTE a mesma interface:
 *   mode, init(), usuario(), sair(), carregar(), salvarCliente(c), removerCliente(id),
 *   salvarLancamento(l), salvarLancamentos([l]), removerLancamento(id), salvarConfig(cfg)
 * Todas retornam Promises. Os salvar* devolvem o registro salvo (com id). */
(function () {
  'use strict';
  const KEY = 'mc_demo_v1';
  let db = null;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const mem = {};
  const ls = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return mem[k] || null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch { mem[k] = v; } },
    del: (k) => { try { localStorage.removeItem(k); } catch { delete mem[k]; } }
  };
  const persist = () => ls.set(KEY, JSON.stringify(db));
  const upsert = (arr, obj) => {
    if (!obj.id) obj.id = Core.novoId();
    const i = arr.findIndex((x) => x.id === obj.id);
    if (i >= 0) arr[i] = obj; else arr.push(obj);
    return obj;
  };

  window.Store = {
    mode: 'demo',
    async init() {
      const raw = ls.get(KEY);
      try { db = raw ? JSON.parse(raw) : null; } catch { db = null; }
      if (!db) { db = clone(window.SEED); persist(); }
    },
    usuario() { return { nome: 'Modo demonstração', email: 'dados salvos só neste aparelho' }; },
    async sair() { ls.del(KEY); db = clone(window.SEED); persist(); },
    async carregar() { return clone(db); },
    async salvarCliente(c) { const o = upsert(db.clientes, clone(c)); persist(); return clone(o); },
    async removerCliente(id) {
      db.clientes = db.clientes.filter((c) => c.id !== id);
      db.lancamentos = db.lancamentos.filter((l) => l.clienteId !== id); persist();
    },
    async salvarLancamento(l) { const o = upsert(db.lancamentos, clone(l)); persist(); return clone(o); },
    async salvarLancamentos(arr) { const out = arr.map((l) => upsert(db.lancamentos, clone(l))); persist(); return clone(out); },
    async removerLancamento(id) { db.lancamentos = db.lancamentos.filter((l) => l.id !== id); persist(); },
    async salvarConfig(cfg) { db.config = clone(cfg); persist(); return clone(db.config); }
  };
})();
