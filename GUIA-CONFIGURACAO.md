# Guia de configuração (só navegador, controle de acesso, planilhas no Drive do(a) administrador(a))

Já está tudo configurado para `https://nathan-ag-c.github.io/controle-clientes/`. Este guia serve para conferir ou refazer.

## Google Cloud (projeto "Controle de Clientes")

1. **APIs ativadas:** Google Sheets API, **Google Drive API** e **Google Picker API**.
2. **Google Auth Platform → Acesso a dados:** escopos `openid`, `.../auth/userinfo.email`, `.../auth/userinfo.profile` e `https://www.googleapis.com/auth/drive.file`. Nenhum escopo "confidencial" (o antigo `.../auth/spreadsheets` foi retirado).
3. **Clientes:** um cliente **Aplicativo da Web** com
   - Origem JavaScript: `https://nathan-ag-c.github.io`
   - URI de redirecionamento: `https://nathan-ag-c.github.io/controle-clientes/` (com a barra final)
4. **Branding:** página inicial e política de privacidade (`.../controle-clientes/privacidade.html`), domínio autorizado `nathan-ag-c.github.io`.
5. **Público-alvo:** Externo, **Em produção**.
6. **Credenciais → Chave de API "Lista de acessos (site)":** APIs permitidas = Google Sheets API e Google Picker API; sites permitidos = `https://nathan-ag-c.github.io/*` **e** `https://docs.google.com/*` (sem esse segundo, o seletor do Google mostra "chave de desenvolvedor inválida", porque ele roda dentro de docs.google.com).

## GitHub (nathan-ag-c/controle-clientes)

- **Settings → Pages → Source: GitHub Actions.**
- **Settings → Secrets and variables → Actions → Variables:**
  - `GOOGLE_WEB_CLIENT_ID` = ID do cliente Web
  - `ADMIN_EMAILS` = e-mail do(a) administrador(a) (nathan2901@gmail.com)
  - `GOOGLE_API_KEY` = chave de API acima
  - `ACESSOS_ID` = ID da planilha "Lista de acessos do app (nao editar)" (compartilhada como "Qualquer pessoa com o link: Leitor"; guarda só os códigos de acesso de 6 caracteres, sem nomes nem e-mails)
- Depois de mudar uma variável, rode **Actions → Publicar versão web → Run workflow**.
- Cada alteração na branch `main` publica o site sozinho (aba **Actions → Publicar versão web**).

## Liberar uma pessoa (administrador(a))

1. Entrar no app com a conta de administrador(a) → **🔐 Acessos**.
2. Nome + e-mail da conta Google → **Liberar**. O app cria "Controle de Clientes – Nome" no Drive do(a) administrador(a), compartilha com a pessoa (o Google manda um e-mail avisando) e gera um **código de acesso** de 6 caracteres. O código aparece na tela Acessos e na aba "Acessos" da planilha do(a) administrador(a) (coluna "codigo de acesso", ao lado do nome), vai para a aba Config da planilha da pessoa e para a lista pública.
3. **Retirar acesso** tira a pessoa do app e tira o compartilhamento. A planilha fica com o(a) administrador(a).

## Primeiro uso de cada pessoa liberada

1. Abrir o endereço no navegador → **Entrar com Google**.
2. Aparece **"Acesso não liberado"**. Quem já foi liberado(a) toca em **Já fui liberado(a): abrir minha planilha** e escolhe "Controle de Clientes – Nome" no seletor do Google. Só uma vez; vale para todos os aparelhos. Quem não foi liberado(a) fica nessa tela.
3. Para trazer clientes antigos: **Início → Escolher arquivo de dados** (`dados-migrados.json` ou um backup).
4. iPhone: Safari → **Compartilhar → Adicionar à Tela de Início**. Se o seletor não abrir bem no iPhone, faça o passo 2 uma vez pelo navegador do computador.

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| `redirect_uri_mismatch` | O URI de redirecionamento no Google Cloud precisa ser idêntico ao endereço do site, com a barra final. |
| "Não consegui procurar sua planilha no Google Drive (403)" | Ative a **Google Drive API** no projeto do Google Cloud. |
| App abre em **modo demonstração** | Falta a variável `GOOGLE_WEB_CLIENT_ID`, ou o site não foi publicado depois de criá-la. |
| "A chave de desenvolvedor da API é inválida" (no seletor) | Na chave de API, inclua `https://docs.google.com/*` nos sites permitidos e a Google Picker API nas APIs. Pode levar até 5 minutos para valer. |
| "Acesso não liberado" | A conta não está na lista da tela Acessos. |
| "Acesso vencido" | Normal: o acesso vale 1 hora. Ao reabrir, renova sozinho; se pedir, toque em **Entrar de novo**. |
| Não marcou a permissão | Na tela do Google, permita o acesso aos arquivos usados pelo app. |
