# Guia de configuração (versão 3: só navegador, uma planilha por pessoa)

Já está tudo configurado para `https://nathan-ag-c.github.io/controle-clientes/`. Este guia serve para conferir ou refazer.

## Google Cloud (projeto "Controle de Clientes")

1. **APIs ativadas:** Google Sheets API e **Google Drive API**.
2. **Google Auth Platform → Acesso a dados:** escopos `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` e `https://www.googleapis.com/auth/drive.file`. Nenhum escopo "confidencial" (o antigo `.../auth/spreadsheets` foi retirado).
3. **Clientes:** um cliente **Aplicativo da Web** com
   - Origem JavaScript: `https://nathan-ag-c.github.io`
   - URI de redirecionamento: `https://nathan-ag-c.github.io/controle-clientes/` (com a barra final)
4. **Branding:** página inicial e política de privacidade (`.../controle-clientes/privacidade.html`), domínio autorizado `nathan-ag-c.github.io`.
5. **Público-alvo:** Externo, **Em produção**.

## GitHub (nathan-ag-c/controle-clientes)

- **Settings → Pages → Source: GitHub Actions.**
- **Settings → Secrets and variables → Actions → Variables:** `GOOGLE_WEB_CLIENT_ID` = ID do cliente Web.
- Cada alteração na branch `main` publica o site sozinho (aba **Actions → Publicar versão web**).

## Primeiro uso de cada pessoa

1. Abrir o endereço no navegador → **Entrar com Google**.
2. Se aparecer aviso do Google sobre o app, seguir por **Avançado → Acessar Controle de Clientes**.
3. O app cria a planilha "Controle de Clientes" no Google Drive da pessoa.
4. Para trazer os clientes antigos: **Início → Escolher arquivo de dados → `dados-migrados.json`**. Só na conta de quem vai cuidar desses clientes.
5. iPhone: Safari → **Compartilhar → Adicionar à Tela de Início**. PC: ícone **Instalar** na barra de endereço (opcional).

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| `redirect_uri_mismatch` | O URI de redirecionamento no Google Cloud precisa ser idêntico ao endereço do site, com a barra final. |
| "Não consegui procurar sua planilha no Google Drive (403)" | Ative a **Google Drive API** no projeto do Google Cloud. |
| App abre em **modo demonstração** | Falta a variável `GOOGLE_WEB_CLIENT_ID`, ou o site não foi publicado depois de criá-la. |
| "Acesso vencido" | Normal: o acesso vale 1 hora. Ao reabrir, renova sozinho; se pedir, toque em **Entrar de novo**. |
| Não marcou a permissão | Na tela do Google, permita o acesso aos arquivos usados pelo app. |
