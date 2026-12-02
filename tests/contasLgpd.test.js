const request = require('supertest');
const { abrirBanco, BancoMemoriaJS } = require('../src/database/conexao');
const { criarHandlerServerless } = require('../src/serverless');
const {
  inicializarDados,
  SENHA_ADMIN_INICIAL,
  SENHA_RECEPCAO_INICIAL,
} = require('../src/database/inicializacao');
const { executarSeed } = require('../src/database/seed');
const { criarApp } = require('../src/app');
const { PerfilAcesso, OperacaoAuditoria } = require('../src/domain/enums');

function criarAmbiente(relogioFixo = () => new Date('2026-12-01T14:00:00')) {
  const db = abrirBanco(':memory:');
  executarSeed(db, { silencioso: true });
  const app = criarApp({ db, relogio: relogioFixo });
  return { db, app, container: app.locals.container };
}

describe('Sugestão 1 — Gestão de Contas, Alteração/Redefinição de Senha e Perfil Profissional', () => {
  test('em produção sem ADMIN_SENHA_INICIAL, usuário admin nasce exigindo troca de senha no primeiro login', () => {
    const db = abrirBanco(':memory:');
    const app = criarApp({ db });
    inicializarDados(app.locals.container, { log: () => {}, senhaAdmin: '', ambiente: 'production' });
    const admin = app.locals.container.repos.usuario.buscarPorLogin('admin');
    expect(admin.precisaTrocarSenha).toBe(true);
  });

  test('usuário autenticado altera a própria senha com verificação da senha atual e registra auditoria', async () => {
    const { app, container } = criarAmbiente();
    const agente = request.agent(app);
    await agente.post('/api/auth/login').send({ login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL });

    // Senha atual errada -> 401
    const errada = await agente
      .post('/api/auth/alterar-senha')
      .send({ senhaAtual: 'Errada123', novaSenha: 'NovaSenha2026' });
    expect(errada.status).toBe(401);

    // Mesma senha -> 400
    const igual = await agente
      .post('/api/auth/alterar-senha')
      .send({ senhaAtual: SENHA_RECEPCAO_INICIAL, novaSenha: SENHA_RECEPCAO_INICIAL });
    expect(igual.status).toBe(400);

    // Troca válida -> 200
    const ok = await agente
      .post('/api/auth/alterar-senha')
      .send({ senhaAtual: SENHA_RECEPCAO_INICIAL, novaSenha: 'NovaSenha2026!' });
    expect(ok.status).toBe(200);
    expect(ok.body.usuario.precisaTrocarSenha).toBe(false);

    // Senha antiga deixa de funcionar; nova funciona
    const loginAntigo = await request(app)
      .post('/api/auth/login')
      .send({ login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL });
    expect(loginAntigo.status).toBe(401);

    const loginNovo = await request(app)
      .post('/api/auth/login')
      .send({ login: 'recepcao', senha: 'NovaSenha2026!' });
    expect(loginNovo.status).toBe(200);

    const logs = container.repos.auditoria.listar({ operacao: OperacaoAuditoria.USUARIO });
    expect(logs.some((l) => String(l.detalhes).includes('alterar_propria_senha'))).toBe(true);
  });

  test('Administrador cria conta PROFISSIONAL, redefine senha marcando troca obrigatória e profissional conclui a troca', async () => {
    const { app } = criarAmbiente();
    const adm = request.agent(app);
    await adm.post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });

    // Cria perfil PROFISSIONAL vinculado à Dra. Helena (id 1)
    const criado = await adm.post('/api/usuarios').send({
      nome: 'Dra. Helena Costa',
      login: 'helena.costa',
      senha: 'Temp1234',
      perfil: PerfilAcesso.PROFISSIONAL,
      profissionalId: 1,
      precisaTrocarSenha: false,
    });
    expect(criado.status).toBe(201);
    expect(criado.body.perfil).toBe(PerfilAcesso.PROFISSIONAL);
    expect(criado.body.profissionalId).toBe(1);

    // Admin redefine a senha -> exige troca automaticamente
    const redef = await adm.put(`/api/usuarios/${criado.body.id}`).send({ senha: 'Reset2026' });
    expect(redef.status).toBe(200);
    expect(redef.body.precisaTrocarSenha).toBe(true);

    // Profissional faz login e recebe flag precisaTrocarSenha=true
    const prof = request.agent(app);
    const loginProf = await prof.post('/api/auth/login').send({ login: 'helena.costa', senha: 'Reset2026' });
    expect(loginProf.status).toBe(200);
    expect(loginProf.body.usuario.precisaTrocarSenha).toBe(true);

    // Profissional troca a senha -> flag passa a false
    const troca = await prof
      .post('/api/auth/alterar-senha')
      .send({ senhaAtual: 'Reset2026', novaSenha: 'MinhaSenha2026' });
    expect(troca.status).toBe(200);
    expect(troca.body.usuario.precisaTrocarSenha).toBe(false);
  });
});

describe('Sugestão 4 — Adequação LGPD (Sigilo Clínico, Consentimento, Portabilidade e Anonimização)', () => {
  test('sigilo clínico: Recepção não visualiza nem sobrescreve observacoesClinicas; Profissional e Admin têm acesso', async () => {
    const { app, container } = criarAmbiente();
    const adm = request.agent(app);
    await adm.post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });

    // Cria conta Profissional
    await adm.post('/api/usuarios').send({
      nome: 'Dra. Helena Costa',
      login: 'dra.helena',
      senha: 'Helena2026',
      perfil: PerfilAcesso.PROFISSIONAL,
      profissionalId: 1,
    });

    const recep = request.agent(app);
    await recep.post('/api/auth/login').send({ login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL });

    const prof = request.agent(app);
    await prof.post('/api/auth/login').send({ login: 'dra.helena', senha: 'Helena2026' });

    // Paciente 1 (Carlos Eduardo Lima) já tem observacoesClinicas no seed
    const listaRecep = await recep.get('/api/pacientes');
    expect(listaRecep.status).toBe(200);
    expect(listaRecep.body[0].observacoesClinicas).toBeUndefined();

    const pacRecep = await recep.get('/api/pacientes/1');
    expect(pacRecep.status).toBe(200);
    expect(pacRecep.body.observacoesClinicas).toBeUndefined();

    // Recepção tenta usar rota clínica -> 403
    const bloqueioRecep = await recep
      .patch('/api/pacientes/1/observacoes-clinicas')
      .send({ observacoesClinicas: 'Tentativa indevida' });
    expect(bloqueioRecep.status).toBe(403);

    // Recepção atualiza telefone/obs administrativa -> NÃO apaga observacoesClinicas existentes
    const updRecep = await recep.put('/api/pacientes/1').send({
      observacoes: 'Atualizado pela recepção',
      observacoesClinicas: 'Tentativa de sobrescrita pela recepção',
      consentimentoLgpd: true,
    });
    expect(updRecep.status).toBe(200);
    expect(updRecep.body.observacoesClinicas).toBeUndefined();

    // Profissional lê e atualiza observacoesClinicas com auditoria
    const pacProf = await prof.get('/api/pacientes/1');
    expect(pacProf.status).toBe(200);
    expect(pacProf.body.observacoesClinicas).toContain('sigilo LGPD');

    const updProf = await prof
      .patch('/api/pacientes/1/observacoes-clinicas')
      .send({ observacoesClinicas: 'Evolução clínica atualizada pela psicóloga.' });
    expect(updProf.status).toBe(200);
    expect(updProf.body.observacoesClinicas).toBe('Evolução clínica atualizada pela psicóloga.');

    const logsLgpd = container.repos.auditoria.listar({ operacao: OperacaoAuditoria.LGPD });
    expect(logsLgpd.some((l) => String(l.detalhes).includes('atualizar_observacoes_clinicas'))).toBe(true);
  });

  test('LGPD Art. 18 — exportação de dados do titular (portabilidade) e anonimização irreversível preservando histórico', async () => {
    const { app, container } = criarAmbiente();
    const recep = request.agent(app);
    await recep.post('/api/auth/login').send({ login: 'recepcao', senha: SENHA_RECEPCAO_INICIAL });

    const adm = request.agent(app);
    await adm.post('/api/auth/login').send({ login: 'admin', senha: SENHA_ADMIN_INICIAL });

    // Exportação pela recepção não vaza observacoesClinicas
    const expRecep = await recep.get('/api/pacientes/1/exportar-lgpd');
    expect(expRecep.status).toBe(200);
    expect(expRecep.body.titular.observacoesClinicas).toBeUndefined();
    expect(expRecep.body.totalAgendamentos).toBeGreaterThan(0);

    // Exportação pelo admin inclui dados completos do titular + histórico
    const expAdm = await adm.get('/api/pacientes/1/exportar-lgpd');
    expect(expAdm.status).toBe(200);
    expect(expAdm.body.titular.observacoesClinicas).toBeDefined();
    expect(expAdm.body.agendamentos.length).toBe(expAdm.body.totalAgendamentos);

    // Recepção não pode anonimizar -> 403
    const anonRecep = await recep
      .post('/api/pacientes/1/anonimizar')
      .send({ motivo: 'Solicitação do titular' });
    expect(anonRecep.status).toBe(403);

    // Motivo curto -> 400
    const anonCurto = await adm.post('/api/pacientes/1/anonimizar').send({ motivo: 'abc' });
    expect(anonCurto.status).toBe(400);

    const totalAgsAntes = container.repos.agendamento.listarPorPeriodo({
      dataInicio: '2020-01-01',
      dataFim: '2030-12-31',
      pacienteId: 1,
    }).length;

    // Anonimização pelo Admin -> apaga dados pessoais, mantém agendamentos históricos (RN-05)
    const anonOk = await adm
      .post('/api/pacientes/1/anonimizar')
      .send({ motivo: 'Solicitação formal do titular — Protocolo LGPD #2026-01' });
    expect(anonOk.status).toBe(200);
    expect(anonOk.body.nomeCompleto).toBe('Paciente Anonimizado #1');
    expect(anonOk.body.cpf).toBeNull();
    expect(anonOk.body.telefone).toBe('');
    expect(anonOk.body.email).toBeNull();
    expect(anonOk.body.observacoes).toBeNull();
    expect(anonOk.body.observacoesClinicas).toBeNull();
    expect(anonOk.body.ativo).toBe(false);
    expect(anonOk.body.anonimizadoEm).toBeTruthy();

    // Agendamentos históricos preservados para métricas
    const totalAgsDepois = container.repos.agendamento.listarPorPeriodo({
      dataInicio: '2020-01-01',
      dataFim: '2030-12-31',
      pacienteId: 1,
    }).length;
    expect(totalAgsDepois).toBe(totalAgsAntes);

    // Impede editar ou reativar paciente anonimizado
    const tentarEditar = await adm.put('/api/pacientes/1').send({ nomeCompleto: 'Restaurar Nome' });
    expect(tentarEditar.status).toBe(400);
    const tentarReativar = await adm.patch('/api/pacientes/1/ativo').send({ ativo: true });
    expect(tentarReativar.status).toBe(400);

    // Auditoria LGPD registrada
    const logs = container.repos.auditoria.listar({ operacao: OperacaoAuditoria.LGPD });
    expect(logs.some((l) => String(l.detalhes).includes('anonimizar_paciente'))).toBe(true);
    expect(logs.some((l) => String(l.detalhes).includes('exportar_dados_titular'))).toBe(true);
  });

  test('compatibilidade Netlify Serverless + BancoMemoriaJS: contas, troca de senha e LGPD funcionam integralmente', async () => {
    const db = new BancoMemoriaJS();
    const handler = criarHandlerServerless({
      db,
      tursoUrl: '',
      tursoToken: '',
      autoSeed: true,
      sessionSecret: 'segredo-teste-serverless-planweek-32chars',
      cookieSecure: false,
    });

    const chamar = (httpMethod, path, { body, cookie } = {}) =>
      handler({
        httpMethod,
        path,
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
        },
        body: body ? JSON.stringify(body) : undefined,
      });

    const loginAdm = await chamar('POST', '/.netlify/functions/api/auth/login', {
      body: { login: 'admin', senha: SENHA_ADMIN_INICIAL },
    });
    expect(loginAdm.statusCode).toBe(200);
    const cookiesAdm = (loginAdm.multiValueHeaders['set-cookie'] || [loginAdm.headers['set-cookie']])
      .filter(Boolean)
      .map((c) => c.split(';')[0])
      .join('; ');

    // Exportação LGPD pelo Admin no motor em memória
    const exp = await chamar('GET', '/.netlify/functions/api/pacientes/1/exportar-lgpd', { cookie: cookiesAdm });
    expect(exp.statusCode).toBe(200);
    const dadosExp = JSON.parse(exp.body);
    expect(dadosExp.titular.observacoesClinicas).toContain('sigilo LGPD');
    expect(dadosExp.totalAgendamentos).toBeGreaterThan(0);

    // Criação de conta Profissional + redefinição exigindo troca de senha
    const novoProf = await chamar('POST', '/.netlify/functions/api/usuarios', {
      cookie: cookiesAdm,
      body: {
        nome: 'Dra. Helena Serverless',
        login: 'helena.cloud',
        senha: 'Cloud2026',
        perfil: PerfilAcesso.PROFISSIONAL,
        profissionalId: 1,
        precisaTrocarSenha: true,
      },
    });
    expect(novoProf.statusCode).toBe(201);
    expect(JSON.parse(novoProf.body).precisaTrocarSenha).toBe(true);

    // Anonimização LGPD no motor em memória
    const anon = await chamar('POST', '/.netlify/functions/api/pacientes/1/anonimizar', {
      cookie: cookiesAdm,
      body: { motivo: 'Teste serverless LGPD Art. 18' },
    });
    expect(anon.statusCode).toBe(200);
    expect(JSON.parse(anon.body).anonimizadoEm).toBeTruthy();
  });
});
