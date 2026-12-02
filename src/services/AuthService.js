const { ErroAutenticacao, ErroValidacao } = require('../domain/erros');
const { OperacaoAuditoria } = require('../domain/enums');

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
  constructor({ usuarioRepo, senhaService, auditoria = null }) {
    this.usuarioRepo = usuarioRepo;
    this.senhaService = senhaService;
    this.auditoria = auditoria;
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

  /** Permite que o próprio usuário autenticado altere sua senha com verificação da senha atual. */
  alterarPropriaSenha(usuarioId, { senhaAtual, novaSenha } = {}) {
    if (!senhaAtual || !novaSenha) {
      throw new ErroValidacao('Informe a senha atual e a nova senha.');
    }
    const usuario = this.usuarioRepo.buscarPorId(Number(usuarioId));
    if (!usuario || !usuario.ativo) {
      throw new ErroAutenticacao('Usuário não encontrado ou inativo.');
    }
    if (!this.senhaService.verificar(senhaAtual, usuario.senhaHash)) {
      throw new ErroAutenticacao('Senha atual incorreta.');
    }
    if (senhaAtual === novaSenha) {
      throw new ErroValidacao('A nova senha deve ser diferente da senha atual.');
    }
    usuario.senhaHash = this.senhaService.gerarHash(novaSenha);
    usuario.precisaTrocarSenha = false;
    const salvo = this.usuarioRepo.salvar(usuario);
    if (this.auditoria) {
      this.auditoria.registrar(salvo, OperacaoAuditoria.USUARIO, {
        detalhes: { acao: 'alterar_propria_senha', login: salvo.login },
      });
    }
    return salvo;
  }
}

module.exports = AuthService;
