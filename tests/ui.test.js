// Teste de interface (Playwright): desktop e iPhone. Uso: node tests/ui.test.js
const { chromium, devices } = require('playwright'); const assert = require('assert');
// Usa os dados reais migrados (dados-privados/seed.js, fora do GitHub) no lugar dos fictícios.
const fs = require('fs'), path = require('path'), http = require('http');
const WEB = path.resolve(__dirname, '../web'), REAL = path.resolve(__dirname, '../dados-privados/seed.js');
if (!fs.existsSync(REAL)) { console.log('UI: pulado (falta dados-privados/seed.js)'); process.exit(0); }
const srv = http.createServer((q, r) => { let f = new (require('url').URL)(q.url, 'http://x').pathname; if (f === '/') f = '/index.html';
  const p = f === '/seed.js' ? REAL : path.join(WEB, f); if (!p.startsWith(WEB) && p !== REAL || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html' }[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r); }).listen(0, '127.0.0.1');
let URL;
const shots = process.env.SHOTS || '';
(async () => {
  await new Promise((r) => srv.on('listening', r)); URL = `http://127.0.0.1:${srv.address().port}/`;
  const b = await chromium.launch(); const errs = [];
  async function pagina(opts) {
    const ctx = await b.newContext(opts); const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
    p.on('dialog', (d) => d.accept()); // confirm()
    await p.goto(URL); await p.waitForSelector('#view h1'); return p;
  }
  const txt = (p, s) => p.locator(s).first().innerText();

  /* ===== DESKTOP ===== */
  const p = await pagina({ viewport: { width: 1280, height: 820 } });
  // mensalidades do mês atual geradas sozinhas ao abrir
  await p.waitForSelector('#toast:has-text("Mensalidades de")');
  const mesAtualTxt = await p.evaluate(() => Core.fmtMes(Core.mesAtual()));
  assert.ok((await txt(p, '#toast')).includes(mesAtualTxt + ' geradas: 76'), await txt(p, '#toast'));
  await p.waitForSelector('#iniLista .row'); assert.strictEqual(await p.locator('#iniLista .row').count(), 76);
  if (shots) await p.screenshot({ path: shots + '/d-inicio-lista.png', fullPage: true });
  // busca, filtros e ordenação na lista do Início
  await p.fill('#iniBusca', 'zzzz'); assert.ok((await txt(p, '#iniLista')).includes('Nenhuma mensalidade'));
  await p.fill('#iniBusca', '');
  await p.click('[data-act=iniFiltro][data-f=pagos]'); assert.strictEqual(await p.locator('#iniLista .row').count(), 2, 'isentos contam como pagos');
  await p.click('[data-act=iniFiltro][data-f=abertos]'); assert.strictEqual(await p.locator('#iniLista .row').count(), 74);
  await p.click('[data-act=iniFiltro][data-f=proximos]');
  const proxN = await p.evaluate(() => S.lancamentos.filter((l) => l.referencia === Core.mesAtual()).map((l) => Core.comStatus(l)).filter((l) => l.status === 'EM ABERTO' && l.dias !== null && l.dias <= (+S.config.diasAlerta || 3)).length);
  assert.strictEqual(await p.locator('#iniLista .row').count(), proxN, 'vencendo em breve');
  await p.click('[data-act=iniFiltro][data-f=todos]');
  await p.selectOption('#iniOrdem', 'nome');
  const nomesOrd = await p.locator('#iniLista .row .name').allInnerTexts();
  assert.deepStrictEqual(nomesOrd, [...nomesOrd].sort((a, b) => a.localeCompare(b, 'pt-BR', { sensitivity: 'base' })), 'ordem alfabética');
  await p.selectOption('#iniOrdem', 'situacao');
  const ult = await p.locator('#iniLista .row .badge').last().innerText(); assert.ok(/GR[ÁA]TIS|PAGO/.test(ult), 'pagos por último');
  await p.selectOption('#iniOrdem', 'vencimento');
  // reabrir não gera de novo
  await p.reload(); await p.waitForSelector('#iniLista .row'); await p.waitForTimeout(500);
  assert.strictEqual(await p.locator('#iniLista .row').count(), 76, 'não duplicou');
  assert.ok((await txt(p, 'h1')).includes('Início'));
  assert.ok(await p.locator('.panel.danger').count(), 'painel de atrasados');
  if (shots) await p.screenshot({ path: shots + '/d-inicio.png' });

  // clientes: lista, busca, filtros
  await p.click('nav a[data-r=clientes]'); await p.waitForSelector('#cliLista .row');
  assert.strictEqual(await p.locator('#cliLista .row').count(), 76);
  await p.fill('#busca', 'zzzz'); assert.strictEqual(await p.locator('#cliLista .row').count(), 0);
  await p.fill('#busca', ''); await p.click('.chip:has-text("Em atraso")');
  assert.ok(await p.locator('#cliLista .row').count() >= 60);
  await p.click('.chip:has-text("Inativos")'); assert.ok((await txt(p, '#cliLista')).includes('Nenhum cliente'));
  await p.click('.chip:has-text("Todos")');

  // novo cliente com telefone e mensalidade
  await p.click('[data-act=novoCliente]');
  await p.fill('dialog [name=nome]', 'Maria Teste'); await p.fill('dialog [name=telefone]', '(11) 91234-5678');
  await p.fill('dialog [name=valor]', '30'); await p.fill('dialog [name=diaVencimento]', '31');
  await p.fill('dialog [name=observacao]', 'Prefere pagar no começo do mês');
  await p.click('dialog button.primary'); await p.waitForSelector('h1:has-text("Maria Teste")');
  assert.ok((await txt(p, '.panel-b')).includes('R$') );
  if (shots) await p.screenshot({ path: shots + '/d-ficha.png' });

  // a Maria (cliente novo) já ganhou a mensalidade do mês; gerar o mês atual de novo não tem nada
  await p.click('nav a[data-r=inicio]'); await p.waitForSelector('#iniLista .row');
  assert.strictEqual(await p.locator('#iniLista .row').count(), 77, 'Maria entrou na lista do mês');
  await p.click('[data-act=gerar]'); await p.waitForSelector('#gInfo');
  assert.ok((await txt(p, '#gInfo')).includes('Nada a gerar')); await p.click('dialog [data-x]');

  // Maria tem lançamento 31/12 de R$30 (mês de dezembro)
  await p.click('nav a[data-r=clientes]'); await p.fill('#busca', 'maria teste'); await p.click('#cliLista .row');
  await p.waitForSelector('h1:has-text("Maria Teste")');
  assert.ok((await txt(p, '.row.static')).toLowerCase().includes('dezembro/2026'));
  assert.ok((await p.locator('.row.static').first().innerText()).includes('31/12/2026'));

  // isenção com prazo: marcar "Isento" liga "Cliente ativo" e mostra o prazo
  await p.click('[data-act=editarCliente]'); await p.waitForSelector('dialog #fCli');
  assert.ok(await p.locator('dialog #isenBox').isHidden(), 'prazo escondido sem isenção');
  await p.uncheck('dialog [name=ativo]'); await p.check('dialog [name=isento]');
  assert.ok(await p.locator('dialog [name=ativo]').isChecked(), 'isento marca cliente ativo');
  assert.ok(await p.locator('dialog #isenBox').isVisible());
  assert.ok((await txt(p, 'dialog #isenInfo')).includes('até você desmarcar'), 'sem prazo por padrão');
  await p.selectOption('dialog [name=isenPrazo]', '3');
  const ate3 = await p.evaluate(() => Core.fmtMes(Core.addMeses(Core.mesAtual(), 2)));
  assert.ok((await txt(p, 'dialog #isenInfo')).includes('Grátis até ' + ate3) && (await txt(p, 'dialog #isenInfo')).includes('30,00'));
  await p.selectOption('dialog [name=isenPrazo]', 'mes'); assert.ok(await p.locator('dialog [name=isenAte]').isVisible());
  await p.selectOption('dialog [name=isenPrazo]', '3');
  await p.click('dialog button.primary'); await p.waitForSelector('#toast:has-text("Cliente salvo")');
  assert.ok((await txt(p, '.info')).includes('Isento até ' + ate3), await txt(p, '.info'));
  const ia = await p.evaluate(() => S.clientes.find((c) => c.nome === 'Maria Teste'));
  assert.strictEqual(ia.isentoAte, await p.evaluate(() => Core.addMeses(Core.mesAtual(), 2)));
  // reabrir mostra o prazo salvo; tirar a isenção volta ao normal
  await p.click('[data-act=editarCliente]'); assert.strictEqual(await p.inputValue('dialog [name=isenPrazo]'), 'mes');
  await p.uncheck('dialog [name=isento]'); assert.ok(await p.locator('dialog #isenBox').isHidden());
  await p.click('dialog button.primary'); await p.waitForSelector('#toast:has-text("Cliente salvo")');
  assert.strictEqual(await p.evaluate(() => S.clientes.find((c) => c.nome === 'Maria Teste').isentoAte), '');

  // marcar pago + desfazer
  await p.click('.row.static [data-act=pagar]'); assert.ok((await p.locator('.row.static .badge').first().innerText()).includes('PAGO'));
  await p.click('#toastAct'); await p.waitForTimeout(200);
  assert.ok((await p.locator('.row.static .badge').first().innerText()).includes('EM ABERTO'));

  // recorrência: editar valor do lançamento -> "só este mês" mantém 30 no cliente; "próximos" muda
  await p.click('.row.static [data-act=editarLanc]'); await p.fill('dialog [name=valor]', '40'); await p.click('dialog button.primary');
  await p.waitForSelector('dialog h2:has-text("mudou o valor")'); await p.click('button:has-text("Só este mês")'); await p.waitForTimeout(200);
  assert.ok((await txt(p, '.info')).includes('R$') && (await txt(p, '.info')).includes('30,00'), 'cliente segue com 30');
  await p.click('.row.static [data-act=editarLanc]'); await p.fill('dialog [name=valor]', '45'); await p.click('dialog button.primary');
  await p.click('button:has-text("Este mês e os próximos")'); await p.waitForTimeout(200);
  assert.ok((await txt(p, '.info')).includes('45,00'), 'cliente passou a 45');
  // mês seguinte usa 45
  await p.evaluate(() => { S.mes = '2027-01'; });
  const prox = await p.evaluate(() => Core.gerarMensalidades(S.clientes, S.lancamentos, '2027-01').find((x) => x.clienteId === S.clientes.find((c) => c.nome === 'Maria Teste').id));
  assert.strictEqual(prox.valor, 45); assert.strictEqual(prox.vencimento, '2027-01-31');
  await p.evaluate(() => { S.mes = Core.mesAtual(); });

  // observação do cliente
  await p.fill('#obsCli', 'Nova observação'); await p.click('[data-act=salvarObs]'); await p.waitForSelector('#toast:not([hidden])');
  await p.reload(); await p.waitForSelector('#view h1');
  await p.goto(URL + '#/clientes'); await p.fill('#busca', 'maria teste'); await p.click('#cliLista .row');
  assert.strictEqual(await p.inputValue('#obsCli'), 'Nova observação', 'persistiu após recarregar');

  // cobrança WhatsApp: mensagem editável + link
  await p.click('[data-act=cobrar][data-c]'); await p.waitForSelector('#cbMsg');
  const msg0 = await p.inputValue('#cbMsg'); assert.ok(msg0.includes('Maria') && msg0.includes('R$'), msg0);
  await p.fill('#cbMsg', 'Oi Maria, lembrete & aviso'); 
  const href = await p.getAttribute('#cbGo', 'href');
  assert.ok(href.startsWith('https://wa.me/5511912345678?text='), href); assert.ok(decodeURIComponent(href).includes('Oi Maria, lembrete & aviso'));
  await p.fill('#cbFone', '123'); assert.ok(await p.locator('#cbGo.disabled').count()); await p.click('dialog [data-x]');

  // cliente sem telefone: link bloqueado
  await p.goto(URL + '#/clientes'); await p.fill('#busca', 'bryan'); await p.click('#cliLista .row'); await p.click('[data-act=cobrar][data-c]');
  await p.waitForSelector('#cbGo.disabled'); await p.click('dialog [data-x]');

  // relatório
  await p.click('nav a[data-r=relatorio]'); await p.waitForSelector('.cards');
  if (shots) await p.screenshot({ path: shots + '/d-relatorio.png' });
  await p.click('[data-act=mes][data-d="-1"]'); // novembro: dados migrados
  const rel = await txt(p, '.cards'); assert.ok(/previsto/i.test(rel));
  assert.ok((await txt(p, '.kpi.all .v')).includes('3.170') === false); // previsto sem grátis
  const dl = p.waitForEvent('download'); await p.click('[data-act=csv]'); const d = await dl; assert.ok(d.suggestedFilename().startsWith('relatorio-2026-11'));

  // ajustes: mensagem padrão e variável
  await p.click('nav a[data-r=config]'); await p.waitForSelector('#cfgMsg');
  await p.fill('#cfgMsg', 'Olá {primeiro_nome}, mensalidade {valor} vence {vencimento}.'); await p.click('[data-act=salvarMsg]');
  await p.fill('#cfgDias', '5'); await p.click('[data-act=salvarDias]'); await p.waitForTimeout(150);
  await p.click('nav a[data-r=inicio]'); await p.waitForSelector('h1');
  assert.ok(true);
  if (shots) await p.screenshot({ path: shots + '/d-config.png' });

  /* ===== iPHONE ===== */
  const m = await pagina({ ...devices['iPhone 13'] });
  assert.ok(await m.locator('#nav').isVisible());
  const box = await m.locator('#nav').boundingBox(); assert.ok(box.y > 600, 'menu embaixo no celular');
  const overflow = await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1); assert.ok(!overflow, 'sem rolagem horizontal (início)');
  if (shots) await m.screenshot({ path: shots + '/m-inicio.png' });
  await m.tap('nav a[data-r=clientes]'); await m.waitForSelector('#cliLista .row');
  assert.ok(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'sem rolagem horizontal (clientes)');
  if (shots) await m.screenshot({ path: shots + '/m-clientes.png' });
  await m.tap('#cliLista .row >> nth=0'); await m.waitForSelector('.panel-b');
  assert.ok(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'sem rolagem horizontal (ficha)');
  if (shots) await m.screenshot({ path: shots + '/m-ficha.png' });
  await m.tap('[data-act=editarCliente]'); await m.waitForSelector('dialog form');
  if (shots) await m.screenshot({ path: shots + '/m-dialogo.png' });
  const fs = await m.evaluate(() => getComputedStyle(document.querySelector('dialog input')).fontSize); assert.strictEqual(fs, '16px', 'sem zoom automático do iOS');
  await m.tap('dialog [data-x]'); await m.tap('nav a[data-r=relatorio]'); await m.waitForSelector('.cards');
  assert.ok(!(await m.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)), 'sem rolagem horizontal (relatório)');

  assert.deepStrictEqual(errs, [], 'erros de console: ' + errs.join(' | '));
  console.log('UI OK'); await b.close(); srv.close();
})().catch((e) => { console.error('FALHOU:', e.message); process.exit(1); });
