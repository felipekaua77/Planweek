const path = require('path');
const express = require('express');
const session = require('express-session');

const { criarContainer } = require('./container');
const { obterSegredoSessao } = require('./config/env');
const SqliteSessionStore = require('./database/SqliteSessionStore');
const { cabecalhosSeguranca, verificarOrigemCsrf } = require('./middlewares/seguranca');
const { exigirAutenticacao } = require('./middlewares/autenticacao');
const { rotaNaoEncontrada, tratarErros } = require('./middlewares/erros');
const authRoutes = require('./routes/authRoutes');
const apiRoutes = require('./routes');

/**
 * Cria a aplicação Express (sem abrir porta), permitindo testes com Supertest.
 */
function criarApp({
  db,
  sessionSecret,
  cookieSecure = false,
  trustProxy = cookieSecure,
  relogio,
  opcoesLimitadorLogin,
} = {}) {
  const c = criarContainer(db, { relogio });
  const app = express();

  app.disable('x-powered-by');
  if (trustProxy) {
    app.set('trust proxy', trustProxy === true ? 1 : trustProxy);
  }
  app.use(cabecalhosSeguranca);
  app.use(express.json({ limit: '100kb' }));

  const segredoEfetivo = obterSegredoSessao(sessionSecret);
  const store = db && typeof db.prepare === 'function' ? new SqliteSessionStore(db) : undefined;
  app.use(
    session({
      name: 'planweek.sid',
      secret: segredoEfetivo,
      store,
      resave: false,
      saveUninitialized: false,
      cookie: { httpOnly: true, sameSite: 'lax', secure: cookieSecure },
    })
  );

  const exigirLogin = exigirAutenticacao({
    usuarioRepo: c.repos.usuario,
    obterTempoSessaoMin: c.obterTempoSessaoMin,
    segredoSessao: segredoEfetivo,
    cookieSecure,
  });

  app.use('/api', verificarOrigemCsrf);
  app.use(
    '/api/auth',
    authRoutes(c, exigirLogin, opcoesLimitadorLogin, { segredoSessao: segredoEfetivo, cookieSecure })
  );
  app.use('/api', exigirLogin, apiRoutes(c));
  app.use('/api', rotaNaoEncontrada);

  app.use(express.static(path.join(__dirname, '..', 'public')));
  app.use(tratarErros);

  app.locals.container = c;
  return app;
}

module.exports = { criarApp };
