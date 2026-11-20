const UsuarioRepository = require('./repositories/UsuarioRepository');
const AuditoriaRepository = require('./repositories/AuditoriaRepository');
const SenhaService = require('./services/SenhaService');
const AuthService = require('./services/AuthService');
const UsuarioService = require('./services/UsuarioService');
const AuditoriaService = require('./services/AuditoriaService');

/**
 * Raiz de composição: cria repositórios e serviços e injeta as dependências.
 * Assim os serviços podem ser testados com dublês (stubs/mocks) sem banco real.
 */
function criarContainer(db, { relogio = () => new Date() } = {}) {
  const repos = {
    usuario: new UsuarioRepository(db),
    auditoria: new AuditoriaRepository(db),
  };

  const senha = new SenhaService();
  const auditoria = new AuditoriaService({ auditoriaRepo: repos.auditoria, relogio });

  const services = {
    senha,
    auditoria,
    auth: new AuthService({ usuarioRepo: repos.usuario, senhaService: senha }),
    usuarios: new UsuarioService({ usuarioRepo: repos.usuario, senhaService: senha, auditoria }),
  };

  return {
    db,
    relogio,
    repos,
    services,
    obterTempoSessaoMin: () => 30,
  };
}

module.exports = { criarContainer };
