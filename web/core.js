/* Lógica pura do app (sem DOM, sem Google). Usada pela interface e testada em Node. */
(function (root) {
  'use strict';
  const Core = {};

  /* ---------- datas ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  let hojeFixo = null; // para testes
  Core.setHoje = (iso) => { hojeFixo = iso; };
  Core.hojeISO = () => {
    if (hojeFixo) return hojeFixo;
    const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  Core.parseISO = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
  Core.toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  Core.fmtData = (s) => { const d = Core.parseISO(s); return d ? `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—'; };
  Core.diasEntre = (a, b) => Math.round((Core.parseISO(b) - Core.parseISO(a)) / 86400000); // b - a
  Core.addDias = (iso, n) => { const d = Core.parseISO(iso); d.setDate(d.getDate() + n); return Core.toISO(d); };

  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  Core.MESES = MESES;
  Core.mesAtual = () => Core.hojeISO().slice(0, 7);
  Core.fmtMes = (ref) => { const m = /^(\d{4})-(\d{2})$/.exec(ref || ''); return m ? `${MESES[+m[2] - 1]}/${m[1]}` : '—'; };
  Core.addMeses = (ref, n) => { const [y, m] = ref.split('-').map(Number); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`; };
  Core.vencimentoDoMes = (ref, dia) => { // dia 31 em fevereiro vira o último dia do mês
    const [y, m] = ref.split('-').map(Number); const ultimo = new Date(y, m, 0).getDate();
    return `${y}-${pad(m)}-${pad(Math.min(Math.max(+dia || 1, 1), ultimo))}`;
  };

  Core.norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  Core.novoId = () => {
    const a = new Uint8Array(5);
    (root.crypto || require('crypto').webcrypto).getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
  };

  /* ---------- status (mesma regra da planilha original) ---------- */
  Core.statusDe = (l, hoje) => {
    hoje = hoje || Core.hojeISO();
    const p = Core.norm(l.pago);
    if (p === 'sim') return { status: 'PAGO', dias: null };
    if (p === 'gratis') return { status: 'GRÁTIS', dias: null };
    if (!Core.parseISO(l.vencimento)) return { status: 'EM ABERTO', dias: null };
    const dias = Core.diasEntre(hoje, l.vencimento);
    return { status: dias < 0 ? 'VENCIDO' : 'EM ABERTO', dias };
  };
  Core.comStatus = (l, hoje) => Object.assign({}, l, Core.statusDe(l, hoje));

  /* ---------- mensalidades recorrentes ---------- */
  // Para cada cliente ativo sem lançamento naquele mês, cria um com o valor atual. Nunca duplica, nunca altera meses antigos.
  /* isento naquele mês? (isentoAte = último mês da isenção, 'YYYY-MM'; vazio = sem prazo) */
  Core.isentoEm = (c, ref) => !!(c && c.isento && (!c.isentoAte || (ref || Core.mesAtual()) <= c.isentoAte));
  Core.gerarMensalidades = (clientes, lancamentos, ref) => {
    const jaTem = new Set(lancamentos.filter((l) => l.referencia === ref).map((l) => l.clienteId));
    return clientes
      .filter((c) => c.ativo !== false && !jaTem.has(c.id) && (Core.isentoEm(c, ref) || +c.valor > 0))
      .map((c) => ({
        clienteId: c.id, referencia: ref, valor: Core.isentoEm(c, ref) ? 0 : +c.valor || 0,
        vencimento: Core.vencimentoDoMes(ref, c.diaVencimento), forma: c.forma || 'PIX',
        pago: Core.isentoEm(c, ref) ? 'GRATIS' : 'NÃO', dataPagamento: '', obs: ''
      }));
  };

  /* ---------- resumos ---------- */
  const soma = (l) => l.reduce((a, x) => a + (+x.valor || 0), 0);
  Core.resumoMes = (lancamentos, ref, hoje) => {
    const l = lancamentos.filter((x) => x.referencia === ref).map((x) => Core.comStatus(x, hoje));
    const por = (st) => l.filter((x) => x.status === st);
    const previsto = soma(l.filter((x) => x.status !== 'GRÁTIS'));
    const rec = soma(por('PAGO')), ab = soma(por('EM ABERTO')), ven = soma(por('VENCIDO'));
    return {
      lancamentos: l, previsto, recebido: rec, aberto: ab, vencido: ven,
      qtd: { PAGO: por('PAGO').length, 'EM ABERTO': por('EM ABERTO').length, VENCIDO: por('VENCIDO').length, 'GRÁTIS': por('GRÁTIS').length },
      inadimplencia: previsto ? ven / previsto : 0, recebimento: previsto ? rec / previsto : 0
    };
  };

  // Alertas da tela inicial: tudo que está vencido (qualquer mês) e o que vence nos próximos N dias
  Core.alertas = (clientes, lancamentos, dias, hoje) => {
    hoje = hoje || Core.hojeISO();
    const nome = new Map(clientes.map((c) => [c.id, c]));
    const l = lancamentos.map((x) => Core.comStatus(x, hoje)).filter((x) => nome.has(x.clienteId) && nome.get(x.clienteId).ativo !== false);
    const vencidos = l.filter((x) => x.status === 'VENCIDO').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const proximos = l.filter((x) => x.status === 'EM ABERTO' && x.dias <= dias).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return { vencidos, proximos, totalVencido: soma(vencidos), totalProximos: soma(proximos) };
  };

  // Situação do cliente para a lista
  Core.situacaoCliente = (cliente, lancamentos, hoje) => {
    const l = lancamentos.filter((x) => x.clienteId === cliente.id).map((x) => Core.comStatus(x, hoje));
    const venc = l.filter((x) => x.status === 'VENCIDO');
    const aberto = l.filter((x) => x.status === 'EM ABERTO').sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    return {
      lancamentos: l, vencidos: venc, abertos: aberto,
      valorVencido: soma(venc),
      diasAtraso: venc.length ? Math.max(...venc.map((x) => -x.dias)) : 0,
      proximo: aberto[0] || null,
      tag: !cliente.ativo ? 'INATIVO' : venc.length ? 'EM ATRASO' : Core.isentoEm(cliente) ? 'ISENTO' : 'EM DIA'
    };
  };

  /* ---------- WhatsApp ---------- */
  Core.normalizarFone = (s) => {
    let d = String(s || '').replace(/\D/g, '').replace(/^0+/, '');
    if (!d) return '';
    if (!(d.startsWith('55') && d.length >= 12)) d = '55' + d; // DDD + número (10 ou 11 dígitos) → acrescenta Brasil
    return d.length >= 12 && d.length <= 13 ? d : '';
  };
  Core.brl = (v) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(+v || 0);
  Core.renderTemplate = (tpl, vars) => String(tpl || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
  const listaPt = (a) => a.length <= 1 ? (a[0] || '') : a.slice(0, -1).join(', ') + ' e ' + a[a.length - 1];

  // Variáveis para a mensagem de cobrança a partir de uma lista de lançamentos pendentes
  Core.varsCobranca = (cliente, pend) => {
    const ord = pend.slice().sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    const meses = [...new Set(ord.map((x) => Core.MESES[+x.referencia.slice(5) - 1]))];
    return {
      nome: cliente.nome, primeiro_nome: String(cliente.nome).trim().split(/\s+/)[0],
      valor: Core.brl(soma(ord)), vencimento: ord.length ? Core.fmtData(ord[0].vencimento) : '',
      mes: listaPt(meses), qtd: String(ord.length)
    };
  };
  Core.linkWhatsApp = (fone, texto) => {
    const n = Core.normalizarFone(fone);
    return n ? `https://wa.me/${n}?text=${encodeURIComponent(texto)}` : '';
  };

  /* ---------- CSV ---------- */
  Core.csv = (linhas) => '﻿' + linhas.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(';')).join('\r\n');

  Core.soma = soma;
  if (typeof module !== 'undefined' && module.exports) module.exports = Core; else root.Core = Core;
})(typeof window !== 'undefined' ? window : globalThis);
