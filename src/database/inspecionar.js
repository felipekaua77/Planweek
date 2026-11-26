const env = require('../config/env');
const { abrirBanco } = require('./conexao');

/**
 * Utilitário para inspeção rápida do banco SQLite (data/planweek.db)
 * durante demonstrações em sala de aula.
 */
function inspecionarBanco(db = abrirBanco(env.caminhoBanco)) {
  console.log('======================================================================');
  console.log(` PLANWEEK — INSPEÇÃO DO BANCO SQLITE (${env.caminhoBanco})`);
  console.log('======================================================================');

  const tabelas = [
    'configuracao_clinica',
    'usuario',
    'profissional',
    'disponibilidade_semanal',
    'bloqueio_agenda',
    'paciente',
    'serie_recorrencia',
    'agendamento',
    'log_auditoria',
  ];

  console.log('\n[1] Contagem de Registros por Tabela:');
  const resumo = tabelas.map((tabela) => ({
    Tabela: tabela,
    Registros: db.prepare(`SELECT COUNT(*) AS total FROM ${tabela}`).get().total,
  }));
  console.table(resumo);

  console.log('\n[2] Usuários e Perfis Cadastrados (usuario):');
  console.table(
    db.prepare('SELECT id, nome, login, perfil, ativo FROM usuario ORDER BY id').all()
  );

  console.log('\n[3] Pacientes Cadastrados (paciente):');
  console.table(
    db.prepare('SELECT id, nome_completo AS nome, cpf, telefone, ativo FROM paciente ORDER BY id').all()
  );

  console.log('\n[4] Últimos Agendamentos Persistidos (agendamento):');
  console.table(
    db
      .prepare(
        `SELECT a.id, a.data, a.hora_inicio AS inicio, a.hora_fim AS fim,
                p.nome_completo AS paciente, pr.nome AS profissional,
                a.status, COALESCE(a.serie_id, '-') AS serie
           FROM agendamento a
           JOIN paciente p ON p.id = a.paciente_id
           JOIN profissional pr ON pr.id = a.profissional_id
          ORDER BY a.id DESC
          LIMIT 10`
      )
      .all()
  );

  console.log('\n[5] Últimos Logs de Auditoria (log_auditoria):');
  console.table(
    db
      .prepare(
        `SELECT l.id, l.data_hora, COALESCE(u.login, '-') AS usuario,
                l.operacao, COALESCE(l.agendamento_id, '-') AS agendamento, l.detalhes
           FROM log_auditoria l
           LEFT JOIN usuario u ON u.id = l.usuario_id
          ORDER BY l.id DESC
          LIMIT 8`
      )
      .all()
  );
}

if (require.main === module) {
  inspecionarBanco();
}

module.exports = { inspecionarBanco };
