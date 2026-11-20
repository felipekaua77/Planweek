const UsuarioRepository = require('./repositories/UsuarioRepository');
const AuditoriaRepository = require('./repositories/AuditoriaRepository');
const ConfiguracaoRepository = require('./repositories/ConfiguracaoRepository');
const PacienteRepository = require('./repositories/PacienteRepository');
const ProfissionalRepository = require('./repositories/ProfissionalRepository');
const BloqueioRepository = require('./repositories/BloqueioRepository');
const SenhaService = require('./services/SenhaService');
const AuthService = require('./services/AuthService');
const UsuarioService = require('./services/UsuarioService');
const AuditoriaService = require('./services/AuditoriaService');
const ConfiguracaoService = require('./services/ConfiguracaoService');
const PacienteService = require('./services/PacienteService');
const ProfissionalService = require('./services/ProfissionalService');

/**
 * Raiz de composição: cria repositórios e serviços e injeta as dependências.
 * Assim os serviços podem ser testados com dublês (stubs/mocks) sem banco real.
 */
function criarContainer(db, { relogio = () => new Date() } = {}) {
  const repos = {
    usuario: new UsuarioRepository(db),
    auditoria: new AuditoriaRepository(db),
    configuracao: new ConfiguracaoRepository(db),
    paciente: new PacienteRepository(db),
    profissional: new ProfissionalRepository(db),
    bloqueio: new BloqueioRepository(db),
  };

  const senha = new SenhaService();
  const auditoria = new AuditoriaService({ auditoriaRepo: repos.auditoria, relogio });
  const configuracao = new ConfiguracaoService({ configuracaoRepo: repos.configuracao, auditoria });

  const services = {
    senha,
    auditoria,
    configuracao,
    auth: new AuthService({ usuarioRepo: repos.usuario, senhaService: senha }),
    usuarios: new UsuarioService({
      usuarioRepo: repos.usuario,
      senhaService: senha,
      auditoria,
      profissionalRepo: repos.profissional,
    }),
    pacientes: new PacienteService({ pacienteRepo: repos.paciente, relogio }),
    profissionais: new ProfissionalService({ profissionalRepo: repos.profissional, bloqueioRepo: repos.bloqueio }),
  };

  return {
    db,
    relogio,
    repos,
    services,
    // RF-AUT-02: tempo de inatividade configurável pelo Administrador
    obterTempoSessaoMin: () => configuracao.obter().tempoSessaoMin,
  };
}

module.exports = { criarContainer };
