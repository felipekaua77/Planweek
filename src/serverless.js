const http = require('http');
const { Duplex } = require('stream');
const path = require('path');
const os = require('os');

const env = require('./config/env');
const { abrirBanco } = require('./database/conexao');
const { inicializarDados } = require('./database/inicializacao');
const { executarSeed } = require('./database/seed');
const { TursoSync } = require('./database/tursoSync');
const { criarApp } = require('./app');

/**
 * Normaliza o caminho vindo do Netlify Functions.
 * Tanto "/api/..." quanto "/.netlify/functions/api/..." são mapeados para "/api/...".
 */
function normalizarCaminhoNetlify(rawPath = '/') {
  let caminho = rawPath || '/';
  if (caminho.startsWith('/.netlify/functions/api')) {
    const sufixo = caminho.slice('/.netlify/functions/api'.length);
    caminho = `/api${sufixo.startsWith('/') ? sufixo : sufixo ? `/${sufixo}` : ''}`;
  }
  return caminho;
}

/** Reconstrói URL + query string a partir do evento serverless do Netlify / AWS Lambda. */
function construirUrlEvento(event) {
  const caminho = normalizarCaminhoNetlify(event.path || event.rawPath || '/');
  if (typeof event.rawQueryString === 'string' && event.rawQueryString.length > 0) {
    return `${caminho}?${event.rawQueryString}`;
  }
  const params = event.queryStringParameters;
  if (params && typeof params === 'object' && Object.keys(params).length > 0) {
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined && v !== null) qs.append(k, String(v));
    }
    const str = qs.toString();
    if (str) return `${caminho}?${str}`;
  }
  return caminho;
}

/**
 * Executa uma requisição Express em memória (sem abrir porta TCP) a partir de um
 * evento de função serverless (Netlify Functions / AWS Lambda).
 */
function executarRequisicaoExpress(app, event = {}) {
  return new Promise((resolve, reject) => {
    const metodo = (
      event.httpMethod ||
      (event.requestContext && event.requestContext.http && event.requestContext.http.method) ||
      'GET'
    ).toUpperCase();

    const cabecalhosEntrada = {};
    for (const [chave, valor] of Object.entries(event.headers || {})) {
      if (valor !== undefined) cabecalhosEntrada[chave.toLowerCase()] = String(valor);
    }

    let bufferCorpo = Buffer.alloc(0);
    if (event.body) {
      if (Buffer.isBuffer(event.body)) {
        bufferCorpo = event.body;
      } else if (typeof event.body === 'string') {
        bufferCorpo = Buffer.from(event.body, event.isBase64Encoded ? 'base64' : 'utf8');
      } else if (typeof event.body === 'object') {
        bufferCorpo = Buffer.from(JSON.stringify(event.body), 'utf8');
        if (!cabecalhosEntrada['content-type']) {
          cabecalhosEntrada['content-type'] = 'application/json';
        }
      }
    }
    if (bufferCorpo.length > 0 && !cabecalhosEntrada['content-length']) {
      cabecalhosEntrada['content-length'] = String(bufferCorpo.length);
    }

    const socket = new Duplex({
      read() {},
      write(_chunk, _enc, cb) {
        cb();
      },
    });
    socket.remoteAddress =
      (cabecalhosEntrada['x-forwarded-for'] && cabecalhosEntrada['x-forwarded-for'].split(',')[0].trim()) ||
      '127.0.0.1';
    socket.encrypted = cabecalhosEntrada['x-forwarded-proto'] === 'https';

    const req = new http.IncomingMessage(socket);
    req.method = metodo;
    req.url = construirUrlEvento(event);
    req.headers = cabecalhosEntrada;
    req.push(bufferCorpo);
    req.push(null);

    const res = new http.ServerResponse(req);
    res.assignSocket(socket);

    const pedacosResposta = [];
    const writeOriginal = res.write.bind(res);
    const endOriginal = res.end.bind(res);

    res.write = function (chunk, encoding, cb) {
      if (chunk) {
        pedacosResposta.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      }
      return writeOriginal(chunk, encoding, cb);
    };

    res.end = function (chunk, encoding, cb) {
      if (chunk && typeof chunk !== 'function') {
        pedacosResposta.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), encoding));
      }
      return endOriginal(chunk, encoding, cb);
    };

    res.on('finish', () => {
      const brutos = res.getHeaders();
      const headers = {};
      const multiValueHeaders = {};
      for (const [k, v] of Object.entries(brutos)) {
        if (v === undefined) continue;
        if (Array.isArray(v)) {
          headers[k] = v[0];
          multiValueHeaders[k] = v.map(String);
        } else {
          headers[k] = String(v);
        }
      }
      resolve({
        statusCode: res.statusCode || 200,
        headers,
        multiValueHeaders,
        body: Buffer.concat(pedacosResposta).toString('utf8'),
      });
    });

    res.on('error', reject);
    app(req, res);
  });
}

/**
 * Cria o handler serverless para o Netlify Functions com suporte integrado ao
 * banco em nuvem Turso (libSQL) e fallback seguro em /tmp para demonstrações.
 */
function criarHandlerServerless({
  db: dbInjetado,
  tursoUrl = process.env.TURSO_DATABASE_URL,
  tursoToken = process.env.TURSO_AUTH_TOKEN,
  fetchImpl = global.fetch,
  autoSeed = process.env.AUTO_SEED !== 'false',
  sessionSecret = env.segredoSessao,
  cookieSecure = env.cookieSeguro,
} = {}) {
  const caminhoPadraoServerless = path.join(os.tmpdir(), 'planweek-serverless.db');
  const db = dbInjetado || abrirBanco(tursoUrl ? ':memory:' : process.env.DB_PATH || caminhoPadraoServerless);

  const app = criarApp({
    db,
    sessionSecret,
    cookieSecure,
    trustProxy: true,
  });

  const popularInicial = () => {
    if (autoSeed) {
      executarSeed(db, { silencioso: true });
    } else {
      inicializarDados(app.locals.container, { log: () => {} });
    }
  };

  const tursoSync = new TursoSync({
    db,
    url: tursoUrl,
    authToken: tursoToken,
    fetchImpl,
  });

  if (!tursoSync.estaAtivo()) {
    popularInicial();
  }

  const handler = async (event) => {
    const metodo = ((event && event.httpMethod) || 'GET').toUpperCase();
    if (tursoSync.estaAtivo()) {
      await tursoSync.inicializar(popularInicial);
      await tursoSync.sincronizarAntesDaRequisicao(metodo);
    }

    const resposta = await executarRequisicaoExpress(app, event);

    if (tursoSync.estaAtivo() && metodo !== 'GET' && metodo !== 'HEAD' && metodo !== 'OPTIONS') {
      await tursoSync.enviarParaTurso();
    }
    return resposta;
  };

  handler.app = app;
  handler.db = db;
  handler.tursoSync = tursoSync;
  return handler;
}

module.exports = {
  criarHandlerServerless,
  executarRequisicaoExpress,
  normalizarCaminhoNetlify,
  construirUrlEvento,
};
