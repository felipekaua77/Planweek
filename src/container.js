const UsuarioRepository = require('./repositories/UsuarioRepository');
const AuditoriaRepository = require('./repositories/AuditoriaRepository');
const ConfiguracaoRepository = require('./repositories/ConfiguracaoRepository');
const PacienteRepository = require('./repositories/PacienteRepository');
const ProfissionalRepository = require('./repositories/ProfissionalRepository');
const BloqueioRepository = require('./repositories/BloqueioRepository');
const AgendamentoRepository = require('./repositories/AgendamentoRepository');

const SenhaService = require('./services/SenhaService');
const AuthService = require('./services/AuthService');
const UsuarioService = require('./services/UsuarioService');
const AuditoriaService = require('./services/AuditoriaService');
const ConfiguracaoService = require('./services/ConfiguracaoService');
const PacienteService = require('./services/PacienteService');
const ProfissionalService = require('./services/ProfissionalService');
const AgendamentoService = require('./services/AgendamentoService');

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
    agendamento: new AgendamentoRepository(db),
  };

  const senha = new SenhaService();
  const auditoria = new AuditoriaService({ auditoriaRepo: repos.auditoria, relogio });
  const configuracao = new ConfiguracaoService({ configuracaoRepo: repos.configuracao, auditoria });

  const services = {
    senha,
    auditoria,
    configuracao,
    auth: new AuthService({ usuarioRepo: repos.usuario, senhaService: senha, auditoria }),
    usuarios: new UsuarioService({
      usuarioRepo: repos.usuario,
      senhaService: senha,
      auditoria,
      profissionalRepo: repos.profissional,
    }),
    pacientes: new PacienteService({
      pacienteRepo: repos.paciente,
      agendamentoRepo: repos.agendamento,
      auditoria,
      relogio,
    }),
    profissionais: new ProfissionalService({
      profissionalRepo: repos.profissional,
      bloqueioRepo: repos.bloqueio,
      agendamentoRepo: repos.agendamento,
    }),
    agendamentos: new AgendamentoService({
      agendamentoRepo: repos.agendamento,
      pacienteRepo: repos.paciente,
      profissionalRepo: repos.profissional,
      bloqueioRepo: repos.bloqueio,
      configuracaoService: configuracao,
      auditoria,
      relogio,
    }),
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
