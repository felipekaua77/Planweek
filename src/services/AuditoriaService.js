const LogAuditoria = require('../domain/LogAuditoria');
const { dataHoraLocalISO } = require('../domain/datas');

/**
 * Registro e consulta do log de auditoria (RF-CFG-02 / RNF-SEG-01).
 * O relógio é injetado para permitir testes determinísticos.
 */
class AuditoriaService {
  constructor({ auditoriaRepo, relogio = () => new Date() }) {
    this.auditoriaRepo = auditoriaRepo;
    this.relogio = relogio;
  }

  registrar(usuario, operacao, { agendamentoId = null, detalhes = null } = {}) {
    const log = new LogAuditoria({
      usuarioId: usuario && usuario.id,
      agendamentoId,
      operacao,
      dataHora: dataHoraLocalISO(this.relogio()),
      detalhes: detalhes ? JSON.stringify(detalhes) : null,
    });
    log.validar();
    return this.auditoriaRepo.registrar(log);
  }

  consultar(filtros = {}) {
    return this.auditoriaRepo.listar(filtros);
  }
}

module.exports = AuditoriaService;
