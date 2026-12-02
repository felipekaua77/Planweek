const crypto = require('crypto');
const { PerfilAcesso } = require('../domain/enums');
const Usuario = require('../domain/Usuario');
const ConfiguracaoClinica = require('../domain/ConfiguracaoClinica');

const SENHA_ADMIN_INICIAL = '8PGUcJmGV0uZ@9A';
const SENHA_RECEPCAO_INICIAL = 'K1uLcI8xxnW1#4R';

/**
 * Obtém a senha inicial do administrador (RNF-SEG-01).
 * - Se ADMIN_SENHA_INICIAL for definida no ambiente, utiliza o valor configurado.
 * - Em produção (NODE_ENV=production), recusa senhas fracas como "admin1" e usa SENHA_ADMIN_INICIAL forte.
 */
function obterSenhaAdminInicial(
  senhaEnv = process.env.ADMIN_SENHA_INICIAL,
  ambiente = process.env.NODE_ENV
) {
  const informada = typeof senhaEnv === 'string' ? senhaEnv.trim() : '';
  if (ambiente === 'production' && informada === 'admin1') {
    return `${crypto.randomBytes(9).toString('base64url')}9A`;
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
    const ambienteEfetivo = ambiente ?? process.env.NODE_ENV;
    const senhaInformada = typeof senhaAdmin === 'string' ? senhaAdmin.trim() : String(process.env.ADMIN_SENHA_INICIAL || '').trim();
    const senhaInicial = obterSenhaAdminInicial(senhaAdmin, ambienteEfetivo);
    const exigirTroca = ambienteEfetivo === 'production' && !senhaInformada;
    const admin = new Usuario({
      nome: 'Administrador',
      login: 'admin',
      perfil: PerfilAcesso.ADMINISTRADOR,
      precisaTrocarSenha: exigirTroca,
    });
    admin.validar();
    admin.senhaHash = c.services.senha.gerarHash(senhaInicial);
    c.repos.usuario.salvar(admin);
    log(
      exigirTroca
        ? '[Planweek] Usuário inicial "admin" criado com troca obrigatória de senha no primeiro acesso.'
        : `[Planweek] Usuário inicial criado: admin / ${senhaInicial} (altere a senha após o primeiro acesso).`
    );
  }
}

module.exports = {
  inicializarDados,
  obterSenhaAdminInicial,
  SENHA_ADMIN_INICIAL,
  SENHA_RECEPCAO_INICIAL,
};
