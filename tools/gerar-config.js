// Gera web/config.js a partir das variáveis de ambiente (usado pelo GitHub Actions).
const fs = require('fs'); const path = require('path');
const cfg = { webClientId: process.env.GOOGLE_WEB_CLIENT_ID || '' };
fs.writeFileSync(path.join(__dirname, '..', 'web', 'config.js'),
  '/* Gerado automaticamente pelo GitHub Actions. */\nwindow.APP_CONFIG = ' + JSON.stringify(cfg) + ';\n');
console.log(cfg.webClientId ? 'config.js gerado.' : 'Atenção: falta GOOGLE_WEB_CLIENT_ID (o app abre em modo demonstração).');
