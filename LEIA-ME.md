# Controle de Clientes — mini CRM (versão 3)

App para controlar clientes e mensalidades: ficha do cliente, lançamentos por mês, mensalidades recorrentes, cobrança por WhatsApp, relatório mensal e alertas.

- **Só pelo navegador**, no PC e no iPhone: `https://nathan-ag-c.github.io/controle-clientes/`
  - No iPhone: Safari → **Compartilhar → Adicionar à Tela de Início**.
  - No PC (Chrome/Edge): ícone **Instalar** na barra de endereço, se quiser abrir como um app.
- **Cada pessoa tem a própria planilha.** Ao entrar com a conta Google, o app cria (na primeira vez) uma planilha **"Controle de Clientes"** no Google Drive daquela conta. Nos outros aparelhos da mesma pessoa, ele encontra essa mesma planilha. Uma pessoa não vê os clientes da outra.
- Permissão pedida ao Google: **drive.file** (o app só enxerga os arquivos que ele mesmo criou). Não tem acesso às outras planilhas nem aos outros arquivos de ninguém.

## Primeiro acesso de cada pessoa

1. Abrir o endereço → **Entrar com Google** → permitir.
2. A planilha nasce vazia. Para trazer clientes da planilha antiga: **Início → Escolher arquivo de dados** → arquivo `.json` (ex.: `dados-migrados.json`). Também aceita um backup baixado em **Ajustes**.
3. Ou cadastrar os clientes pelo botão **+ Novo cliente**.

## Mensalidades

- **Automáticas:** ao abrir o app, as mensalidades do mês atual são criadas sozinhas para os clientes ativos (uma vez por mês; o mês fica anotado em Config → `mesesGerados`, então um lançamento apagado não volta). Cliente novo ganha a do mês na hora do cadastro. O botão **Gerar outro mês** serve para adiantar o mês seguinte.
- **Isenção com prazo:** na ficha do cliente → Editar dados → marcar **Isento** (isso marca **Cliente ativo** sozinho) → **Por quanto tempo?** (sem prazo, 1/2/3/6/12 meses ou até um mês escolhido). Depois do prazo, a mensalidade volta a ser gerada com o valor do cliente. Fica na coluna `isentoAte` da aba Clientes.
- **Início → Mensalidades do mês:** busca por cliente, filtros (Todos, Pagos, Não pagos, Vencendo em até N dias) e ordenação (data de vencimento, ordem alfabética, pago/não pago). As setas do "Resumo do mês" trocam o mês.

## Como os dados ficam na planilha

- Abas **Clientes**, **Lancamentos** e **Config**, com cabeçalho na linha 1. Cada linha tem um **id**: não apague nem altere essa coluna.
- Dá para corrigir dados direto na planilha (valor, datas, nome, `SIM`/`NÃO`). Datas podem ser `2026-11-15` ou `15/11/2026`.
- Linhas novas devem ser criadas **pelo app** (linha sem id é ignorada).
- `atualizadoEm`/`atualizadoPor` mostram quem mexeu por último. Colunas extras criadas à direita são preservadas.
- Não renomeie a planilha: é pelo nome "Controle de Clientes" que o app a encontra num aparelho novo. Se ela for apagada, o app cria outra vazia.
- O acesso ao Google no navegador vale 1 hora; ao reabrir, o app renova sozinho.

## Estrutura

- `web/core.js` — regras de negócio (status, recorrência, cobrança, resumos), sem dependências.
- `web/auth.js` — login Google por redirecionamento (sem pop-up, funciona na Tela de Início do iPhone).
- `web/store-sheets.js` — dados no Google Sheets (API v4): acha ou cria a planilha da conta, cria abas, grava pela coluna id.
- `web/store-demo.js` + `web/seed.js` — modo demonstração com clientes **fictícios** (abre sozinho se o Google não estiver configurado, ou com `?demo` no endereço).
- `web/app.js`, `styles.css`, `index.html`, `manifest.webmanifest`, `sw.js`, `icons/` — telas e instalação.
- `web/privacidade.html` — página de privacidade exigida pelo Google.
- `web/config.js` — ID do cliente OAuth. **Gerado pelo GitHub Actions** (`tools/gerar-config.js`) a partir da variável `GOOGLE_WEB_CLIENT_ID`.
- `.github/workflows/publicar-web.yml` — publica no GitHub Pages a cada alteração na branch `main`.

## Testes

- `node tests/core.test.js` — lógica (roda também no GitHub a cada publicação).
- `node tests/ui.test.js` — telas no modo demonstração (desktop e iPhone).
- `node tests/sheets.test.js` — login + planilhas com o Google **simulado**: cada conta com sua planilha, aparelho novo achando a mesma planilha, token vencendo, planilha apagada.
- Os dois últimos exigem `npm i playwright` e usam os dados reais em `dados-privados/seed.js` (pasta fora do GitHub).

## Sobre a migração

- Os 76 nomes da planilha antiga viraram 76 clientes, cada um com seu lançamento de **novembro/2026**. Lançamentos GRATIS viraram clientes **isentos**. A coluna ATENÇÃO virou observação do cliente.
- Revisar: um cliente veio com vencimento em 15/01/2027, provavelmente erro de digitação na planilha antiga.
- **Os dados reais não ficam no GitHub** (o repositório é público). Ficam no arquivo `dados-migrados.json`, guardado à parte.
