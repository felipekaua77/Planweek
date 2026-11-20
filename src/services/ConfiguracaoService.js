const ConfiguracaoClinica = require('../domain/ConfiguracaoClinica');
const { OperacaoAuditoria } = require('../domain/enums');

/**
 * Parametrização da clínica sem alteração de código-fonte (RF-CFG-01 / RNF-SUP-03 / HU-01).
 */
class ConfiguracaoService {
  constructor({ configuracaoRepo, auditoria }) {
    this.configuracaoRepo = configuracaoRepo;
    this.auditoria = auditoria;
  }

  obter() {
    return this.configuracaoRepo.obter() || new ConfiguracaoClinica();
  }

  atualizar(dados, executor) {
    const atual = this.obter();
    const nova = new ConfiguracaoClinica({ ...atual, ...dados });
    nova.validar();
    const salva = this.configuracaoRepo.salvar(nova);
    this.auditoria.registrar(executor, OperacaoAuditoria.CONFIGURACAO, {
      detalhes: { antes: atual, depois: salva },
    });
    return salva;
  }
}

module.exports = ConfiguracaoService;
