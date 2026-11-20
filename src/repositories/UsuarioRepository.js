const Usuario = require('../domain/Usuario');

const paraDominio = (row) =>
  row &&
  new Usuario({
    id: row.id,
    nome: row.nome,
    login: row.login,
    senhaHash: row.senha_hash,
    perfil: row.perfil,
    profissionalId: row.profissional_id,
    ativo: row.ativo === 1,
  });

class UsuarioRepository {
  constructor(db) {
    this.db = db;
  }

  buscarPorId(id) {
    return paraDominio(this.db.prepare('SELECT * FROM usuario WHERE id = ?').get(id));
  }

  buscarPorLogin(login) {
    return paraDominio(this.db.prepare('SELECT * FROM usuario WHERE login = ?').get(login));
  }

  listar() {
    return this.db.prepare('SELECT * FROM usuario ORDER BY nome').all().map(paraDominio);
  }

  contar() {
    return this.db.prepare('SELECT COUNT(*) AS total FROM usuario').get().total;
  }

  salvar(usuario) {
    const params = {
      nome: usuario.nome,
      login: usuario.login,
      senha_hash: usuario.senhaHash,
      perfil: usuario.perfil,
      profissional_id: usuario.profissionalId,
      ativo: usuario.ativo ? 1 : 0,
    };
    if (usuario.id) {
      this.db
        .prepare(
          `UPDATE usuario SET nome=@nome, login=@login, senha_hash=@senha_hash, perfil=@perfil,
           profissional_id=@profissional_id, ativo=@ativo WHERE id=@id`
        )
        .run({ ...params, id: usuario.id });
      return this.buscarPorId(usuario.id);
    }
    const info = this.db
      .prepare(
        `INSERT INTO usuario (nome, login, senha_hash, perfil, profissional_id, ativo)
         VALUES (@nome, @login, @senha_hash, @perfil, @profissional_id, @ativo)`
      )
      .run(params);
    return this.buscarPorId(info.lastInsertRowid);
  }
}

module.exports = UsuarioRepository;
