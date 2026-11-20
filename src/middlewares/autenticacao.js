const Usuario = require('../domain/Usuario');
const { ErroAutenticacao, ErroPermissao } = require('../domain/erros');

/**
 * Exige sessão válida (RF-AUT-01) e encerra sessões inativas (RF-AUT-02 / RNF-SEG-02).
 * A cada requisição o usuário é recarregado do banco: se foi inativado,
 * o acesso é bloqueado imediatamente (HU-02).
 */
function exigirAutenticacao({ usuarioRepo, obterTempoSessaoMin }) {
  return (req, res, next) => {
    const sessao = req.session;
    if (!sessao || !sessao.usuarioId) {
      return next(new ErroAutenticacao('Faça login para continuar.'));
    }
    const agora = Date.now();
    const limiteMs = obterTempoSessaoMin() * 60 * 1000;
    if (sessao.ultimaAtividade && agora - sessao.ultimaAtividade > limiteMs) {
      return sessao.destroy(() =>
        next(new ErroAutenticacao('Sessão encerrada por inatividade. Faça login novamente.'))
      );
    }
    const usuario = usuarioRepo.buscarPorId(sessao.usuarioId);
    if (!usuario || !usuario.ativo) {
      return sessao.destroy(() => next(new ErroAutenticacao('Usuário inativo ou removido. Procure o administrador.')));
    }
    sessao.ultimaAtividade = agora;
    req.usuario = new Usuario(usuario);
    return next();
  };
}

/** Autorização por perfil — deny-by-default (RF-AUT-04 / RK-05). */
function exigirPermissao(acao) {
  return (req, res, next) => {
    if (req.usuario && req.usuario.temPermissao(acao)) return next();
    return next(new ErroPermissao());
  };
}

module.exports = { exigirAutenticacao, exigirPermissao };
