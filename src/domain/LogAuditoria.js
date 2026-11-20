const { OperacaoAuditoria } = require('./enums');
const { ErroValidacao } = require('./erros');

/**
 * Registro de auditoria (RF-CFG-02 / RNF-SEG-01): quem fez, o quê, quando e o que mudou.
 */
class LogAuditoria {
  constructor({ id = null, usuarioId, agendamentoId = null, operacao, dataHora, detalhes = null, usuarioNome = null }) {
    this.id = id;
    this.usuarioId = usuarioId;
    this.agendamentoId = agendamentoId;
    this.operacao = operacao;
    this.dataHora = dataHora;
    this.detalhes = detalhes;
    this.usuarioNome = usuarioNome;
  }

  validar() {
    if (!this.usuarioId) throw new ErroValidacao('O log de auditoria exige o usuário responsável.');
    if (!Object.values(OperacaoAuditoria).includes(this.operacao)) {
      throw new ErroValidacao('Operação de auditoria inválida.');
    }
    if (!this.dataHora) throw new ErroValidacao('O log de auditoria exige data e hora.');
    return true;
  }
}

module.exports = LogAuditoria;
