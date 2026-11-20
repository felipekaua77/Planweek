const { ErroAutenticacao } = require('../domain/erros');

/**
 * Autenticação individual por login e senha (RF-AUT-01).
 * A mensagem de erro é genérica para não revelar se o login existe.
 */
class AuthService {
  constructor({ usuarioRepo, senhaService }) {
    this.usuarioRepo = usuarioRepo;
    this.senhaService = senhaService;
  }

  autenticar(login, senha) {
    if (!login || !senha) throw new ErroAutenticacao('Informe usuário e senha.');
    const usuario = this.usuarioRepo.buscarPorLogin(String(login).trim().toLowerCase());
    if (!usuario || !this.senhaService.verificar(senha, usuario.senhaHash)) {
      throw new ErroAutenticacao();
    }
    if (!usuario.ativo) {
      throw new ErroAutenticacao('Usuário inativo. Procure o administrador da clínica.');
    }
    return usuario;
  }
}

module.exports = AuthService;
