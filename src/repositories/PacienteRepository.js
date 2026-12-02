const Paciente = require('../domain/Paciente');

const paraDominio = (row) =>
  row &&
  new Paciente({
    id: row.id,
    nomeCompleto: row.nome_completo,
    cpf: row.cpf,
    dataNascimento: row.data_nascimento,
    telefone: row.telefone,
    email: row.email,
    observacoes: row.observacoes,
    observacoesClinicas: row.observacoes_clinicas ?? null,
    consentimentoLgpd: Number(row.consentimento_lgpd) === 1,
    consentimentoLgpdEm: row.consentimento_lgpd_em ?? null,
    anonimizadoEm: row.anonimizado_em ?? null,
    ativo: row.ativo === 1,
  });

class PacienteRepository {
  constructor(db) {
    this.db = db;
  }

  buscarPorId(id) {
    return paraDominio(this.db.prepare('SELECT * FROM paciente WHERE id = ?').get(id));
  }

  buscarPorCpf(cpf) {
    return paraDominio(this.db.prepare('SELECT * FROM paciente WHERE cpf = ?').get(cpf));
  }

  /**
   * Busca por nome (ou parte, sem acentos), CPF ou telefone (RF-PAC-02).
   * Limitada a 20 resultados para manter resposta < 3 s (RNF-US-02 / RK-04).
   */
  pesquisar({ termo = '', incluirInativos = false, limite = 20 } = {}) {
    const condicoes = [];
    const params = {};
    const texto = Paciente.normalizarTexto(termo);
    const digitos = String(termo).replace(/\D/g, '');
    if (texto) {
      const textoEscapado = texto.replace(/[\\%_]/g, '\\$&');
      const partes = ["nome_busca LIKE @nome ESCAPE '\\'"];
      params.nome = `%${textoEscapado}%`;
      if (digitos.length >= 3) {
        partes.push('cpf LIKE @digitos', 'telefone LIKE @digitos');
        params.digitos = `%${digitos}%`;
      }
      condicoes.push(`(${partes.join(' OR ')})`);
    }
    if (!incluirInativos) condicoes.push('ativo = 1');
    const where = condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : '';
    params.limite = Math.min(Number(limite) || 20, 100);
    return this.db
      .prepare(`SELECT * FROM paciente ${where} ORDER BY nome_busca LIMIT @limite`)
      .all(params)
      .map(paraDominio);
  }

  salvar(paciente) {
    const params = {
      nome_completo: paciente.nomeCompleto,
      nome_busca: Paciente.normalizarTexto(paciente.nomeCompleto),
      cpf: paciente.cpf,
      data_nascimento: paciente.dataNascimento,
      telefone: paciente.telefone,
      email: paciente.email,
      observacoes: paciente.observacoes,
      observacoes_clinicas: paciente.observacoesClinicas,
      consentimento_lgpd: paciente.consentimentoLgpd ? 1 : 0,
      consentimento_lgpd_em: paciente.consentimentoLgpdEm,
      anonimizado_em: paciente.anonimizadoEm,
      ativo: paciente.ativo ? 1 : 0,
    };
    if (paciente.id) {
      this.db
        .prepare(
          `UPDATE paciente SET nome_completo=@nome_completo, nome_busca=@nome_busca, cpf=@cpf,
           data_nascimento=@data_nascimento, telefone=@telefone, email=@email,
           observacoes=@observacoes, observacoes_clinicas=@observacoes_clinicas,
           consentimento_lgpd=@consentimento_lgpd, consentimento_lgpd_em=@consentimento_lgpd_em,
           anonimizado_em=@anonimizado_em, ativo=@ativo WHERE id=@id`
        )
        .run({ ...params, id: paciente.id });
      return this.buscarPorId(paciente.id);
    }
    const info = this.db
      .prepare(
        `INSERT INTO paciente (
           nome_completo, nome_busca, cpf, data_nascimento, telefone, email,
           observacoes, observacoes_clinicas, consentimento_lgpd, consentimento_lgpd_em,
           anonimizado_em, ativo
         ) VALUES (
           @nome_completo, @nome_busca, @cpf, @data_nascimento, @telefone, @email,
           @observacoes, @observacoes_clinicas, @consentimento_lgpd, @consentimento_lgpd_em,
           @anonimizado_em, @ativo
         )`
      )
      .run(params);
    return this.buscarPorId(info.lastInsertRowid);
  }
}

module.exports = PacienteRepository;
