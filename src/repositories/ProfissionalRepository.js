const Profissional = require('../domain/Profissional');

class ProfissionalRepository {
  constructor(db) {
    this.db = db;
  }

  #montar(row) {
    if (!row) return null;
    const disponibilidades = this.db
      .prepare('SELECT * FROM disponibilidade_semanal WHERE profissional_id = ? ORDER BY dia_semana, hora_inicio')
      .all(row.id)
      .map((d) => ({ id: d.id, diaSemana: d.dia_semana, horaInicio: d.hora_inicio, horaFim: d.hora_fim }));
    return new Profissional({
      id: row.id,
      nome: row.nome,
      especialidade: row.especialidade,
      registroConselho: row.registro_conselho,
      telefone: row.telefone,
      corAgenda: row.cor_agenda,
      ativo: row.ativo === 1,
      disponibilidades,
    });
  }

  buscarPorId(id) {
    return this.#montar(this.db.prepare('SELECT * FROM profissional WHERE id = ?').get(id));
  }

  listar({ incluirInativos = false } = {}) {
    const sql = `SELECT * FROM profissional ${incluirInativos ? '' : 'WHERE ativo = 1'} ORDER BY nome`;
    return this.db.prepare(sql).all().map((row) => this.#montar(row));
  }

  /** Salva dados e grade numa única transação (composição). */
  salvar(profissional) {
    const executar = this.db.transaction((p) => {
      const params = {
        nome: p.nome,
        especialidade: p.especialidade,
        registro_conselho: p.registroConselho,
        telefone: p.telefone,
        cor_agenda: p.corAgenda,
        ativo: p.ativo ? 1 : 0,
      };
      let id = p.id;
      if (id) {
        this.db
          .prepare(
            `UPDATE profissional SET nome=@nome, especialidade=@especialidade, registro_conselho=@registro_conselho,
             telefone=@telefone, cor_agenda=@cor_agenda, ativo=@ativo WHERE id=@id`
          )
          .run({ ...params, id });
      } else {
        id = this.db
          .prepare(
            `INSERT INTO profissional (nome, especialidade, registro_conselho, telefone, cor_agenda, ativo)
             VALUES (@nome, @especialidade, @registro_conselho, @telefone, @cor_agenda, @ativo)`
          )
          .run(params).lastInsertRowid;
      }
      this.db.prepare('DELETE FROM disponibilidade_semanal WHERE profissional_id = ?').run(id);
      const inserir = this.db.prepare(
        'INSERT INTO disponibilidade_semanal (profissional_id, dia_semana, hora_inicio, hora_fim) VALUES (?, ?, ?, ?)'
      );
      p.disponibilidades.forEach((d) => inserir.run(id, d.diaSemana, d.horaInicio, d.horaFim));
      return id;
    });
    return this.buscarPorId(executar(profissional));
  }
}

module.exports = ProfissionalRepository;
