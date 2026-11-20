const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { abrirBanco } = require('./conexao');
const { dataLocalISO } = require('../domain/datas');

/**
 * RNF-CON-04: Realiza backup consistente do banco SQLite em arquivo datado.
 */
async function realizarBackup(
  db = abrirBanco(env.caminhoBanco),
  pastaDestino = path.join(__dirname, '..', '..', 'backups'),
  dataRef = dataLocalISO(new Date())
) {
  fs.mkdirSync(pastaDestino, { recursive: true });
  const destino = path.join(pastaDestino, `planweek-backup-${dataRef}.db`);
  await db.backup(destino);
  return destino;
}

if (require.main === module) {
  realizarBackup().then((arq) => console.log(`[Planweek Backup] Cópia gerada em: ${arq}`));
}

module.exports = { realizarBackup };
