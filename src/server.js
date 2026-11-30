const env = require('./config/env');
const { abrirBanco } = require('./database/conexao');
const { inicializarDados } = require('./database/inicializacao');
const { criarApp } = require('./app');

const db = abrirBanco(env.caminhoBanco);
const app = criarApp({
  db,
  sessionSecret: env.segredoSessao,
  cookieSecure: env.cookieSeguro,
  trustProxy: env.trustProxy,
});
inicializarDados(app.locals.container);

app.listen(env.porta, () => {
  // eslint-disable-next-line no-console
  console.log(`[Planweek] Servidor em execução: http://localhost:${env.porta}`);
});
