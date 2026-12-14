# Controle de Clientes — mini CRM (versão 2.1, etapa 2: Google Sheets)

App para controlar clientes e mensalidades: clientes com ficha, lançamentos por mês, mensalidades recorrentes, cobrança por WhatsApp, relatório mensal e alertas. Funciona no computador (Windows, via Electron) e no iPhone (como página web instalada na tela inicial) — com **o mesmo código** (`web/`).

**Estado atual:** o app já fala com o Google Sheets (login com a conta Google de cada pessoa). Para ligar, siga o **`GUIA-CONFIGURACAO.md`**. Enquanto o Google não estiver configurado (`web/config.js` vazio), o app abre no **modo demonstração**, com os dados só no aparelho. Para forçar o modo demonstração, abra com `?demo` no endereço.

## Como testar agora

- **No navegador:** abra `web/index.html` (duplo clique). Para testar no celular, precisa estar em um endereço https (etapa 2).
- **Como app de computador:** instale o [Node.js](https://nodejs.org) (LTS) e, na pasta do projeto:
  ```
  npm install
  npm start
  ```
- **Testes automáticos:** `node tests/core.test.js` (lógica), `node tests/desktop-auth.test.js` (login do .exe com Google simulado), `node tests/ui.test.js` (telas, modo demonstração) e `node tests/sheets.test.js` (telas + login + planilha com Google simulado). Os dois últimos exigem `npm i playwright`.

## O que tem

- **Início:** em atraso e vencendo nos próximos N dias (padrão 3), resumo do mês, botão **Gerar mensalidades**.
- **Clientes:** busca e filtros (ativos, em atraso, inativos). **Ficha** com telefone, e-mail, mensalidade, dia de vencimento, observações e histórico.
- **Recorrência:** cada cliente tem valor e dia de vencimento; “Gerar mensalidades” cria o lançamento do mês para quem está ativo, sem duplicar. Ao mudar o valor de um lançamento o app pergunta se vale **só este mês** ou **daqui pra frente**.
- **WhatsApp:** mensagem de cobrança padrão editável (campos `{primeiro_nome}`, `{nome}`, `{valor}`, `{vencimento}`, `{mes}`, `{qtd}`) e ajustável antes de enviar.
- **Relatório mensal:** previsto, recebido, a receber, inadimplência, devedores; imprimir/PDF e CSV.
- **Ajustes:** mensagem padrão, dias de alerta, backup JSON.

## Estrutura

- `web/core.js` — regras de negócio (status, recorrência, cobrança, resumos), sem dependências.
- `web/store-demo.js` — camada de dados de demonstração. `web/store-sheets.js` — camada do Google Sheets (API v4), **mesma interface** (`carregar`, `salvarCliente`, `salvarLancamento(s)`, `removerCliente`, `removerLancamento`, `salvarConfig`, `usuario`, `sair`, `importar`). Ela substitui a de demonstração quando o `config.js` tem as chaves.
- `web/auth.js` — login Google. No navegador/iPhone: redirecionamento para a página do Google (token de 1 hora, renovado sozinho ao reabrir). No `.exe`: pede ao `main.js`.
- `web/config.js` — IDs do Google e da planilha. **Gerado pelo GitHub Actions** (`tools/gerar-config.js`) a partir das Variables/Secrets do repositório.
- `main.js` + `preload.js` — casca Electron. Login pelo navegador do Windows (PKCE + endereço local 127.0.0.1); o acesso fica guardado criptografado na pasta do usuário do Windows; as chamadas ao Sheets passam pelo `main.js`.
- `.github/workflows/` — `publicar-web.yml` (GitHub Pages) e `gerar-exe.yml` (instalador do Windows).
- `web/app.js`, `styles.css`, `index.html` — telas. `manifest.webmanifest` + `sw.js` + `icons/` — instalação no iPhone.
- `web/seed.js` — dados migrados (gerado por `tools/migrar.py`).

## Sobre a migração

- Os 76 nomes viraram 76 clientes, cada um com seu lançamento de **novembro/2026**. Mensalidade = valor do lançamento; dia de vencimento = dia da data de vencimento. Os lançamentos GRATIS viraram clientes **isentos**.
- A coluna ATENÇÃO (ex.: “OUTUBRO”) virou **observação do cliente**. Os atrasos de meses anteriores **não** foram criados como lançamentos: se quiser que apareçam em atraso, crie o lançamento de outubro na ficha do cliente.
- Revisar: um cliente veio com vencimento em 15/01/2027, provavelmente erro de digitação na planilha antiga.
- **Os dados reais dos clientes não ficam no GitHub** (o repositório é público). Eles ficam no arquivo `dados-migrados.json`, guardado por você, e entram na planilha pelo botão **Escolher arquivo de dados**, que aparece no Início quando a planilha está vazia. O `web/seed.js` só tem clientes fictícios para o modo demonstração. Os testes de tela usam os dados reais de `dados-privados/seed.js` (pasta ignorada pelo Git).

## Como os dados ficam na planilha

- Abas **Clientes**, **Lancamentos** e **Config**, criadas pelo app (com cabeçalho na linha 1). Cada linha tem um **id**: não apague nem altere essa coluna.
- Dá para corrigir dados direto na planilha (valor, datas, nome, `SIM`/`NÃO`). Datas podem ser digitadas como `2026-11-15` ou `15/11/2026`.
- Linhas novas devem ser criadas **pelo app** (linha sem id é ignorada).
- As colunas `atualizadoEm`/`atualizadoPor` mostram quem mexeu por último. Colunas extras que você criar à direita são preservadas.
- Duas pessoas mexendo no **mesmo** lançamento ao mesmo tempo: vale a última gravação. Antes de gravar, o app procura a linha pelo id, então incluir ou apagar linhas na planilha não bagunça nada.
