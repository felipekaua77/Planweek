const crypto = require('crypto');
const { PerfilAcesso } = require('../domain/enums');
const Usuario = require('../domain/Usuario');
const ConfiguracaoClinica = require('../domain/ConfiguracaoClinica');

const SENHA_ADMIN_INICIAL = 'admin1';

/**
 * Obtém a senha inicial do administrador (RNF-SEG-01).
 * - Se ADMIN_SENHA_INICIAL for definida no ambiente, utiliza o valor configurado.
 * - Em produção (NODE_ENV=production), se não definida ou igual a "admin1", gera uma senha aleatória forte.
 * - Em desenvolvimento/testes, mantém "admin1" para facilitar o uso local.
 */
function obterSenhaAdminInicial(
  senhaEnv = process.env.ADMIN_SENHA_INICIAL,
  ambiente = process.env.NODE_ENV
) {
  const informada = typeof senhaEnv === 'string' ? senhaEnv.trim() : '';
  if (ambiente === 'production') {
    if (!informada || informada === SENHA_ADMIN_INICIAL) {
      return `${crypto.randomBytes(9).toString('base64url')}9A`;
    }
    return informada;
  }
  return informada || SENHA_ADMIN_INICIAL;
}

/**
 * Garante os dados mínimos para o primeiro acesso:
 * - configuração padrão da clínica (Seg–Sáb, 08:00–18:00, blocos de 30 min — RN-02);
 * - um administrador inicial, caso não exista nenhum usuário.
 */
function inicializarDados(c, { log = console.log, senhaAdmin, ambiente } = {}) {
  if (!c.repos.configuracao.obter()) {
    c.repos.configuracao.salvar(new ConfiguracaoClinica({ nomeClinica: 'Clínica Planweek' }));
  }
  if (c.repos.usuario.contar() === 0) {
    const senhaInicial = obterSenhaAdminInicial(senhaAdmin, ambiente);
    const admin = new Usuario({ nome: 'Administrador', login: 'admin', perfil: PerfilAcesso.ADMINISTRADOR });
    admin.validar();
    admin.senhaHash = c.services.senha.gerarHash(senhaInicial);
    c.repos.usuario.salvar(admin);
    log(`[Planweek] Usuário inicial criado: admin / ${senhaInicial} (altere a senha após o primeiro acesso).`);
  }
}

module.exports = { inicializarDados, obterSenhaAdminInicial, SENHA_ADMIN_INICIAL };
