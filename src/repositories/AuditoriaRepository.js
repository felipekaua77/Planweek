const LogAuditoria = require('../domain/LogAuditoria');

const paraDominio = (row) =>
  row &&
  new LogAuditoria({
    id: row.id,
    usuarioId: row.usuario_id,
    agendamentoId: row.agendamento_id,
    operacao: row.operacao,
    dataHora: row.data_hora,
    detalhes: row.detalhes,
    usuarioNome: row.usuario_nome,
  });

class AuditoriaRepository {
  constructor(db) {
    this.db = db;
  }

  registrar(log) {
    const info = this.db
      .prepare(
        `INSERT INTO log_auditoria (usuario_id, agendamento_id, operacao, data_hora, detalhes)
         VALUES (?, ?, ?, ?, ?)`
      )
      .run(log.usuarioId, log.agendamentoId, log.operacao, log.dataHora, log.detalhes);
    return new LogAuditoria({ ...log, id: info.lastInsertRowid });
  }

  /** Filtros opcionais: dataInicio/dataFim (AAAA-MM-DD), operacao, agendamentoId, limite. */
  listar({ dataInicio, dataFim, operacao, agendamentoId, limite = 200 } = {}) {
    const condicoes = [];
    const params = [];
    if (dataInicio) {
      condicoes.push('l.data_hora >= ?');
      params.push(`${dataInicio}T00:00:00`);
    }
    if (dataFim) {
      condicoes.push('l.data_hora <= ?');
      params.push(`${dataFim}T23:59:59`);
    }
    if (operacao) {
      condicoes.push('l.operacao = ?');
      params.push(operacao);
    }
    if (agendamentoId) {
      condicoes.push('l.agendamento_id = ?');
      params.push(agendamentoId);
    }
    const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';
    params.push(Math.min(Number(limite) || 200, 1000));
    return this.db
      .prepare(
        `SELECT l.*, u.nome AS usuario_nome FROM log_auditoria l
         LEFT JOIN usuario u ON u.id = l.usuario_id
         ${where} ORDER BY l.data_hora DESC, l.id DESC LIMIT ?`
      )
      .all(...params)
      .map(paraDominio);
  }
}

module.exports = AuditoriaRepository;
