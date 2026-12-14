/* Ponte segura entre a tela (web/) e o main.js: só expõe o login e as chamadas à API do Sheets. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('desktopAuth', {
  status: () => ipcRenderer.invoke('auth:status'),
  login: () => ipcRenderer.invoke('auth:login'),
  cancelar: () => ipcRenderer.invoke('auth:cancelar'),
  logout: () => ipcRenderer.invoke('auth:logout'),
  request: (method, url, body) => ipcRenderer.invoke('api:request', method, url, body)
});
