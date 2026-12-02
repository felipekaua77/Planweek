const Usuario = require('../domain/Usuario');
const { ErroValidacao, ErroNaoEncontrado } = require('../domain/erros');
const { OperacaoAuditoria } = require('../domain/enums');

/**
 * Gestão de usuários e perfis pelo Administrador (RF-AUT-03).
 * Usuários não são excluídos fisicamente — apenas inativados (RN-05).
 */
class UsuarioService {
  constructor({ usuarioRepo, senhaService, auditoria, profissionalRepo = null }) {
    this.usuarioRepo = usuarioRepo;
    this.senhaService = senhaService;
    this.auditoria = auditoria;
    this.profissionalRepo = profissionalRepo;
  }

  listar() {
    return this.usuarioRepo.listar();
  }

  criar(dados, executor) {
    const usuario = new Usuario({
      ...dados,
      ativo: true,
      precisaTrocarSenha: Boolean(dados.precisaTrocarSenha),
    });
    usuario.validar();
    this.#validarLoginUnico(usuario.login);
    this.#validarProfissional(usuario.profissionalId);
    usuario.senhaHash = this.senhaService.gerarHash(dados.senha);
    const salvo = this.usuarioRepo.salvar(usuario);
    this.auditoria.registrar(executor, OperacaoAuditoria.USUARIO, {
      detalhes: {
        acao: 'criar',
        login: salvo.login,
        perfil: salvo.perfil,
        profissionalId: salvo.profissionalId,
        precisaTrocarSenha: salvo.precisaTrocarSenha,
      },
    });
    return salvo;
  }

  atualizar(id, dados, executor) {
    const atual = this.#buscar(id);
    const redefinindoSenha = Boolean(dados.senha);
    const usuario = new Usuario({
      ...atual,
      nome: dados.nome ?? atual.nome,
      login: dados.login ?? atual.login,
      perfil: dados.perfil ?? atual.perfil,
      profissionalId: dados.profissionalId !== undefined ? dados.profissionalId : atual.profissionalId,
      precisaTrocarSenha:
        dados.precisaTrocarSenha !== undefined
          ? Boolean(dados.precisaTrocarSenha)
          : redefinindoSenha && executor && executor.id !== atual.id
            ? true
            : atual.precisaTrocarSenha,
    });
    usuario.validar();
    if (usuario.login !== atual.login) this.#validarLoginUnico(usuario.login);
    this.#validarProfissional(usuario.profissionalId);
    if (redefinindoSenha) usuario.senhaHash = this.senhaService.gerarHash(dados.senha);
    if (executor && executor.id === usuario.id && usuario.perfil !== atual.perfil) {
      throw new ErroValidacao('Você não pode alterar o seu próprio perfil de acesso.');
    }
    const salvo = this.usuarioRepo.salvar(usuario);
    this.auditoria.registrar(executor, OperacaoAuditoria.USUARIO, {
      detalhes: {
        acao: redefinindoSenha ? 'redefinir_senha' : 'atualizar',
        login: salvo.login,
        perfil: salvo.perfil,
        senhaAlterada: redefinindoSenha,
        precisaTrocarSenha: salvo.precisaTrocarSenha,
      },
    });
    return salvo;
  }

  alterarAtivo(id, ativo, executor) {
    const usuario = this.#buscar(id);
    if (executor && executor.id === usuario.id && !ativo) {
      throw new ErroValidacao('Você não pode inativar o seu próprio usuário.');
    }
    if (ativo) usuario.ativar();
    else usuario.inativar();
    const salvo = this.usuarioRepo.salvar(usuario);
    this.auditoria.registrar(executor, OperacaoAuditoria.USUARIO, {
      detalhes: { acao: ativo ? 'ativar' : 'inativar', login: salvo.login },
    });
    return salvo;
  }

  #buscar(id) {
    const usuario = this.usuarioRepo.buscarPorId(Number(id));
    if (!usuario) throw new ErroNaoEncontrado('Usuário');
    return usuario;
  }

  #validarLoginUnico(login) {
    if (this.usuarioRepo.buscarPorLogin(login)) {
      throw new ErroValidacao(`O login "${login}" já está em uso.`);
    }
  }

  #validarProfissional(profissionalId) {
    if (profissionalId && this.profissionalRepo && !this.profissionalRepo.buscarPorId(profissionalId)) {
      throw new ErroValidacao('Profissional vinculado não encontrado.');
    }
  }
}

module.exports = UsuarioService;
