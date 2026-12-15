'use strict';
/* Interface do Controle de Clientes. Fala com a planilha só através de window.Store. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const slug = (s) => s.replace(/\s+/g, '-');
const MSG_PADRAO = 'Olá, {primeiro_nome}! Tudo bem? Passando para lembrar da mensalidade de {mes}, no valor de {valor}, com vencimento em {vencimento}. Qualquer dúvida é só me chamar. Obrigado!';

const S = { clientes: [], lancamentos: [], config: { mensagemCobranca: MSG_PADRAO, diasAlerta: 3 },
  acessos: [], ini: { busca: '', filtro: 'todos', ordem: 'vencimento' }, mes: Core.mesAtual(), cliFiltro: 'ativos', cliBusca: '', syncedAt: null, carregado: false, offline: false };
const cliente = (id) => S.clientes.find((c) => c.id === id);
const lanc = (id) => S.lancamentos.find((l) => l.id === id);

/* ---------- utilidades de interface ---------- */
function toast(msg, o = {}) {
  const t = $('#toast');
  t.innerHTML = esc(msg) + (o.action ? `<button class="link" id="toastAct">${esc(o.action.label)}</button>` : '');
  t.className = 'toast' + (o.err ? ' err' : ''); t.hidden = false;
  if (o.action) $('#toastAct').onclick = () => { t.hidden = true; o.action.fn(); };
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), o.err ? 7000 : o.action ? 7000 : 2600);
}
function dialog(html, onMount) {
  const d = document.createElement('dialog'); d.innerHTML = html; document.body.appendChild(d);
  d.addEventListener('close', () => d.remove());
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); }); // clicar fora fecha
  d.showModal(); if (onMount) onMount(d); return d;
}
function ask({ titulo, texto, botoes }) {
  return new Promise((res) => {
    let val = null;
    const d = dialog(`<div class="dlg"><h2>${esc(titulo)}</h2><p style="margin:0">${texto}</p>
      <div class="dlg-actions">${botoes.map((b, i) => `<button class="btn ${b.cls || ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}</div></div>`,
      (dd) => dd.addEventListener('click', (e) => { const b = e.target.closest('button[data-i]'); if (b) { val = botoes[+b.dataset.i].value; dd.close(); } }));
    d.addEventListener('close', () => res(val));
  });
}
async function run(fn, okMsg) {
  try { const r = await fn(); if (okMsg) toast(okMsg); return r; }
  catch (e) { toast(e.message || 'Algo deu errado.', { err: true }); return undefined; }
}
const hue = (s) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h; };
const iniciais = (n) => String(n).trim().split(/\s+/).slice(0, 2).map((p) => p[0]).join('').toUpperCase();
const avatar = (n, lg) => `<div class="avatar ${lg ? 'lg' : ''}" style="background:hsl(${hue(n)} 45% 42%)">${esc(iniciais(n))}</div>`;
const badge = (txt) => `<span class="badge b-${slug(txt)}">${esc(txt)}</span>`;
const plural = (n, s, p) => `${n} ${n === 1 ? s : p}`;
const cmpNome = (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { sensitivity: 'base' });
const hojeLongo = () => new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' });

function subStatus(l) {
  if (l.status === 'PAGO') return l.dataPagamento ? 'pago em ' + Core.fmtData(l.dataPagamento) : '';
  if (l.dias === null) return '';
  return l.dias < 0 ? plural(-l.dias, 'dia de atraso', 'dias de atraso') : l.dias === 0 ? 'vence hoje' : l.dias === 1 ? 'vence amanhã' : `vence em ${l.dias} dias`;
}

/* ---------- mensalidades automáticas ----------
 * Uma vez por mês (ao abrir o app), cria o lançamento do mês atual para cada cliente ativo.
 * O mês fica anotado em Config (mesesGerados), então um lançamento apagado depois não volta.
 * O id é fixo por cliente+mês: se dois aparelhos gerarem juntos, não duplica. */
let gerando = false;
const idMensalidade = (clienteId, ref) => `m-${clienteId}-${ref}`;
async function gerarAutomatico() {
  const ref = Core.mesAtual();
  const feitos = String(S.config.mesesGerados || '').split(',').filter(Boolean);
  if (gerando || feitos.includes(ref) || !S.clientes.some((c) => c.ativo !== false)) return;
  gerando = true;
  try {
    const novos = Core.gerarMensalidades(S.clientes, S.lancamentos, ref).map((n) => ({ ...n, id: idMensalidade(n.clienteId, ref) }));
    if (novos.length) {
      const salvos = await Store.salvarLancamentos(novos);
      S.lancamentos.push(...salvos);
    }
    const cfg = await Store.salvarConfig({ ...S.config, mesesGerados: [...feitos, ref].slice(-24).join(',') });
    S.config = { ...S.config, ...cfg };
    if (novos.length) { toast(`Mensalidades de ${Core.fmtMes(ref)} geradas: ${novos.length}`); render(); }
  } catch (e) { toast('Não consegui gerar as mensalidades do mês: ' + e.message, { err: true }); }
  finally { gerando = false; }
}
/* cliente novo (ou reativado) ganha a mensalidade do mês atual na hora */
async function mensalidadeDoMesPara(c) {
  const ref = Core.mesAtual();
  if (!String(S.config.mesesGerados || '').split(',').includes(ref)) return; // o mês ainda vai ser gerado para todos
  const [n] = Core.gerarMensalidades([c], S.lancamentos, ref);
  if (!n) return;
  const s = await run(() => Store.salvarLancamento({ ...n, id: idMensalidade(c.id, ref) }));
  if (s) S.lancamentos.push(s);
}

/* ---------- dados ---------- */
async function recarregar(silencioso) {
  try {
    const d = await Store.carregar();
    S.clientes = d.clientes || [];
    const vistos = new Set(); S.lancamentos = (d.lancamentos || []).filter((l) => !vistos.has(l.id) && vistos.add(l.id)); // ignora linha repetida
    S.config = Object.assign({ mensagemCobranca: MSG_PADRAO, diasAlerta: 3 }, d.config || {});
    S.syncedAt = new Date(); S.offline = false; S.carregado = true;
    if (!silencioso) toast('Dados atualizados');
    gerarAutomatico();
  } catch (e) {
    S.offline = true; if (!silencioso || !S.carregado) toast(e.message || 'Não foi possível carregar.', { err: true });
  }
  atualizarRodape(); render();
}
function atualizarRodape() {
  $('#dot').className = 'dot' + (S.offline ? ' off' : '');
  $('#syncTxt').textContent = S.offline ? 'Sem conexão' : S.syncedAt ? 'Atualizado às ' + S.syncedAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '—';
  const u = Store.usuario(); $('#userInfo').textContent = u.nome;
  $('#navAcessos').hidden = !souAdmin();
}

/* ---------- ações ---------- */
async function marcarPago(id) {
  const l = lanc(id); if (!l) return;
  const antes = { ...l };
  const novo = { ...l, pago: 'SIM', dataPagamento: Core.hojeISO() };
  const ok = await run(async () => { const s = await Store.salvarLancamento(novo); Object.assign(l, s); return true; });
  if (!ok) return;
  render();
  toast('Marcado como pago', { action: { label: 'Desfazer', fn: async () => { await run(async () => { Object.assign(l, await Store.salvarLancamento(antes)); }); render(); } } });
}
async function excluirLancamento(id) {
  const l = lanc(id); if (!l) return;
  if (!confirm(`Excluir o lançamento de ${Core.fmtMes(l.referencia)} (${Core.brl(l.valor)})?`)) return;
  await run(async () => { await Store.removerLancamento(id); S.lancamentos = S.lancamentos.filter((x) => x.id !== id); }, 'Lançamento excluído');
  render();
}
function pendentesParaCobrar(clienteId, lancId) {
  if (lancId) { const l = lanc(lancId); return l ? [Core.comStatus(l)] : []; }
  const sit = Core.situacaoCliente(cliente(clienteId), S.lancamentos);
  return sit.vencidos.length ? sit.vencidos : sit.abertos.slice(0, 1);
}

/* ---------- roteador ---------- */
function render() {
  const y = window.scrollY;
  const [r, id] = location.hash.replace(/^#\/?/, '').split('/');
  const rota = r || 'inicio';
  $$('#nav a').forEach((a) => a.classList.toggle('on', a.dataset.r === (rota === 'cliente' ? 'clientes' : rota)));
  const v = $('#view');
  if (!S.carregado) { v.innerHTML = '<div class="loading">Carregando…</div>'; return; }
  const views = { inicio: viewInicio, clientes: viewClientes, cliente: () => viewFicha(id), relatorio: viewRelatorio, config: viewConfig, acessos: viewAcessos };
  v.innerHTML = (views[rota] || viewInicio)();
  if (rota === 'clientes') listaClientes();
  if (rota === 'inicio') listaInicio();
  if (rota === 'config') bindConfig();
  if (rota === 'acessos' && souAdmin()) carregarAcessos();
  window.scrollTo(0, y);
}
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); });

/* ---------- INÍCIO ---------- */
function rowAlerta(l) {
  const c = cliente(l.clienteId); if (!c) return '';
  return `<div class="row alerta" data-go="#/cliente/${c.id}">${avatar(c.nome)}
    <div class="main"><div class="name">${esc(c.nome)}</div><div class="small">${Core.fmtMes(l.referencia)} · ${subStatus(l)}</div></div>
    <div class="val">${Core.brl(l.valor)}</div>
    <div class="acts"><button class="btn sm wa" data-act="cobrar" data-c="${c.id}" data-l="${l.id}" title="Cobrar no WhatsApp">💬<span class="txt"> Cobrar</span></button>
    <button class="btn sm" data-act="pagar" data-l="${l.id}" title="Marcar como pago">✔<span class="txt"> Pago</span></button></div></div>`;
}
function navMes() {
  return `<div class="monthnav no-print"><button class="icon" data-act="mes" data-d="-1" aria-label="Mês anterior">‹</button><b>${Core.fmtMes(S.mes)}</b><button class="icon" data-act="mes" data-d="1" aria-label="Próximo mês">›</button></div>`;
}
function viewInicio() {
  const dias = +S.config.diasAlerta || 3;
  const al = Core.alertas(S.clientes, S.lancamentos, dias);
  const r = Core.resumoMes(S.lancamentos.filter((l) => cliente(l.clienteId)), S.mes);
  const maxV = 6;
  const painelV = al.vencidos.length ? `<section class="panel danger"><div class="panel-h"><h2>🔴 Em atraso</h2><span class="meta">${plural(al.vencidos.length, 'lançamento', 'lançamentos')} · ${Core.brl(al.totalVencido)}</span></div>
      ${al.vencidos.slice(0, maxV).map(rowAlerta).join('')}
      ${al.vencidos.length > maxV ? `<div class="row static"><a href="#/clientes" data-act="verAtraso">Ver todos os ${al.vencidos.length} em atraso →</a></div>` : ''}</section>` : '';
  const painelP = al.proximos.length ? `<section class="panel warn"><div class="panel-h"><h2>🟡 Vencem em até ${plural(dias, 'dia', 'dias')}</h2><span class="meta">${plural(al.proximos.length, 'lançamento', 'lançamentos')} · ${Core.brl(al.totalProximos)}</span></div>${al.proximos.map(rowAlerta).join('')}</section>` : '';
  const tudoOk = !al.vencidos.length && !al.proximos.length ? `<section class="panel good"><div class="panel-h"><h2>🎉 Tudo em dia</h2><span class="meta">Nada vencido nem vencendo nos próximos ${plural(dias, 'dia', 'dias')}.</span></div></section>` : '';
  return `<div class="page-head"><div><h1>Início</h1><div class="sub cap1">${hojeLongo()}</div></div>
    <div class="head-actions"><button class="btn" data-act="gerar" title="As mensalidades do mês atual são geradas sozinhas. Use para gerar outro mês.">⚡ Gerar outro mês</button></div></div>
    ${Store.mode === 'sheets' && S.carregado && !S.clientes.length ? `<section class="panel"><div class="panel-h"><h2>📥 Planilha vazia</h2></div><div class="panel-b">
      <p style="margin:0 0 12px">Essa planilha ainda não tem clientes. Para trazer os clientes da planilha antiga, escolha o arquivo <b>dados-migrados.json</b> (ou um backup .json baixado pelo app).</p>
      <label class="btn primary" style="cursor:pointer">Escolher arquivo de dados<input type="file" id="impArq" accept=".json,application/json" hidden></label></div></section>` : ''}
    ${painelV}${painelP}${tudoOk}
    <div class="page-head" style="margin:22px 0 10px"><h2 style="font-size:17px">Resumo do mês</h2>${navMes()}</div>
    <div class="cards">
      <div class="kpi all"><div class="l">Previsto</div><div class="v">${Core.brl(r.previsto)}</div><div class="n">${plural(r.lancamentos.length - r.qtd['GRÁTIS'], 'lançamento', 'lançamentos')}</div></div>
      <div class="kpi ok"><div class="l">Recebido</div><div class="v">${Core.brl(r.recebido)}</div><div class="n">${plural(r.qtd.PAGO, 'pago', 'pagos')}</div></div>
      <div class="kpi open"><div class="l">A receber</div><div class="v">${Core.brl(r.aberto)}</div><div class="n">${plural(r.qtd['EM ABERTO'], 'em aberto', 'em aberto')}</div></div>
      <div class="kpi late"><div class="l">Vencido</div><div class="v">${Core.brl(r.vencido)}</div><div class="n">${plural(r.qtd.VENCIDO, 'vencido', 'vencidos')}</div></div>
    </div>
    <div class="panel"><div class="panel-b"><div style="display:flex;justify-content:space-between"><span>Recebimento do mês</span><b>${Math.round(r.recebimento * 100)}%</b></div><div class="bar"><span style="width:${Math.round(r.recebimento * 100)}%"></span></div>
    ${r.lancamentos.length ? '' : `<p class="hint" style="margin:10px 0 0">Ainda não há lançamentos em ${Core.fmtMes(S.mes)}.</p>`}</div></div>
    <section class="panel"><div class="panel-h"><h2>Mensalidades de ${Core.fmtMes(S.mes)}</h2><span class="meta" id="iniTotal"></span></div><div class="panel-b">
      <div class="ini-ctrl"><input id="iniBusca" type="search" placeholder="Buscar cliente…" value="${esc(S.ini.busca)}" autocomplete="off">
      <label class="ini-ord">Ordenar por<select id="iniOrdem">${[['vencimento', 'Data de vencimento'], ['nome', 'Ordem alfabética'], ['situacao', 'Pago / não pago']].map(([v, t]) => `<option value="${v}" ${S.ini.ordem === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>
      <div class="chips" id="iniChips" style="margin-top:10px"></div></div>
      <div id="iniLista"></div></section>`;
}
const pagoOuGratis = (l) => l.status === 'PAGO' || l.status === 'GRÁTIS';
function listaInicio() {
  const el = $('#iniLista'); if (!el) return;
  const dias = +S.config.diasAlerta || 3;
  const todos = S.lancamentos.filter((l) => l.referencia === S.mes && cliente(l.clienteId)).map((l) => ({ l: Core.comStatus(l), c: cliente(l.clienteId) }));
  const filtros = {
    todos: () => true,
    pagos: (x) => pagoOuGratis(x.l),
    abertos: (x) => !pagoOuGratis(x.l),
    proximos: (x) => !pagoOuGratis(x.l) && x.l.dias !== null && x.l.dias >= 0 && x.l.dias <= dias
  };
  const nomes = { todos: 'Todos', pagos: 'Pagos', abertos: 'Não pagos', proximos: `Vencendo em até ${plural(dias, 'dia', 'dias')}` };
  $('#iniChips').innerHTML = Object.keys(filtros).map((k) => `<button class="chip ${S.ini.filtro === k ? 'on' : ''}" data-act="iniFiltro" data-f="${k}">${nomes[k]}<small>${todos.filter(filtros[k]).length}</small></button>`).join('');
  const q = Core.norm(S.ini.busca);
  const lista = todos.filter(filtros[S.ini.filtro]).filter((x) => !q || Core.norm(x.c.nome).includes(q));
  const porVenc = (a, b) => (a.l.vencimento || '9').localeCompare(b.l.vencimento || '9') || cmpNome(a.c, b.c);
  const ordens = { vencimento: porVenc, nome: (a, b) => cmpNome(a.c, b.c), situacao: (a, b) => (pagoOuGratis(a.l) - pagoOuGratis(b.l)) || porVenc(a, b) };
  lista.sort(ordens[S.ini.ordem] || porVenc);
  $('#iniTotal').textContent = `${plural(lista.length, 'mensalidade', 'mensalidades')} · ${Core.brl(Core.soma(lista.map((x) => x.l)))}`;
  el.innerHTML = lista.length ? lista.map(({ l, c }) => `<div class="row" data-go="#/cliente/${c.id}">${avatar(c.nome)}
      <div class="main"><div class="name">${esc(c.nome)}</div><div class="small">vence ${Core.fmtData(l.vencimento)}${subStatus(l) ? ' · ' + subStatus(l) : ''}</div></div>
      <div class="val">${l.status === 'GRÁTIS' ? 'grátis' : Core.brl(l.valor)}</div>${badge(l.status)}
      <div class="acts">${pagoOuGratis(l) ? '' : `<button class="btn sm wa" data-act="cobrar" data-c="${c.id}" data-l="${l.id}" title="Cobrar no WhatsApp">💬<span class="txt"> Cobrar</span></button>
      <button class="btn sm" data-act="pagar" data-l="${l.id}" title="Marcar como pago">✔<span class="txt"> Pago</span></button>`}</div></div>`).join('')
    : `<div class="row static hint">${todos.length ? 'Nenhuma mensalidade com esse filtro.' : `Nenhuma mensalidade em ${Core.fmtMes(S.mes)}.`}</div>`;
}

function abrirGerar() {
  const meses = [-1, 0, 1, 2].map((n) => Core.addMeses(Core.mesAtual(), n));
  const mesIni = meses.includes(S.mes) ? S.mes : Core.mesAtual();
  dialog(`<div class="dlg"><h2>Gerar mensalidades</h2>
    <label>Mês de referência<select id="gMes">${meses.map((m) => `<option value="${m}" ${m === mesIni ? 'selected' : ''}>${Core.fmtMes(m)}</option>`).join('')}</select></label>
    <div id="gInfo"></div>
    <div class="dlg-actions"><button class="btn" data-x>Cancelar</button><button class="btn primary" id="gOk">Gerar</button></div></div>`, (d) => {
    const calc = () => {
      const ref = $('#gMes', d).value; const novos = Core.gerarMensalidades(S.clientes, S.lancamentos, ref);
      const ja = S.lancamentos.filter((l) => l.referencia === ref && cliente(l.clienteId)).length;
      const tot = Core.soma(novos);
      $('#gInfo', d).innerHTML = novos.length
        ? `<p style="margin:0"><b>${plural(novos.length, 'cliente receberá', 'clientes receberão')}</b> um lançamento em ${Core.fmtMes(ref)} · total ${Core.brl(tot)}${ja ? ` <span class="hint">(${ja} já ${ja === 1 ? 'existe' : 'existem'} e não serão duplicados)</span>` : ''}</p>
           <div class="scroll">${novos.map((n) => { const c = cliente(n.clienteId); return `<div class="row static"><div class="main"><div class="name">${esc(c.nome)}</div><div class="small">vence ${Core.fmtData(n.vencimento)}</div></div><div class="val">${n.pago === 'GRATIS' ? 'grátis' : Core.brl(n.valor)}</div></div>`; }).join('')}</div>
           <p class="hint" style="margin:0">Usa o valor e o dia de vencimento de cada cliente. Clientes inativos não entram.</p>`
        : `<p class="hint" style="margin:0">Nada a gerar: todos os clientes ativos já têm lançamento em ${Core.fmtMes(ref)}.</p>`;
      $('#gOk', d).disabled = !novos.length; d._novos = novos; d._ref = ref;
    };
    $('#gMes', d).onchange = calc; calc();
    $('[data-x]', d).onclick = () => d.close();
    $('#gOk', d).onclick = async () => {
      $('#gOk', d).disabled = true;
      const salvos = await run(() => Store.salvarLancamentos(d._novos));
      if (!salvos) { $('#gOk', d).disabled = false; return; }
      S.lancamentos.push(...salvos); S.mes = d._ref; d.close(); render(); toast(`${plural(salvos.length, 'lançamento gerado', 'lançamentos gerados')}`);
    };
  });
}

/* ---------- CLIENTES ---------- */
function viewClientes() {
  return `<div class="page-head"><h1>Clientes</h1><div class="head-actions"><button class="btn primary" data-act="novoCliente">+ Novo cliente</button></div></div>
    <div class="toolbar"><input id="busca" type="search" placeholder="Buscar por nome, telefone ou observação…" value="${esc(S.cliBusca)}" autocomplete="off"></div>
    <div class="chips" id="chips" style="margin-bottom:12px"></div>
    <div class="panel" id="cliLista"></div>`;
}
function listaClientes() {
  const sits = S.clientes.map((c) => ({ c, s: Core.situacaoCliente(c, S.lancamentos) }));
  const filtros = { ativos: (x) => x.c.ativo, atraso: (x) => x.c.ativo && x.s.vencidos.length > 0, inativos: (x) => !x.c.ativo, todos: () => true };
  const nomes = { ativos: 'Ativos', atraso: 'Em atraso', inativos: 'Inativos', todos: 'Todos' };
  $('#chips').innerHTML = Object.keys(filtros).map((k) => `<button class="chip ${S.cliFiltro === k ? 'on' : ''}" data-act="filtro" data-f="${k}">${nomes[k]}<small>${sits.filter(filtros[k]).length}</small></button>`).join('');
  const q = Core.norm(S.cliBusca);
  let l = sits.filter(filtros[S.cliFiltro]).filter((x) => !q || Core.norm([x.c.nome, x.c.telefone, x.c.email, x.c.observacao].join(' ')).includes(q));
  l.sort(S.cliFiltro === 'atraso' ? (a, b) => b.s.diasAtraso - a.s.diasAtraso || cmpNome(a.c, b.c) : (a, b) => cmpNome(a.c, b.c));
  $('#cliLista').innerHTML = l.length ? l.map(({ c, s }) => {
    const tag = s.tag === 'EM ATRASO' ? `<span class="badge b-EM-ATRASO">Em atraso · ${plural(s.diasAtraso, 'dia', 'dias')}</span>` : badge(s.tag === 'EM DIA' ? 'EM DIA' : s.tag);
    return `<div class="row" data-go="#/cliente/${c.id}">${avatar(c.nome)}<div class="main"><div class="name">${esc(c.nome)}</div>
      <div class="small">${esc(c.telefone || 'sem telefone')}${s.proximo ? ' · próx. venc. ' + Core.fmtData(s.proximo.vencimento) : ''}</div></div>
      <div style="text-align:right"><div class="val">${Core.isentoEm(c) ? 'isento' : Core.brl(c.valor)}</div><div class="small">${tag}</div></div></div>`;
  }).join('') : `<div class="empty">${S.clientes.length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente ainda. Clique em “+ Novo cliente”.'}</div>`;
}

/* ---------- FICHA DO CLIENTE ---------- */
function viewFicha(id) {
  const c = cliente(id);
  if (!c) return `<div class="empty">Cliente não encontrado. <a href="#/clientes">Voltar</a></div>`;
  const s = Core.situacaoCliente(c, S.lancamentos);
  const hist = s.lancamentos.slice().sort((a, b) => b.vencimento.localeCompare(a.vencimento));
  const pend = s.vencidos.length || s.abertos.length;
  const tag = s.tag === 'EM ATRASO' ? `<span class="badge b-EM-ATRASO">Em atraso · ${Core.brl(s.valorVencido)}</span>` : badge(s.tag);
  return `<p class="no-print" style="margin:0 0 10px"><a href="#/clientes">‹ Clientes</a></p>
    <div class="page-head"><div style="display:flex;gap:14px;align-items:center">${avatar(c.nome, true)}<div><h1>${esc(c.nome)}</h1><div style="margin-top:4px">${tag}</div></div></div>
      <div class="head-actions"><button class="btn wa ${pend ? '' : 'disabled'}" data-act="cobrar" data-c="${c.id}">💬 Cobrar no WhatsApp</button><button class="btn" data-act="editarCliente" data-c="${c.id}">✎ Editar dados</button></div></div>
    <section class="panel"><div class="panel-h"><h2>Dados</h2></div><div class="panel-b"><dl class="info">
      <div><dt>Telefone</dt><dd>${esc(c.telefone) || '—'}</dd></div><div><dt>E-mail</dt><dd>${esc(c.email) || '—'}</dd></div>
      <div><dt>Mensalidade</dt><dd>${textoIsencao(c)}</dd></div><div><dt>Vence todo dia</dt><dd>${esc(c.diaVencimento)}</dd></div></dl></div></section>
    <section class="panel"><div class="panel-h"><h2>Observações</h2><button class="btn sm" data-act="salvarObs" data-c="${c.id}">Salvar</button></div>
      <div class="panel-b"><textarea id="obsCli" placeholder="Anotações sobre este cliente…" aria-label="Observações">${esc(c.observacao)}</textarea></div></section>
    <section class="panel"><div class="panel-h"><h2>Histórico de pagamentos</h2><button class="btn sm" data-act="novoLanc" data-c="${c.id}">+ Lançamento</button></div>
      ${hist.length ? hist.map((l) => `<div class="row static"><div class="main"><div class="name" style="text-transform:capitalize">${Core.fmtMes(l.referencia)}</div>
        <div class="small">vence ${Core.fmtData(l.vencimento)} · ${esc(l.forma)}${l.obs ? ' · ' + esc(l.obs) : ''}</div></div>
        <div style="text-align:right"><div class="val">${Core.brl(l.valor)}</div><div>${badge(l.status)}</div><div class="small">${subStatus(l)}</div></div>
        <div class="acts">${l.status === 'PAGO' || l.status === 'GRÁTIS' ? '' : `<button class="icon" data-act="pagar" data-l="${l.id}" title="Marcar como pago" aria-label="Marcar como pago">✔</button><button class="icon" data-act="cobrar" data-c="${c.id}" data-l="${l.id}" title="Cobrar" aria-label="Cobrar">💬</button>`}
        <button class="icon" data-act="editarLanc" data-l="${l.id}" title="Editar" aria-label="Editar">✎</button><button class="icon" data-act="delLanc" data-l="${l.id}" title="Excluir" aria-label="Excluir">🗑</button></div></div>`).join('')
        : '<div class="empty">Sem lançamentos ainda.</div>'}</section>`;
}

function textoIsencao(c) {
  if (!c.isento) return Core.brl(c.valor);
  if (!c.isentoAte) return 'Isento (grátis), sem prazo';
  if (Core.isentoEm(c)) return `Isento até ${Core.fmtMes(c.isentoAte)}${+c.valor ? `, depois ${Core.brl(c.valor)}` : ''}`;
  return `${Core.brl(c.valor)} <span class="hint">(isenção terminou em ${Core.fmtMes(c.isentoAte)})</span>`;
}
const PRAZOS_ISENCAO = [['', 'Sem prazo'], ['1', '1 mês (só este mês)'], ['2', '2 meses'], ['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses'], ['mes', 'Até um mês que eu escolher…']];
function abrirCliente(c) {
  const novo = !c; c = c || { nome: '', telefone: '', email: '', valor: '', diaVencimento: 10, observacao: '', ativo: true, isento: false };
  dialog(`<form class="dlg" id="fCli" autocomplete="off"><h2>${novo ? 'Novo cliente' : 'Editar cliente'}</h2><div class="grid">
    <label class="full">Nome *<input name="nome" required value="${esc(c.nome)}"></label>
    <label>Telefone (WhatsApp)<input name="telefone" type="tel" inputmode="tel" placeholder="(11) 91234-5678" value="${esc(c.telefone)}"></label>
    <label>E-mail<input name="email" type="email" value="${esc(c.email)}"></label>
    <label>Mensalidade (R$)<input name="valor" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(c.valor)}"></label>
    <label>Vence todo dia<input name="diaVencimento" type="number" inputmode="numeric" min="1" max="31" required value="${esc(c.diaVencimento)}"></label>
    <label class="chk"><input type="checkbox" name="ativo" ${c.ativo !== false ? 'checked' : ''}> Cliente ativo (recebe mensalidade)</label>
    <label class="chk"><input type="checkbox" name="isento" ${c.isento ? 'checked' : ''}> Isento (grátis)</label>
    <div class="full isen-box" id="isenBox" ${c.isento ? '' : 'hidden'}>
      <label>Por quanto tempo?<select name="isenPrazo">${PRAZOS_ISENCAO.map(([v, t]) => `<option value="${v}" ${(c.isentoAte ? 'mes' : '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
      <label id="isenMesL" ${c.isentoAte ? '' : 'hidden'}>Isento até (inclusive)<input name="isenAte" type="month" min="${Core.mesAtual()}" value="${esc(c.isentoAte || '')}"></label>
      <p class="hint full" id="isenInfo" style="margin:0"></p></div>
    <label class="full">Observações<textarea name="observacao">${esc(c.observacao)}</textarea></label></div>
    <p class="hint" style="margin:0">Mudar a mensalidade vale para os próximos meses; os já gerados não mudam.</p>
    <div class="error" id="cErr" hidden></div>
    <div class="dlg-actions">${novo ? '' : '<button type="button" class="btn danger left" id="cDel">Excluir cliente</button>'}<button type="button" class="btn" data-x>Cancelar</button><button class="btn primary">Salvar</button></div></form>`, (d) => {
    $('[data-x]', d).onclick = () => d.close();
    $('[name=nome]', d).focus();
    const fe = $('#fCli', d).elements;
    const ateDe = () => { const p = fe.isenPrazo.value; return p === 'mes' ? fe.isenAte.value : p ? Core.addMeses(Core.mesAtual(), +p - 1) : ''; };
    const infoIsen = () => {
      $('#isenBox', d).hidden = !fe.isento.checked;
      $('#isenMesL', d).hidden = fe.isenPrazo.value !== 'mes';
      const ate = ateDe(), v = parseFloat(fe.valor.value) || 0;
      $('#isenInfo', d).textContent = !fe.isento.checked ? '' : !ate ? 'Fica grátis até você desmarcar “Isento”.'
        : `Grátis até ${Core.fmtMes(ate)}. ${v ? `Depois volta a pagar ${Core.brl(v)} (valor da mensalidade acima).` : 'Preencha a mensalidade acima para ela voltar a ser cobrada depois.'}`;
    };
    fe.isento.onchange = () => { if (fe.isento.checked) fe.ativo.checked = true; infoIsen(); }; // isento é sempre cliente ativo
    fe.isenPrazo.onchange = () => { if (fe.isenPrazo.value === 'mes' && !fe.isenAte.value) fe.isenAte.value = Core.mesAtual(); infoIsen(); };
    fe.isenAte.oninput = infoIsen; fe.valor.oninput = infoIsen; infoIsen();
    if (!novo) $('#cDel', d).onclick = async () => {
      const n = S.lancamentos.filter((l) => l.clienteId === c.id).length;
      if (!confirm(`Excluir ${c.nome}?\n\nIsso também apaga ${plural(n, 'lançamento', 'lançamentos')} do histórico e não pode ser desfeito.\nSe ele só parou de pagar, prefira desmarcar “Cliente ativo”.`)) return;
      const ok = await run(async () => { await Store.removerCliente(c.id); return true; }); if (!ok) return;
      S.clientes = S.clientes.filter((x) => x.id !== c.id); S.lancamentos = S.lancamentos.filter((l) => l.clienteId !== c.id);
      d.close(); location.hash = '#/clientes'; render(); toast('Cliente excluído');
    };
    $('#fCli', d).onsubmit = async (e) => {
      e.preventDefault(); const f = e.target.elements;
      const dia = parseInt(f.diaVencimento.value, 10);
      if (!(dia >= 1 && dia <= 31)) { $('#cErr', d).textContent = 'O dia de vencimento deve ser entre 1 e 31.'; $('#cErr', d).hidden = false; return; }
      const isentoAte = f.isento.checked ? ateDe() : '';
      if (f.isento.checked && f.isenPrazo.value === 'mes' && !/^\d{4}-\d{2}$/.test(isentoAte)) { $('#cErr', d).textContent = 'Escolha até que mês o cliente fica isento.'; $('#cErr', d).hidden = false; return; }
      const obj = { ...c, nome: f.nome.value.trim().replace(/\s+/g, ' '), telefone: f.telefone.value.trim(), email: f.email.value.trim(),
        valor: parseFloat(f.valor.value) || 0, diaVencimento: dia, observacao: f.observacao.value.trim(), ativo: f.ativo.checked, isento: f.isento.checked, isentoAte };
      if (!obj.nome) return;
      const s = await run(() => Store.salvarCliente(obj)); if (!s) return;
      const i = S.clientes.findIndex((x) => x.id === s.id); if (i >= 0) S.clientes[i] = s; else S.clientes.push(s);
      if (novo || (s.ativo && !c.ativo)) await mensalidadeDoMesPara(s);
      d.close(); if (novo) location.hash = '#/cliente/' + s.id; render(); toast('Cliente salvo');
    };
  });
}

function abrirLancamento(l, clienteId) {
  const novo = !l; const c = cliente(clienteId || l.clienteId);
  const ref0 = Core.mesAtual();
  l = l || { clienteId: c.id, referencia: ref0, valor: Core.isentoEm(c, ref0) ? 0 : c.valor, vencimento: Core.vencimentoDoMes(ref0, c.diaVencimento), forma: 'PIX', pago: Core.isentoEm(c, ref0) ? 'GRATIS' : 'NÃO', dataPagamento: '', obs: '' };
  dialog(`<form class="dlg" id="fLan" autocomplete="off"><h2>${novo ? 'Novo lançamento' : 'Editar lançamento'} <span class="hint" style="font-weight:400">· ${esc(c.nome)}</span></h2><div class="grid">
    <label>Mês de referência<input type="month" name="referencia" required value="${esc(l.referencia)}"></label>
    <label>Valor (R$)<input name="valor" type="number" inputmode="decimal" step="0.01" min="0" required value="${esc(l.valor)}"></label>
    <label>Vencimento<input name="vencimento" type="date" required value="${esc(l.vencimento)}"></label>
    <label>Forma de pagamento<select name="forma">${['PIX', 'DINHEIRO', 'BOLETO', 'CRÉDITO', 'DÉBITO', 'OUTROS'].map((x) => `<option ${x === l.forma ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
    <label>Situação<select name="pago"><option value="NÃO" ${l.pago === 'NÃO' ? 'selected' : ''}>Não pago</option><option value="SIM" ${l.pago === 'SIM' ? 'selected' : ''}>Pago</option><option value="GRATIS" ${l.pago === 'GRATIS' ? 'selected' : ''}>Grátis</option></select></label>
    <label>Data do pagamento<input type="date" name="dataPagamento" value="${esc(l.dataPagamento)}"></label>
    <label class="full">Observação<input name="obs" value="${esc(l.obs)}" placeholder="opcional"></label></div>
    <div class="error" id="lErr" hidden></div>
    <div class="dlg-actions"><button type="button" class="btn" data-x>Cancelar</button><button class="btn primary">Salvar</button></div></form>`, (d) => {
    const f = $('#fLan', d).elements; let vencEditado = !novo;
    $('[data-x]', d).onclick = () => d.close();
    f.vencimento.onchange = () => { vencEditado = true; };
    f.referencia.onchange = () => { if (!vencEditado && f.referencia.value) f.vencimento.value = Core.vencimentoDoMes(f.referencia.value, c.diaVencimento); };
    f.pago.onchange = () => { if (f.pago.value === 'SIM' && !f.dataPagamento.value) f.dataPagamento.value = Core.hojeISO(); if (f.pago.value === 'NÃO') f.dataPagamento.value = ''; };
    $('#fLan', d).onsubmit = async (e) => {
      e.preventDefault();
      const obj = { ...l, referencia: f.referencia.value, valor: parseFloat(f.valor.value) || 0, vencimento: f.vencimento.value, forma: f.forma.value,
        pago: f.pago.value, dataPagamento: f.pago.value === 'SIM' ? (f.dataPagamento.value || Core.hojeISO()) : '', obs: f.obs.value.trim() };
      if (novo && S.lancamentos.some((x) => x.clienteId === c.id && x.referencia === obj.referencia) &&
          !confirm(`${c.nome} já tem lançamento em ${Core.fmtMes(obj.referencia)}. Criar outro mesmo assim?`)) return;
      // recorrência: valor diferente do da mensalidade → vale só este mês ou daqui pra frente?
      let atualizarCliente = false;
      if (!novo && obj.valor !== +l.valor && obj.valor !== +c.valor && obj.pago !== 'GRATIS') {
        const esc_ = await ask({ titulo: 'Você mudou o valor', texto: `A mensalidade de ${esc(c.nome)} é <b>${Core.brl(c.valor)}</b> e você colocou <b>${Core.brl(obj.valor)}</b>. Esse valor vale só para este mês ou para os próximos também?`,
          botoes: [{ label: 'Só este mês', value: 'mes' }, { label: 'Este mês e os próximos', value: 'sempre', cls: 'primary' }, { label: 'Voltar', value: null }] });
        if (!esc_) return; atualizarCliente = esc_ === 'sempre';
      }
      const s = await run(() => Store.salvarLancamento(obj)); if (!s) return;
      const i = S.lancamentos.findIndex((x) => x.id === s.id); if (i >= 0) S.lancamentos[i] = s; else S.lancamentos.push(s);
      if (atualizarCliente) { const cs = await run(() => Store.salvarCliente({ ...c, valor: obj.valor })); if (cs) Object.assign(c, cs); }
      d.close(); render(); toast(atualizarCliente ? `Salvo. Mensalidade de ${c.nome} agora é ${Core.brl(obj.valor)}.` : 'Lançamento salvo');
    };
  });
}

/* ---------- COBRANÇA (WhatsApp) ---------- */
function abrirCobranca(clienteId, lancId) {
  const c = cliente(clienteId); const pend = pendentesParaCobrar(clienteId, lancId);
  if (!pend.length) { toast('Nada pendente para cobrar.'); return; }
  const vars = Core.varsCobranca(c, pend);
  dialog(`<div class="dlg"><h2>💬 Cobrar ${esc(c.nome)}</h2>
    <div class="panel" style="margin:0">${pend.map((l) => `<div class="row static"><div class="main"><div class="name" style="text-transform:capitalize">${Core.fmtMes(l.referencia)}</div><div class="small">${subStatus(l)}</div></div><div class="val">${Core.brl(l.valor)}</div></div>`).join('')}</div>
    <label>Telefone (WhatsApp)<input id="cbFone" type="tel" inputmode="tel" placeholder="(11) 91234-5678" value="${esc(c.telefone)}"></label>
    <label>Mensagem (você pode editar antes de enviar)<textarea id="cbMsg" rows="6"></textarea></label>
    <div class="dlg-actions"><button class="btn left sm" id="cbRest" type="button">Restaurar padrão</button><button class="btn sm" id="cbSalva" type="button">Salvar como padrão</button></div>
    <div class="error" id="cbErr" hidden>Informe um telefone válido com DDD.</div>
    <div class="dlg-actions"><button class="btn" data-x>Fechar</button><a class="btn wa" id="cbGo" target="_blank" rel="noopener">Abrir WhatsApp</a></div></div>`, (d) => {
    const msg = $('#cbMsg', d), fone = $('#cbFone', d), go = $('#cbGo', d);
    msg.value = Core.renderTemplate(S.config.mensagemCobranca, vars);
    const atualiza = () => { const url = Core.linkWhatsApp(fone.value, msg.value); if (url) go.href = url; else go.removeAttribute('href'); go.classList.toggle('disabled', !url); $('#cbErr', d).hidden = !!url || !fone.value; };
    fone.oninput = msg.oninput = atualiza; atualiza();
    $('[data-x]', d).onclick = () => d.close();
    $('#cbRest', d).onclick = () => { msg.value = Core.renderTemplate(S.config.mensagemCobranca, vars); atualiza(); };
    $('#cbSalva', d).onclick = async () => {
      // guarda o texto atual como padrão, trocando os dados deste cliente de volta pelas variáveis
      let t = msg.value; const subs = [[vars.primeiro_nome, '{primeiro_nome}'], [vars.valor, '{valor}'], [vars.vencimento, '{vencimento}'], [vars.mes, '{mes}']];
      subs.forEach(([v, k]) => { if (v) t = t.split(v).join(k); });
      const cfg = await run(() => Store.salvarConfig({ ...S.config, mensagemCobranca: t }), 'Mensagem padrão salva'); if (cfg) S.config = cfg;
    };
    go.addEventListener('click', async () => {
      if (go.classList.contains('disabled')) return;
      if (fone.value.trim() !== (c.telefone || '').trim()) { const s = await run(() => Store.salvarCliente({ ...c, telefone: fone.value.trim() })); if (s) { Object.assign(c, s); } }
    });
  });
}

/* ---------- RELATÓRIO ---------- */
function viewRelatorio() {
  const r = Core.resumoMes(S.lancamentos.filter((l) => cliente(l.clienteId)), S.mes);
  const grupo = (st) => r.lancamentos.filter((l) => l.status === st).sort((a, b) => cmpNome(cliente(a.clienteId), cliente(b.clienteId)));
  const lista = (arr, vazio) => arr.length ? arr.map((l) => { const c = cliente(l.clienteId); return `<div class="row" data-go="#/cliente/${c.id}"><div class="main"><div class="name">${esc(c.nome)}</div><div class="small">vence ${Core.fmtData(l.vencimento)} · ${subStatus(l)}</div></div><div class="val">${Core.brl(l.valor)}</div></div>`; }).join('') : `<div class="empty">${vazio}</div>`;
  const pct = (x) => (x * 100).toFixed(1).replace('.', ',') + '%';
  return `<div class="page-head"><div><h1>Relatório mensal</h1><div class="sub print-only">Gerado em ${Core.fmtData(Core.hojeISO())}</div></div>
    <div class="head-actions">${navMes()}<button class="btn" data-act="csv">⬇ Exportar CSV</button><button class="btn primary" data-act="imprimir">🖨 Imprimir / PDF</button></div></div>
    <p class="print-only" style="font-size:18px;margin:0 0 10px"><b>${Core.fmtMes(S.mes)}</b></p>
    <div class="cards">
      <div class="kpi all"><div class="l">Previsto</div><div class="v">${Core.brl(r.previsto)}</div><div class="n">${r.lancamentos.length - r.qtd['GRÁTIS']} lançamentos${r.qtd['GRÁTIS'] ? ` + ${r.qtd['GRÁTIS']} grátis` : ''}</div></div>
      <div class="kpi ok"><div class="l">Recebido</div><div class="v">${Core.brl(r.recebido)}</div><div class="n">${pct(r.recebimento)} do previsto</div></div>
      <div class="kpi open"><div class="l">A receber</div><div class="v">${Core.brl(r.aberto)}</div><div class="n">${plural(r.qtd['EM ABERTO'], 'em aberto', 'em aberto')}</div></div>
      <div class="kpi late"><div class="l">Inadimplência</div><div class="v">${pct(r.inadimplencia)}</div><div class="n">${Core.brl(r.vencido)} · ${plural(r.qtd.VENCIDO, 'vencido', 'vencidos')}</div></div></div>
    <section class="panel danger"><div class="panel-h"><h2>Devedores (vencidos)</h2><span class="meta">${Core.brl(r.vencido)}</span></div>${lista(grupo('VENCIDO'), 'Nenhum vencido neste mês. 🎉')}</section>
    <section class="panel warn"><div class="panel-h"><h2>A vencer</h2><span class="meta">${Core.brl(r.aberto)}</span></div>${lista(grupo('EM ABERTO'), 'Nada em aberto.')}</section>
    <section class="panel good"><div class="panel-h"><h2>Recebidos</h2><span class="meta">${Core.brl(r.recebido)}</span></div>${lista(grupo('PAGO'), 'Nenhum pagamento neste mês ainda.')}</section>
    ${r.qtd['GRÁTIS'] ? `<section class="panel"><div class="panel-h"><h2>Grátis</h2><span class="meta">${r.qtd['GRÁTIS']}</span></div>${lista(grupo('GRÁTIS'), '')}</section>` : ''}`;
}
function baixar(nome, conteudo, tipo) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([conteudo], { type: tipo })); a.download = nome; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
function exportarCSV() {
  const r = Core.resumoMes(S.lancamentos.filter((l) => cliente(l.clienteId)), S.mes);
  const linhas = [['Cliente', 'Telefone', 'Referência', 'Vencimento', 'Valor', 'Status', 'Forma', 'Data do pagamento', 'Observação']]
    .concat(r.lancamentos.sort((a, b) => cmpNome(cliente(a.clienteId), cliente(b.clienteId))).map((l) => { const c = cliente(l.clienteId); return [c.nome, c.telefone, Core.fmtMes(l.referencia), Core.fmtData(l.vencimento), String(l.valor).replace('.', ','), l.status, l.forma, Core.fmtData(l.dataPagamento), l.obs]; }));
  baixar(`relatorio-${S.mes}.csv`, Core.csv(linhas), 'text/csv;charset=utf-8');
}

/* ---------- ACESSOS (só o(a) administrador(a)) ---------- */
const souAdmin = () => Store.mode === 'sheets' && window.Acessos && Acessos.ativo && Acessos.ehAdmin(Store.usuario().email);
function viewAcessos() {
  if (!souAdmin()) return `<div class="page-head"><h1>Acessos</h1></div><section class="panel"><div class="panel-b">Só a conta de administrador(a) vê esta tela.</div></section>`;
  const semLista = !Acessos.listaPublicaId();
  return `<div class="page-head"><div><h1>Acessos</h1><div class="sub">Quem pode entrar no app. Cada pessoa vê só a própria planilha, e todas ficam no seu Google Drive.</div></div></div>
    ${semLista ? `<section class="panel warn"><div class="panel-h"><h2>⚠️ Falta um passo de configuração</h2></div><div class="panel-b">
      <p style="margin:0 0 12px">Para os outros aparelhos conseguirem conferir quem tem acesso, o app precisa de uma <b>lista pública</b> (ela guarda só um código de cada e-mail, não o e-mail). Enquanto isso, só a sua conta entra.</p>
      <div id="acLP"><button class="btn primary" data-act="acCriarLista">Criar lista pública</button></div></div></section>` : ''}
    <section class="panel"><div class="panel-h"><h2>Liberar acesso</h2></div><div class="panel-b">
      <form id="fAc" class="ac-form"><label>Nome<input name="nome" placeholder="Ex.: Maria" autocomplete="off"></label>
      <label>E-mail da conta Google<input name="email" type="email" required placeholder="nome@gmail.com" autocomplete="off" inputmode="email"></label>
      <button class="btn primary" type="submit">Liberar</button></form></div></section>
    <section class="panel"><div class="panel-h"><h2>Pessoas com acesso</h2></div><div id="acLista"><div class="row static">Carregando…</div></div></section>`;
}
function linhaAcesso(a, admin) {
  return `<div class="row static">${avatar(a.nome || a.email)}<div class="main"><div class="name">${esc(a.nome || a.email.split('@')[0])}${admin ? '<span class="tag">administrador(a)</span>' : ''}</div>
    <div class="small">${a.codigo ? `código <b class="cod">${esc(a.codigo)}</b> · ` : ''}${esc(a.email)}${a.adicionadoEm ? ' · liberado em ' + Core.fmtData(a.adicionadoEm) : ''}${a.planilha ? ` · <a href="${esc(Planilhas.linkPara(a.planilha))}" target="_blank" rel="noopener">planilha</a>` : ''}</div></div>
    ${admin ? '' : `<div class="acts"><button class="btn sm danger" data-act="acDel" data-e="${esc(a.email)}">Retirar acesso</button></div>`}</div>`;
}
async function carregarAcessos() {
  let lista = await run(() => Store.listarAcessos());
  if (!lista) return;
  S.acessos = lista;
  // mantém tudo em dia: cria a planilha de quem ainda não tem e atualiza a lista pública
  if (Acessos.listaPublicaId()) {
    if (lista.some((a) => !a.planilha || !a.codigo)) { const s2 = await run(() => Store.salvarAcessos(lista)); if (s2) S.acessos = lista = s2; }
    else Acessos.publicar(lista.map((a) => a.codigo)).catch((e) => toast(e.message, { err: true }));
  }
  const eu = Store.usuario();
  const el = $('#acLista'); if (!el) return;
  el.innerHTML = linhaAcesso({ email: eu.email, nome: eu.nome }, true) + (lista.length ? lista.map((a) => linhaAcesso(a)).join('') : '<div class="row static hint">Ninguém liberado ainda além de você.</div>');
  const f = $('#fAc');
  if (f) f.onsubmit = async (e) => {
    e.preventDefault();
    const email = f.email.value.trim().toLowerCase(), nome = f.nome.value.trim();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Digite um e-mail válido.', { err: true });
    if (Acessos.ehAdmin(email) || S.acessos.some((a) => a.email === email)) return toast('Esse e-mail já tem acesso.', { err: true });
    const nova = [...S.acessos, { email, nome, adicionadoEm: Core.hojeISO() }];
    const bt = f.querySelector('button'); bt.disabled = true; bt.textContent = 'Criando a planilha…';
    const ok = await run(() => Store.salvarAcessos(nova), `Acesso liberado. A planilha de ${nome || email} foi criada no seu Drive e compartilhada.`);
    bt.disabled = false; bt.textContent = 'Liberar';
    if (ok) { f.reset(); carregarAcessos(); }
  };
}

/* ---------- AJUSTES ---------- */
function viewConfig() {
  const u = Store.usuario();
  return `<div class="page-head"><h1>Ajustes</h1></div>
    <section class="panel"><div class="panel-h"><h2>Mensagem de cobrança padrão</h2></div><div class="panel-b">
      <p class="hint" style="margin:0 0 6px">Clique para inserir um campo automático no texto:</p>
      <div class="vars" id="vars">${['primeiro_nome', 'nome', 'valor', 'vencimento', 'mes', 'qtd'].map((v) => `<button type="button" data-v="${v}">{${v}}</button>`).join('')}</div>
      <textarea id="cfgMsg" rows="5">${esc(S.config.mensagemCobranca)}</textarea>
      <div class="preview" id="cfgPrev"></div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn primary" data-act="salvarMsg">Salvar mensagem</button><button class="btn" data-act="restMsg">Restaurar texto original</button></div></div></section>
    <section class="panel"><div class="panel-h"><h2>Alertas</h2></div><div class="panel-b"><label style="max-width:260px">Avisar vencimentos com até quantos dias?<input id="cfgDias" type="number" min="0" max="30" inputmode="numeric" value="${esc(S.config.diasAlerta)}"></label>
      <div style="margin-top:12px"><button class="btn primary" data-act="salvarDias">Salvar</button></div></div></section>
    <section class="panel"><div class="panel-h"><h2>Conta e dados</h2></div><div class="panel-b">
      <p style="margin:0 0 12px"><b>${esc(u.nome)}</b><br><span class="hint">${esc(u.email || '')}</span></p>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-act="atualizar">↻ Atualizar dados agora</button><button class="btn" data-act="backup">⬇ Baixar backup (JSON)</button>${Store.planilhaUrl && Store.planilhaUrl() ? `<a class="btn" href="${esc(Store.planilhaUrl())}" target="_blank" rel="noopener">📄 Abrir a planilha</a>` : ''}
      <button class="btn danger" data-act="sair">${Store.mode === 'demo' ? 'Restaurar dados de demonstração' : 'Sair da conta'}</button></div>
      ${Store.mode === 'demo' ? '<p class="hint" style="margin:12px 0 0">Você está no <b>modo demonstração</b>: os dados ficam só neste aparelho. Depois da configuração do Google, o app usa a planilha de verdade.</p>' : ''}</div></section>`;
}
function bindConfig() {
  const ta = $('#cfgMsg'); if (!ta) return;
  const ex = S.clientes.find((c) => c.ativo) || S.clientes[0];
  const prev = () => { const v = ex ? Core.varsCobranca(ex, [{ valor: ex.valor, vencimento: Core.vencimentoDoMes(Core.mesAtual(), ex.diaVencimento), referencia: Core.mesAtual() }]) : {}; $('#cfgPrev').textContent = Core.renderTemplate(ta.value, v); };
  ta.oninput = prev; prev();
  $('#vars').onclick = (e) => { const b = e.target.closest('button[data-v]'); if (!b) return; const t = `{${b.dataset.v}}`, i = ta.selectionStart ?? ta.value.length;
    ta.value = ta.value.slice(0, i) + t + ta.value.slice(ta.selectionEnd ?? i); ta.focus(); ta.selectionStart = ta.selectionEnd = i + t.length; prev(); };
}

/* ---------- eventos globais ---------- */
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) { const r = e.target.closest('[data-go]'); if (r && !e.target.closest('a,button')) location.hash = r.dataset.go; return; }
  const a = b.dataset.act, d = b.dataset;
  if (a === 'pagar') return marcarPago(d.l);
  if (a === 'cobrar') return abrirCobranca(d.c, d.l);
  if (a === 'gerar') return abrirGerar();
  if (a === 'mes') { S.mes = Core.addMeses(S.mes, +d.d); return render(); }
  if (a === 'novoCliente') return abrirCliente(null);
  if (a === 'editarCliente') return abrirCliente(cliente(d.c));
  if (a === 'novoLanc') return abrirLancamento(null, d.c);
  if (a === 'editarLanc') return abrirLancamento(lanc(d.l));
  if (a === 'delLanc') return excluirLancamento(d.l);
  if (a === 'filtro') { S.cliFiltro = d.f; return listaClientes(); }
  if (a === 'iniFiltro') { S.ini.filtro = d.f; return listaInicio(); }
  if (a === 'verAtraso') { S.cliFiltro = 'atraso'; return; }
  if (a === 'imprimir') return window.print();
  if (a === 'csv') return exportarCSV();
  if (a === 'salvarObs') { const c = cliente(d.c); const s = await run(() => Store.salvarCliente({ ...c, observacao: $('#obsCli').value.trim() }), 'Observação salva'); if (s) Object.assign(c, s); return; }
  if (a === 'salvarMsg') { const cfg = await run(() => Store.salvarConfig({ ...S.config, mensagemCobranca: $('#cfgMsg').value }), 'Mensagem salva'); if (cfg) S.config = cfg; return; }
  if (a === 'restMsg') { $('#cfgMsg').value = MSG_PADRAO; $('#cfgMsg').dispatchEvent(new Event('input')); return; }
  if (a === 'salvarDias') { const n = Math.min(30, Math.max(0, parseInt($('#cfgDias').value, 10) || 0)); const cfg = await run(() => Store.salvarConfig({ ...S.config, diasAlerta: n }), 'Salvo'); if (cfg) S.config = cfg; return; }
  if (a === 'atualizar') return recarregar(false);
  if (a === 'acDel') {
    const alvo = S.acessos.find((x) => x.email === d.e); if (!alvo) return;
    if (!confirm(`Retirar o acesso de ${alvo.nome || alvo.email}? A pessoa sai do app em até 5 minutos (ou na próxima vez que abrir) e deixa de ver a planilha, que continua no seu Drive.`)) return;
    const ok = await run(() => Store.salvarAcessos(S.acessos.filter((x) => x.email !== d.e)), 'Acesso retirado de ' + (alvo.nome || alvo.email));
    if (ok) carregarAcessos(); return;
  }
  if (a === 'acCriarLista') {
    b.disabled = true; b.textContent = 'Criando…';
    const id = await run(() => Acessos.criarListaPublica());
    if (!id) { b.disabled = false; b.textContent = 'Criar lista pública'; return; }
    $('#acLP').innerHTML = `<p style="margin:0 0 8px">✅ Lista criada. Falta só ligar ela ao app: envie este código para quem configura o app (variável <b>ACESSOS_ID</b> no GitHub):</p><div class="codigo">${esc(id)}</div>`;
    return;
  }
  if (a === 'backup') return baixar(`backup-clientes-${Core.hojeISO()}.json`, JSON.stringify({ clientes: S.clientes, lancamentos: S.lancamentos, config: S.config }, null, 2), 'application/json');
  if (a === 'sair') {
    if (!confirm(Store.mode === 'demo' ? 'Restaurar os dados de demonstração? Suas alterações de teste serão perdidas.' : 'Sair da conta?')) return;
    await run(() => Store.sair()); S.carregado = false; location.hash = '#/'; return init();
  }
});
document.addEventListener('change', async (e) => {
  if (e.target.id !== 'impArq' || !e.target.files[0]) return;
  let dados;
  try { dados = JSON.parse(await e.target.files[0].text()); } catch { dados = null; }
  e.target.value = '';
  if (!dados || !Array.isArray(dados.clientes) || !Array.isArray(dados.lancamentos)) return toast('Esse arquivo não tem dados de clientes válidos.', { err: true });
  if (!confirm(`Copiar ${dados.clientes.length} clientes e ${dados.lancamentos.length} lançamentos para a planilha do Google?`)) return;
  toast('Copiando… não feche o app.');
  const ok = await run(async () => { await Store.importar(dados); return true; }, 'Dados copiados para a planilha');
  if (ok) recarregar(true);
});
document.addEventListener('input', (e) => {
  if (e.target.id === 'busca') { S.cliBusca = e.target.value; listaClientes(); }
  if (e.target.id === 'iniBusca') { S.ini.busca = e.target.value; listaInicio(); }
  if (e.target.id === 'iniOrdem') { S.ini.ordem = e.target.value; listaInicio(); }
});
// ao voltar para o app (principalmente no celular) e a cada 5 min, busca dados novos
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.carregado && !$('dialog[open]')) recarregar(true); });
setInterval(() => { if (!document.hidden && S.carregado && !$('dialog[open]')) recarregar(true); }, 300000);

async function init() {
  render();
  await run(() => Store.init());
  await recarregar(true);
}
if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
init();
