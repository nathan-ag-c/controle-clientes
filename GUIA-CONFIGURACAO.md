# Guia de configuração — Google + GitHub (etapa 2)

Faça na ordem. Leva por volta de 40 minutos na primeira vez. Onde aparecer **SEUUSUARIO**, use o seu usuário do GitHub; onde aparecer **controle-clientes**, use o nome do repositório (se escolher outro, troque em todos os lugares).

No fim você terá:
- a versão do iPhone em `https://SEUUSUARIO.github.io/controle-clientes/`
- o instalador do Windows (`.exe`) gerado pelo GitHub
- os dois usando a mesma planilha do Google, cada pessoa com a própria conta

---

## Parte A — GitHub: subir o projeto

1. Entre em github.com → botão **New** (novo repositório).
   - Nome: `controle-clientes`
   - **Public** (o GitHub Pages gratuito só funciona em repositório público; os dados dos clientes ficam na planilha, não no código).
   - Não marque nenhuma opção de README/.gitignore. **Create repository**.
2. Na página do repositório vazio, clique em **uploading an existing file**.
3. Descompacte o zip no seu PC e **arraste o conteúdo da pasta** (não a pasta em si) para a página: `web`, `tests`, `tools`, `.github`, `main.js`, `preload.js`, `package.json`, `package-lock.json`, `.gitignore`, `LEIA-ME.md`, `GUIA-CONFIGURACAO.md`. **Commit changes**.
4. Confira se apareceu a pasta **`.github/workflows`** com 2 arquivos. Se não apareceu (o Windows às vezes esconde pastas que começam com ponto), crie à mão: **Add file → Create new file**, digite o nome `.github/workflows/publicar-web.yml`, cole o conteúdo do arquivo e salve. Faça o mesmo com `gerar-exe.yml`.
5. **Settings → Pages → Build and deployment → Source: GitHub Actions.**

> O GitHub vai tentar publicar logo depois do upload. Se a primeira execução falhar (aba **Actions**, ícone vermelho), é normal: o Pages ainda não estava ligado. Ela roda de novo na Parte E.

## Parte B — A planilha

1. Na **sua** conta Google, crie uma planilha em branco (sheets.new) e dê o nome **Controle de Clientes**. Não precisa criar abas: o app cria `Clientes`, `Lancamentos` e `Config` sozinho.
2. **Compartilhar** → adicione as duas contas Google do seu amigo como **Editor**.
3. Copie o **ID** da planilha: é o pedaço do link entre `/d/` e `/edit`.
   `https://docs.google.com/spreadsheets/d/`**`1AbC...xyz`**`/edit`

## Parte C — Google Cloud

Entre em **console.cloud.google.com** com a sua conta.

**1. Criar o projeto**
- No seletor de projetos (canto superior esquerdo) → **Novo projeto** → nome `Controle de Clientes` → **Criar**. Confirme que ele ficou selecionado.

**2. Ligar a API do Sheets**
- Menu → **APIs e serviços → Biblioteca** → procure **Google Sheets API** → **Ativar**.

**3. Tela de consentimento (Google Auth Platform)**
- Menu → **APIs e serviços → Tela de consentimento OAuth** (abre a "Google Auth Platform") → **Começar / Get started**.
- Nome do app: `Controle de Clientes`. E-mail de suporte: o seu.
- Público-alvo (**Audience**): **Externo / External**.
- E-mail de contato: o seu. Aceite a política → **Criar**.

**4. Permissões (Data Access / Acesso a dados)**
- **Adicionar ou remover escopos** → marque:
  - `.../auth/userinfo.email`
  - `.../auth/userinfo.profile`
  - `openid`
  - `https://www.googleapis.com/auth/spreadsheets` (se não aparecer na lista, cole em "adicionar escopos manualmente")
- **Atualizar** → **Salvar**.

**5. Cliente para o iPhone (Clients / Clientes → Criar cliente)**
- Tipo: **Aplicativo da Web**. Nome: `Web (iPhone)`.
- **Origens JavaScript autorizadas:** `https://SEUUSUARIO.github.io`
- **URIs de redirecionamento autorizados:** `https://SEUUSUARIO.github.io/controle-clientes/`
  ⚠️ Com `https`, tudo minúsculo e **com a barra no final**. Precisa ser idêntico, senão o Google mostra `redirect_uri_mismatch`.
- **Criar** → copie o **ID do cliente** (termina em `.apps.googleusercontent.com`).

**6. Cliente para o Windows (Criar cliente de novo)**
- Tipo: **App para computador / Desktop app**. Nome: `Windows`.
- **Criar** → copie o **ID do cliente** e a **Chave secreta do cliente** (começa com `GOCSPX-`). Copie a chave na hora; se o Google não mostrar de novo, é só criar outra chave nesse mesmo cliente.

**7. Publicar o app**
- **Público-alvo / Audience → Publicar app → Confirmar.** O status deve mudar para **Em produção**.
- Por que: em "Teste" o login vence a cada 7 dias. Em produção sem verificação funciona normalmente; cada pessoa só vê uma vez o aviso **"O Google não verificou este app"** (limite de 100 usuários ao todo, sobra muito). **Não** precisa enviar para verificação.

## Parte D — Passar as chaves para o GitHub

No repositório: **Settings → Secrets and variables → Actions**.

Aba **Variables → New repository variable** (crie 3):

| Nome | Valor |
|---|---|
| `GOOGLE_WEB_CLIENT_ID` | ID do cliente **Web (iPhone)** |
| `GOOGLE_DESKTOP_CLIENT_ID` | ID do cliente **Windows** |
| `SPREADSHEET_ID` | ID da planilha (Parte B) |

Aba **Secrets → New repository secret** (crie 1):

| Nome | Valor |
|---|---|
| `GOOGLE_DESKTOP_CLIENT_SECRET` | chave secreta `GOCSPX-...` do cliente **Windows** |

A chave secreta fica só no instalador do Windows, nunca no site público.

## Parte E — Gerar e publicar

1. Aba **Actions → Publicar versão web → Run workflow**. Espere ficar verde (1 a 2 min). O site fica em `https://SEUUSUARIO.github.io/controle-clientes/`.
2. Aba **Actions → Gerar instalador do Windows → Run workflow**. Leva uns 5 min. Ao terminar, abra a execução e baixe **instalador-windows** em **Artifacts** (vem um .zip com o `.exe` dentro).
   - Para ter um link fixo de download: em **Releases → Create a new release**, crie a etiqueta `v2.1.0` e publique. O GitHub gera o `.exe` e anexa na Release sozinho.

Sempre que você mudar algo no código pelo GitHub, o site atualiza sozinho. O `.exe` só muda quando você roda o passo 2 de novo.

## Parte F — Primeiro uso (nesta ordem)

1. **No navegador do PC**, abra o site e clique em **Entrar com Google** com a **sua** conta.
   - Aviso "O Google não verificou este app" → **Avançado** → **Acessar Controle de Clientes (não seguro)**.
   - Na tela de permissões, **marque a caixa de planilhas**.
   - O app cria as abas e mostra **"Planilha vazia"** → **Escolher arquivo de dados** → escolha o arquivo **dados-migrados.json** (enviado separado, não fica no GitHub porque tem os dados dos clientes). Confira na planilha se entraram 76 clientes.
   - Procure o cliente com vencimento em 15/01/2027 (veio assim da planilha antiga) e corrija.
2. **No iPhone do seu amigo**: Safari → abra o endereço → entre com a conta dele → botão **Compartilhar → Adicionar à Tela de Início**. Abra pelo ícone e entre de novo para testar.
3. **No PC dele**: rode o instalador. O Windows vai mostrar **"O Windows protegeu o computador"** → **Mais informações → Executar assim mesmo**. Abra o app → **Entrar com Google** → abre o navegador → escolha a conta → volte para o app.

## O que me contar (etapa 3)

Para cada aparelho, me diga se **deu certo** ou mande **print da tela** ou **o texto exato do erro**:
- [ ] Login no navegador do PC (sua conta)
- [ ] Importação dos 76 clientes
- [ ] Login no Safari do iPhone
- [ ] Login pelo ícone da Tela de Início do iPhone (e se, depois de 1 hora, ele renova sozinho ao reabrir)
- [ ] Instalação e login do `.exe`
- [ ] Uma alteração feita no iPhone aparece no PC (botão **Atualizar dados agora** em Ajustes)

## Problemas comuns

| Mensagem | O que fazer |
|---|---|
| `redirect_uri_mismatch` | O endereço da Parte C-5 não está idêntico ao do site (confira barra final, maiúsculas, nome do repositório). |
| "não tem permissão de editar a planilha" | Compartilhe a planilha com aquela conta como **Editor**. |
| "Planilha não encontrada" | Confira a variável `SPREADSHEET_ID` e rode a Parte E-1 de novo. |
| App abre em **modo demonstração** | Faltou alguma variável da Parte D, ou o workflow não rodou depois de criá-las. |
| "Acesso vencido" no iPhone | Normal: no navegador o acesso vale 1 hora. Ao reabrir, o app tenta renovar sozinho; se pedir, toque em **Entrar de novo**. |
| `access_denied` / "não deu permissão" | Na tela do Google, marque a permissão de planilhas. |
