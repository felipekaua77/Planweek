const request = require('supertest');
const { abrirBanco, BancoMemoriaJS } = require('../src/database/conexao');
const {
  inicializarDados,
  obterSenhaAdminInicial,
  SENHA_ADMIN_INICIAL,
  SENHA_RECEPCAO_INICIAL,
} = require('../src/database/inicializacao');
const { executarSeed } = require('../src/database/seed');
const { obterSegredoSessao } = require('../src/config/env');
const { criarApp } = require('../src/app');
const { criarHandlerServerless } = require('../src/serverless');
const { codificarArgTurso } = require('../src/database/tursoSync');
const SenhaService = require('../src/services/SenhaService');
const { PerfilAcesso } = require('../src/domain/enums');

describe('Segurança — Parte 1: Autenticação, Sessões, Segredos e Cabeçalhos HTTP', () => {
  test('recusa SESSION_SECRET fraco ou padrão quando em ambiente de produção (NODE_ENV=production)', () => {
    expect(() => obterSegredoSessao('', 'production')).toThrow('SESSION_SECRET');
    expect(() => obterSegredoSessao('troque-este-segredo', 'production')).toThrow('SESSION_SECRET');
    expect(() => obterSegredoSessao('curto-demais', 'production')).toThrow('SESSION_SECRET');

    const segredoForte = 'a'.repeat(32);
    expect(obterSegredoSessao(segredoForte, 'production')).toBe(segredoForte);
  });

  test('usa a senha forte padrão do admin e bloqueia "admin1" em produção', () => {
    const senhaPadrao = obterSenhaAdminInicial('', 'production');
    expect(senhaPadrao).toBe(SENHA_ADMIN_INICIAL);
    expect(senhaPadrao.length).toBeGreaterThanOrEqual(12);

    const bloqueioAdmin1 = obterSenhaAdminInicial('admin1', 'production');
    expect(bloqueioAdmin1).not.toBe('admin1');
  });

  test('SenhaService limita tamanho máximo da senha em 128 caracteres para evitar DoS no scryptSync', () => {
    const senhaService = new SenhaService();
    const senhaGigante = 'A1' + 'a'.repeat(200);

    expect(() => senhaService.validarForca(senhaGigante)).toThrow('máximo 128 caracteres');
    const hashValido = senhaService.gerarHash('SenhaForte123');
    expect(senhaService.verificar(senhaGigante, hashValido)).toBe(false);
  });

  test('bloqueia força bruta no login após tentativas falhas (HTTP 429 + Retry-After) e persiste sessão no SQLite', async () => {
    const db = abrirBanco(':memory:');
    const app = criarApp({
      db,
      cookieSecure: false,
      trustProxy: true,
      opcoesLimitadorLogin: { maxTentativas: 3, janelaMs: 60000 },
    });
    inicializarDados(app.locals.container, { log: () => {} });

    // 3 tentativas inválidas
    for (let i = 0; i < 3; i += 1) {
      const r = await request(app).post('/api/auth/login').send({ login: 'admin', senha: 'errada1' });
      expect(r.status).toBe(401);
    }

    // 4ª tentativa é bloqueada pelo rate limiter com HTTP 429
    const bloqueado = await request(app).post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });
    expect(bloqueado.status).toBe(429);
    expect(bloqueado.headers['retry-after']).toBeDefined();

    // Outro IP ainda pode autenticar e recebe cabeçalho HSTS quando via HTTPS proxy
    const loginAdmin = await request(app)
      .post('/api/auth/login')
      .set('X-Forwarded-For', '203.0.113.50')
      .set('X-Forwarded-Proto', 'https')
      .send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });
    expect(loginAdmin.status).toBe(200);
    expect(loginAdmin.headers['strict-transport-security']).toContain('max-age=31536000');

    // Verifica se a sessão foi persistida na tabela sessao_http do SQLite
    const totalSessoes = db.prepare('SELECT COUNT(*) AS total FROM sessao_http').get().total;
    expect(totalSessoes).toBe(1);
  });
});

describe('Segurança — Parte 2 e 3: Autorização (IDOR/RBAC), Proteção CSRF, Relógio e Banco SQLite', () => {
  function criarAmbienteComSeed(relogioFixo = () => new Date('2026-11-18T10:00:00')) {
    const db = abrirBanco(':memory:');
    executarSeed(db, { silencioso: true });
    const app = criarApp({ db, relogio: relogioFixo });
    return { db, app, container: app.locals.container };
  }

  test('proteção CSRF bloqueia requisições mutáveis com Origin externa ou Content-Type de formulário HTML', async () => {
    const { app } = criarAmbienteComSeed();
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });

    // Origin de outro domínio -> HTTP 403
    const origemExterna = await agente
      .post('/api/pacientes')
      .set('Host', 'clinica.planweek.local')
      .set('Origin', 'https://atacante.exemplo.com')
      .send({ nomeCompleto: 'Paciente CSRF', telefone: '88999990000' });
    expect(origemExterna.status).toBe(403);

    // Envio via formulário HTML (application/x-www-form-urlencoded) -> HTTP 403
    const formHtml = await agente
      .post('/api/auth/logout')
      .set('Content-Type', 'application/x-www-form-urlencoded')
      .send('acao=sair');
    expect(formHtml.status).toBe(403);
  });

  test('impede IDOR: usuário com perfil PROFISSIONAL não pode acessar agendamento de outro profissional por ID', async () => {
    const { app, container } = criarAmbienteComSeed();
    const admin = container.repos.usuario.buscarPorLogin('admin');

    // Cria usuário vinculado ao profissional 1 (Dra. Helena)
    container.services.usuarios.criar(
      {
        nome: 'Dra. Helena',
        login: 'helena',
        senha: 'helena1',
        perfil: PerfilAcesso.PROFISSIONAL,
        profissionalId: 1,
      },
      admin
    );

    // Busca um agendamento do profissional 2 (Dr. Rafael)
    const agDrRafael = container.repos.agendamento
      .listarPorPeriodo({ dataInicio: '2020-01-01', dataFim: '2030-12-31', profissionalId: 2 })[0];
    expect(agDrRafael).toBeDefined();

    const agenteHelena = request.agent(app);
    await agenteHelena.post('/api/auth/login').send({ login: 'helena', senha: 'helena1' });

    const tentativaIdor = await agenteHelena.get(`/api/agendamentos/${agDrRafael.id}`);
    expect(tentativaIdor.status).toBe(403);
  });

  test('ignora campo "agora" enviado pelo cliente no body do cancelamento, usando apenas o relógio do servidor', async () => {
    // Relógio do servidor a 1 hora do atendimento (faltam 60 min < 1440 min de antecedência)
    const { app, container } = criarAmbienteComSeed(() => new Date('2026-11-18T07:00:00'));
    const ag = container.services.agendamentos.agendar({
      pacienteId: 1,
      profissionalId: 1,
      data: '2026-11-18',
      horaInicio: '08:00',
    }).agendamento;

    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL });

    // Cliente tenta burlar enviando "agora" 10 dias antes no JSON
    const res = await agente.post(`/api/agendamentos/${ag.id}/cancelar`).send({
      motivo: 'Tentativa de burlar prazo',
      exigirAntecedencia24h: true,
      agora: '2026-11-01T08:00:00',
    });
    expect(res.status).toBe(400);
    expect(res.body.erro).toContain('24 horas');
  });

  test('impede remover bloqueio de agenda através do endpoint de outro profissional e escapa curingas LIKE na busca', async () => {
    const { app, container } = criarAmbienteComSeed();
    const blqProf1 = container.services.profissionais.bloquear(1, {
      data: '2026-11-21',
      horaInicio: '14:00',
      horaFim: '15:00',
      motivo: 'Congresso',
    });

    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });

    // Tenta deletar o bloqueio do profissional 1 usando a URL do profissional 2
    const delInvalido = await agente.delete(`/api/profissionais/2/bloqueios/${blqProf1.id}`);
    expect(delInvalido.status).toBe(404);

    // Busca com curinga "%" não deve casar com todos os pacientes como curinga SQL
    const buscaCuringa = await agente.get('/api/pacientes?termo=%25%25%25');
    expect(buscaCuringa.status).toBe(200);
    expect(buscaCuringa.body).toHaveLength(0);
  });
});

describe('Netlify Serverless Functions + Sincronização com Banco na Nuvem Turso (libSQL)', () => {
  /**
   * Simula um servidor Turso Cloud (/v2/pipeline) usando um banco SQLite em memória separado
   * para testar a persistência entre duas instâncias serverless independentes.
   */
  function criarSimuladorTursoCloud() {
    const dbNuvem = abrirBanco(':memory:');

    const fetchMock = jest.fn(async (_url, opcoes) => {
      const { requests } = JSON.parse(opcoes.body);
      const results = [];

      for (const req of requests) {
        if (req.type === 'close') {
          results.push({ type: 'ok', response: { type: 'close' } });
          continue;
        }
        const { sql, args = [] } = req.stmt;
        const valores = args.map((a) => {
          if (a.type === 'null') return null;
          if (a.type === 'integer' || a.type === 'float') return Number(a.value);
          return String(a.value);
        });

        if (/^\s*PRAGMA/i.test(sql)) {
          dbNuvem.exec(sql);
          results.push({
            type: 'ok',
            response: { type: 'execute', result: { cols: [], rows: [], affected_row_count: 0 } },
          });
          continue;
        }

        const stmt = dbNuvem.prepare(sql);
        if (stmt.reader) {
          const linhas = stmt.all(...valores);
          const cols = stmt.columns().map((c) => ({ name: c.name, decltype: c.type }));
          const rows = linhas.map((l) => cols.map((c) => codificarArgTurso(l[c.name])));
          results.push({
            type: 'ok',
            response: { type: 'execute', result: { cols, rows, affected_row_count: 0 } },
          });
        } else {
          const info = stmt.run(...valores);
          results.push({
            type: 'ok',
            response: {
              type: 'execute',
              result: { cols: [], rows: [], affected_row_count: info.changes },
            },
          });
        }
      }

      return {
        ok: true,
        status: 200,
        json: async () => ({ results }),
      };
    });

    return { dbNuvem, fetchMock };
  }

  test('persiste login, sessão e criação de paciente no Turso Cloud entre instâncias serverless distintas do Netlify', async () => {
    const { fetchMock } = criarSimuladorTursoCloud();
    const segredoCompartilhado = 'segredo-netlify-turso-com-mais-de-32-caracteres';

    // Instância Serverless 1 (Cold Start 1): inicializa o Turso, faz login e cadastra um novo paciente
    const handlerInstancia1 = criarHandlerServerless({
      db: abrirBanco(':memory:'),
      tursoUrl: 'libsql://planweek-ifce.turso.io',
      tursoToken: 'token-teste-turso',
      fetchImpl: fetchMock,
      autoSeed: true,
      sessionSecret: segredoCompartilhado,
      cookieSecure: false,
    });

    const respLogin = await handlerInstancia1({
      httpMethod: 'POST',
      path: '/.netlify/functions/api/auth/login',
      headers: { 'Content-Type': 'application/json', Host: 'planweek.netlify.app' },
      body: JSON.stringify({ login: 'admin', senha: SENHA_ADMIN_INICIAL }),
    });
    expect(respLogin.statusCode).toBe(200);
    const cookieSessao = (respLogin.multiValueHeaders['set-cookie'] || [respLogin.headers['set-cookie']])
      .map((c) => c.split(';')[0])
      .join('; ');
    expect(cookieSessao).toContain('planweek.sid=');
    expect(cookieSessao).toContain('planweek.auth=');

    const respCriarPac = await handlerInstancia1({
      httpMethod: 'POST',
      path: '/.netlify/functions/api/pacientes',
      headers: {
        'Content-Type': 'application/json',
        Host: 'planweek.netlify.app',
        Origin: 'https://planweek.netlify.app',
        Cookie: cookieSessao,
      },
      body: JSON.stringify({
        nomeCompleto: 'Paciente Persistido no Turso',
        telefone: '88997778899',
      }),
    });
    expect(respCriarPac.statusCode).toBe(201);

    // Instância Serverless 2 (Novo container Lambda após hibernação, com banco local vazio):
    // Deve recuperar a sessão HTTP e o paciente recém-criado diretamente do Turso Cloud!
    const handlerInstancia2 = criarHandlerServerless({
      db: abrirBanco(':memory:'),
      tursoUrl: 'libsql://planweek-ifce.turso.io',
      tursoToken: 'token-teste-turso',
      fetchImpl: fetchMock,
      autoSeed: true,
      sessionSecret: segredoCompartilhado,
      cookieSecure: false,
    });

    const respBusca = await handlerInstancia2({
      httpMethod: 'GET',
      path: '/.netlify/functions/api/pacientes',
      queryStringParameters: { termo: 'Persistido no Turso' },
      headers: { Cookie: cookieSessao, Host: 'planweek.netlify.app' },
    });

    expect(respBusca.statusCode).toBe(200);
    const encontrados = JSON.parse(respBusca.body);
    expect(encontrados).toHaveLength(1);
    expect(encontrados[0].nomeCompleto).toBe('Paciente Persistido no Turso');
  });

  test('motor em memória 100% JS (BancoMemoriaJS) executa seed, login e agenda sem binário C++ no AWS Lambda', async () => {
    const dbPuroJS = new BancoMemoriaJS();
    const handler = criarHandlerServerless({
      db: dbPuroJS,
      tursoUrl: '',
      tursoToken: '',
      autoSeed: true,
      sessionSecret: 'segredo-puro-js-serverless-mais-de-32-caracteres',
      cookieSecure: false,
    });

    const respLogin = await handler({
      httpMethod: 'POST',
      path: '/api/auth/login',
      headers: { 'Content-Type': 'application/json', Host: 'planweekk.netlify.app' },
      body: JSON.stringify({ login: 'administrador', senha: SENHA_ADMIN_INICIAL }),
    });
    expect(respLogin.statusCode).toBe(200);
    const cookie = respLogin.headers['set-cookie'].split(';')[0];

    const respAgenda = await handler({
      httpMethod: 'GET',
      path: '/api/agendamentos',
      headers: { Cookie: cookie, Host: 'planweekk.netlify.app' },
    });
    expect(respAgenda.statusCode).toBe(200);
    const dadosAgenda = JSON.parse(respAgenda.body);
    expect(dadosAgenda.agendamentos.length).toBeGreaterThan(0);

    // Simula uma 2ª instância Lambda paralela no Netlify (sem memória compartilhada com a 1ª):
    // O cookie assinado planweek.auth mantém o usuário autenticado sem derrubar a sessão!
    const todosCookies = (respLogin.multiValueHeaders['set-cookie'] || [respLogin.headers['set-cookie']])
      .map((c) => c.split(';')[0])
      .join('; ');

    const handlerSegundaInstancia = criarHandlerServerless({
      db: new BancoMemoriaJS(),
      tursoUrl: '',
      tursoToken: '',
      autoSeed: true,
      sessionSecret: 'segredo-puro-js-serverless-mais-de-32-caracteres',
      cookieSecure: false,
    });

    const respParalela = await handlerSegundaInstancia({
      httpMethod: 'GET',
      path: '/api/pacientes',
      headers: { Cookie: todosCookies, Host: 'planweekk.netlify.app' },
    });
    expect(respParalela.statusCode).toBe(200);
  });
});

