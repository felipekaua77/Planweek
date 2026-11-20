const { PerfilAcesso } = require('../domain/enums');
const Usuario = require('../domain/Usuario');

const SENHA_ADMIN_INICIAL = 'Admin@123';

/**
 * Garante os dados mínimos para o primeiro acesso:
 * - um administrador inicial, caso não exista nenhum usuário.
 */
function inicializarDados(c, { log = console.log } = {}) {
  if (c.repos.usuario.contar() === 0) {
    const admin = new Usuario({ nome: 'Administrador', login: 'admin', perfil: PerfilAcesso.ADMINISTRADOR });
    admin.validar();
    admin.senhaHash = c.services.senha.gerarHash(SENHA_ADMIN_INICIAL);
    c.repos.usuario.salvar(admin);
    log(`[Planweek] Usuário inicial criado: admin / ${SENHA_ADMIN_INICIAL} (altere a senha após o primeiro acesso).`);
  }
}

module.exports = { inicializarDados, SENHA_ADMIN_INICIAL };
