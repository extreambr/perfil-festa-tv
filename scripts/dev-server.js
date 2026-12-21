// Roda o jogo no computador (para testar sem a TV): npm start
const path = require('path');
const { startServer } = require('../src/server');

startServer({ dataDir: path.join(__dirname, '..', '.devdata'), port: Number(process.env.PORT) || 3457, platform: 'pc' }).then((s) => {
  console.log('\nPerfil Festa rodando!');
  console.log('  Telão (abra no navegador da TV/PC):  http://localhost:' + s.port + '/screen?token=' + s.token);
  console.log('  Jogadores (QR Code no telão):       ' + s.playerUrl());
});
