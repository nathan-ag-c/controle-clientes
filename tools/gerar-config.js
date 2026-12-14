// Gera web/config.js a partir das variáveis do repositório (usado pelo GitHub Actions).
//   GOOGLE_WEB_CLIENT_ID  ID do cliente OAuth (Aplicativo da Web)
//   ADMIN_EMAILS          e-mail(s) da administradora, separados por vírgula
//   GOOGLE_API_KEY        chave de API (só leitura da lista pública de acessos; restrita ao site)
//   ACESSOS_ID            ID da planilha "lista de acessos" criada pela tela Acessos
const fs = require('fs'); const path = require('path');
const env = (k) => (process.env[k] || '').trim();
const cfg = {
  webClientId: env('GOOGLE_WEB_CLIENT_ID'),
  admins: env('ADMIN_EMAILS').split(',').map((e) => e.trim().toLowerCase()).filter(Boolean),
  apiKey: env('GOOGLE_API_KEY'),
  acessosId: env('ACESSOS_ID')
};
fs.writeFileSync(path.join(__dirname, '..', 'web', 'config.js'),
  '/* Gerado automaticamente pelo GitHub Actions. */\nwindow.APP_CONFIG = ' + JSON.stringify(cfg) + ';\n');
const falta = ['GOOGLE_WEB_CLIENT_ID', 'ADMIN_EMAILS', 'GOOGLE_API_KEY', 'ACESSOS_ID'].filter((k) => !env(k));
console.log(falta.length ? 'config.js gerado. Faltando: ' + falta.join(', ') : 'config.js gerado.');
