const ConfiguracaoClinica = require('../domain/ConfiguracaoClinica');

class ConfiguracaoRepository {
  constructor(db) {
    this.db = db;
  }

  /** Retorna a configuração (linha única) ou null se ainda não existir. */
  obter() {
    const row = this.db.prepare('SELECT * FROM configuracao_clinica WHERE id = 1').get();
    if (!row) return null;
    return new ConfiguracaoClinica({
      nomeClinica: row.nome_clinica,
      diasFuncionamento: row.dias_funcionamento.split(',').filter(Boolean).map(Number),
      horaAbertura: row.hora_abertura,
      horaFechamento: row.hora_fechamento,
      duracaoPadraoMin: row.duracao_padrao_min,
      tempoSessaoMin: row.tempo_sessao_min,
    });
  }

  salvar(config) {
    this.db
      .prepare(
        `INSERT INTO configuracao_clinica
           (id, nome_clinica, dias_funcionamento, hora_abertura, hora_fechamento, duracao_padrao_min, tempo_sessao_min)
         VALUES (1, @nome, @dias, @abertura, @fechamento, @duracao, @sessao)
         ON CONFLICT(id) DO UPDATE SET
           nome_clinica = excluded.nome_clinica,
           dias_funcionamento = excluded.dias_funcionamento,
           hora_abertura = excluded.hora_abertura,
           hora_fechamento = excluded.hora_fechamento,
           duracao_padrao_min = excluded.duracao_padrao_min,
           tempo_sessao_min = excluded.tempo_sessao_min`
      )
      .run({
        nome: config.nomeClinica,
        dias: config.diasFuncionamento.join(','),
        abertura: config.horaAbertura,
        fechamento: config.horaFechamento,
        duracao: config.duracaoPadraoMin,
        sessao: config.tempoSessaoMin,
      });
    return this.obter();
  }
}

module.exports = ConfiguracaoRepository;
