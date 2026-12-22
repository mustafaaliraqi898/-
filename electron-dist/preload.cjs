// electron/preload.ts
var import_electron = require("electron");
import_electron.contextBridge.exposeInMainWorld("electronAPI", {
  isElectron: true,
  printCurrentPage: () => import_electron.ipcRenderer.invoke("print:current-page"),
  printHtml: (html) => import_electron.ipcRenderer.invoke("print:html", html),
  invoke: (channel, payload) => import_electron.ipcRenderer.invoke(channel, payload)
});
