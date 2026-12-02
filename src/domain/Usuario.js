const { PerfilAcesso, PERMISSOES } = require('./enums');
const { ErroValidacao } = require('./erros');

const REGEX_LOGIN = /^[a-z0-9._-]{3,30}$/i;

/**
 * Usuário do sistema (RF-AUT-01, RF-AUT-03, RF-AUT-04).
 * O perfil define as permissões; o vínculo com profissional é opcional (0..1).
 */
class Usuario {
  constructor({
    id = null,
    nome,
    login,
    senhaHash = null,
    perfil,
    profissionalId = null,
    ativo = true,
    precisaTrocarSenha = false,
  }) {
    this.id = id;
    this.nome = typeof nome === 'string' ? nome.trim() : nome;
    this.login = typeof login === 'string' ? login.trim().toLowerCase() : login;
    this.senhaHash = senhaHash;
    this.perfil = perfil;
    this.profissionalId = profissionalId ? Number(profissionalId) : null;
    this.ativo = Boolean(ativo);
    this.precisaTrocarSenha = Boolean(precisaTrocarSenha);
  }

  validar() {
    if (!this.nome || this.nome.length < 3 || this.nome.length > 120) {
      throw new ErroValidacao('O nome do usuário deve ter entre 3 e 120 caracteres.');
    }
    if (!this.login || !REGEX_LOGIN.test(this.login)) {
      throw new ErroValidacao('O login deve ter de 3 a 30 caracteres (letras, números, ponto, hífen ou sublinhado).');
    }
    if (!Object.values(PerfilAcesso).includes(this.perfil)) {
      throw new ErroValidacao('Selecione um perfil de acesso válido: Administrador, Recepção ou Profissional.');
    }
    if (this.perfil === PerfilAcesso.PROFISSIONAL && !this.profissionalId) {
      throw new ErroValidacao('Usuários com perfil Profissional devem estar vinculados a um profissional.');
    }
    if (this.perfil !== PerfilAcesso.PROFISSIONAL) {
      this.profissionalId = null;
    }
    return true;
  }

  /** Verifica se o perfil permite a ação (deny-by-default — RK-05). */
  temPermissao(acao) {
    if (!this.ativo) return false;
    const permitidas = PERMISSOES[this.perfil] || [];
    return permitidas.includes(acao);
  }

  inativar() {
    this.ativo = false;
  }

  ativar() {
    this.ativo = true;
  }

  /** Dados mínimos guardados na sessão (sem hash de senha). */
  paraSessao() {
    return {
      id: this.id,
      nome: this.nome,
      login: this.login,
      perfil: this.perfil,
      profissionalId: this.profissionalId,
      precisaTrocarSenha: this.precisaTrocarSenha,
    };
  }

  toJSON() {
    return { ...this.paraSessao(), ativo: this.ativo };
  }
}

module.exports = Usuario;
