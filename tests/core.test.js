const assert = require('assert'); const C = require('../web/core.js');
C.setHoje('2026-12-14');
// status
assert.deepStrictEqual(C.statusDe({ pago: 'SIM', vencimento: '2026-11-05' }), { status: 'PAGO', dias: null });
assert.strictEqual(C.statusDe({ pago: 'GRATIS' }).status, 'GRÁTIS');
assert.strictEqual(C.statusDe({ pago: 'NÃO', vencimento: '2026-12-13' }).status, 'VENCIDO');
assert.strictEqual(C.statusDe({ pago: 'NÃO', vencimento: '2026-12-14' }).status, 'EM ABERTO'); // vence hoje ainda não é vencido
assert.strictEqual(C.statusDe({ pago: 'NÃO', vencimento: '2026-12-17' }).dias, 3);
// vencimento no mês
assert.strictEqual(C.vencimentoDoMes('2027-02', 30), '2027-02-28');
assert.strictEqual(C.vencimentoDoMes('2028-02', 31), '2028-02-29');
assert.strictEqual(C.vencimentoDoMes('2026-12', 5), '2026-12-05');
assert.strictEqual(C.addMeses('2026-12', 1), '2027-01'); assert.strictEqual(C.addMeses('2026-01', -1), '2025-12');
assert.strictEqual(C.fmtMes('2026-10'), 'outubro/2026');
// geração: ativos, sem duplicar, isento e inativo
const cl = [{ id: 'a', ativo: true, valor: 30, diaVencimento: 10 }, { id: 'b', ativo: false, valor: 30, diaVencimento: 10 },
            { id: 'c', ativo: true, valor: 35, diaVencimento: 31, isento: true }, { id: 'd', ativo: true, valor: 0, diaVencimento: 5 },
            { id: 'e', ativo: true, valor: 50, diaVencimento: 5 }];
const ls = [{ clienteId: 'e', referencia: '2026-12' }];
const g = C.gerarMensalidades(cl, ls, '2026-12');
assert.deepStrictEqual(g.map((x) => x.clienteId), ['a', 'c']);
assert.strictEqual(g[0].valor, 30); assert.strictEqual(g[1].pago, 'GRATIS'); assert.strictEqual(g[1].vencimento, '2026-12-31');
assert.strictEqual(C.gerarMensalidades(cl, ls.concat(g), '2026-12').length, 0); // idempotente
// recorrência: valor do cliente alterado só vale para os próximos meses
cl[0].valor = 45; assert.strictEqual(C.gerarMensalidades(cl, ls.concat(g), '2027-01').find((x) => x.clienteId === 'a').valor, 45);
assert.strictEqual(ls.concat(g).find((x) => x.clienteId === 'a').valor, 30); // mês já gerado intacto
// telefone
assert.strictEqual(C.normalizarFone('(11) 91234-5678'), '5511912345678');
assert.strictEqual(C.normalizarFone('+55 11 91234-5678'), '5511912345678');
assert.strictEqual(C.normalizarFone('011 3333-4444'), '551133334444');
assert.strictEqual(C.normalizarFone('1234'), ''); assert.strictEqual(C.normalizarFone(''), '');
// mensagem
const v = C.varsCobranca({ nome: 'Maria da Silva' }, [{ valor: 35, vencimento: '2026-11-10', referencia: '2026-11' }, { valor: 35, vencimento: '2026-10-10', referencia: '2026-10' }]);
assert.strictEqual(v.mes, 'outubro e novembro'); assert.strictEqual(v.vencimento, '10/10/2026'); assert.strictEqual(v.primeiro_nome, 'Maria');
assert.ok(/70,00/.test(v.valor));
assert.strictEqual(C.renderTemplate('Oi {primeiro_nome} {x}', v), 'Oi Maria {x}');
assert.ok(C.linkWhatsApp('11 91234-5678', 'olá & tchau').includes('text=ol%C3%A1%20%26%20tchau'));
// resumo e alertas
const L = [{ id: 1, clienteId: 'a', referencia: '2026-12', valor: 100, vencimento: '2026-12-01', pago: 'SIM' },
           { id: 2, clienteId: 'a', referencia: '2026-12', valor: 50, vencimento: '2026-12-10', pago: 'NÃO' },
           { id: 3, clienteId: 'a', referencia: '2026-12', valor: 50, vencimento: '2026-12-16', pago: 'NÃO' },
           { id: 4, clienteId: 'a', referencia: '2026-12', valor: 50, vencimento: '2026-12-30', pago: 'NÃO' },
           { id: 5, clienteId: 'c', referencia: '2026-12', valor: 0, vencimento: '2026-12-30', pago: 'GRATIS' }];
const r = C.resumoMes(L, '2026-12');
assert.strictEqual(r.previsto, 250); assert.strictEqual(r.recebido, 100); assert.strictEqual(r.vencido, 50); assert.strictEqual(r.aberto, 100);
assert.ok(Math.abs(r.inadimplencia - 0.2) < 1e-9);
const al = C.alertas(cl, L, 3);
assert.strictEqual(al.vencidos.length, 1); assert.strictEqual(al.proximos.length, 1); assert.strictEqual(al.proximos[0].id, 3);
// cliente inativo não gera alerta
assert.strictEqual(C.alertas([{ id: 'a', ativo: false }], L, 3).vencidos.length, 0);
assert.strictEqual(C.situacaoCliente({ id: 'a', ativo: true }, L).tag, 'EM ATRASO');
// isenção com prazo: grátis até o mês informado, depois volta a cobrar o valor do cliente
const ci = { id: 'i', ativo: true, isento: true, isentoAte: '2027-02', valor: 50, diaVencimento: 10 };
assert.strictEqual(C.isentoEm(ci, '2027-02'), true); assert.strictEqual(C.isentoEm(ci, '2027-03'), false);
assert.strictEqual(C.isentoEm({ ...ci, isentoAte: '' }, '2030-01'), true, 'sem prazo');
assert.strictEqual(C.isentoEm({ ...ci, isento: false }, '2027-01'), false);
let gi = C.gerarMensalidades([ci], [], '2027-01')[0]; assert.strictEqual(gi.pago, 'GRATIS'); assert.strictEqual(gi.valor, 0);
gi = C.gerarMensalidades([ci], [], '2027-03')[0]; assert.strictEqual(gi.pago, 'NÃO'); assert.strictEqual(gi.valor, 50);
console.log('core OK');
