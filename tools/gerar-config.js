// Gera web/config.js a partir das variáveis de ambiente (usado pelo GitHub Actions).
// Uso: node tools/gerar-config.js [--web]   (--web = sem o segredo do app de computador)
const fs = require('fs'); const path = require('path');
const web = process.argv.includes('--web');
const cfg = {
  webClientId: process.env.GOOGLE_WEB_CLIENT_ID || '',
  desktopClientId: web ? '' : process.env.GOOGLE_DESKTOP_CLIENT_ID || '',
  desktopClientSecret: web ? '' : process.env.GOOGLE_DESKTOP_CLIENT_SECRET || '',
  spreadsheetId: process.env.SPREADSHEET_ID || ''
};
fs.writeFileSync(path.join(__dirname, '..', 'web', 'config.js'),
  '/* Gerado automaticamente pelo GitHub Actions. */\nwindow.APP_CONFIG = ' + JSON.stringify(cfg) + ';\n');
const falta = Object.entries(cfg).filter(([k, v]) => !v && !(web && k.startsWith('desktop'))).map(([k]) => k);
console.log(falta.length ? 'Atenção: faltam ' + falta.join(', ') + ' (o app abre em modo demonstração sem eles).' : 'config.js gerado.');
