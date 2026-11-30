const { ErroAutenticacao } = require('../domain/erros');

/**
 * Autenticação individual por login e senha (RF-AUT-01).
 * A mensagem de erro é genérica para não revelar se o login existe.
 */
const ALIAS_LOGIN = Object.freeze({
  administrador: 'admin',
  'recepção': 'recepcao',
  recep: 'recepcao',
});

class AuthService {
  constructor({ usuarioRepo, senhaService }) {
    this.usuarioRepo = usuarioRepo;
    this.senhaService = senhaService;
  }

  autenticar(login, senha) {
    if (!login || !senha) throw new ErroAutenticacao('Informe usuário e senha.');
    const chave = String(login).trim().toLowerCase();
    const loginNormalizado = ALIAS_LOGIN[chave] || chave;
    const usuario = this.usuarioRepo.buscarPorLogin(loginNormalizado);
    if (!usuario) {
      if (typeof this.senhaService.verificarFicticio === 'function') {
        this.senhaService.verificarFicticio(senha);
      }
      throw new ErroAutenticacao();
    }
    if (!this.senhaService.verificar(senha, usuario.senhaHash)) {
      throw new ErroAutenticacao();
    }
    if (!usuario.ativo) {
      throw new ErroAutenticacao('Usuário inativo. Procure o administrador da clínica.');
    }
    return usuario;
  }
}

module.exports = AuthService;
