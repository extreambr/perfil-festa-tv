// Ponto de entrada da versão Android TV (roda dentro do app, com o Node embutido)
console.log('Node ' + process.version + ' iniciou (' + process.arch + ')');
const path = require('path');
const fs = require('fs');
const { startServer } = require('./src/server');

const dataDir = process.argv[2] || path.join(__dirname, 'data');
const wifiIp = process.argv[3] || '';
fs.mkdirSync(dataDir, { recursive: true });
process.on('uncaughtException', (e) => console.error('ERRO', e && e.stack ? e.stack : e));
process.on('unhandledRejection', (e) => console.error('ERRO', e && e.stack ? e.stack : e));

startServer({ dataDir, port: 3457, platform: 'tv', extraIPs: [wifiIp] }).then((s) => {
  // o app Android lê este arquivo para abrir o telão
  fs.writeFileSync(path.join(dataDir, 'runtime.json'), JSON.stringify({ port: s.port, token: s.token, at: Date.now() }));
  console.log('Perfil Festa pronto na porta', s.port);
}).catch((e) => console.error('Falha ao iniciar', e));
