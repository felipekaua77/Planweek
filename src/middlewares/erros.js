const { ErroAplicacao } = require('../domain/erros');

/** Rotas /api inexistentes. */
function rotaNaoEncontrada(req, res) {
  res.status(404).json({ erro: 'Recurso não encontrado.' });
}

/**
 * Tratamento centralizado de erros (RNF-US-07): mensagens que explicam o problema.
 * Erros inesperados não expõem detalhes internos ao usuário.
 */
// eslint-disable-next-line no-unused-vars
function tratarErros(err, req, res, next) {
  if (err instanceof ErroAplicacao) {
    return res.status(err.status).json({ erro: err.message, detalhes: err.detalhes });
  }
  if (err && err.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'Dados enviados em formato inválido.' });
  }
  if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT_UNIQUE')) {
    // Barreira final do banco (RN-01 / RK-03): reserva duplicada ou dado único repetido.
    return res.status(409).json({ erro: 'Este registro já existe ou o horário acabou de ser ocupado. Atualize a tela e tente novamente.' });
  }
  if (err && typeof err.code === 'string' && err.code.startsWith('SQLITE_CONSTRAINT')) {
    return res.status(400).json({ erro: 'Operação não permitida pelas regras de integridade dos dados.' });
  }
  // eslint-disable-next-line no-console
  console.error('[Planweek] Erro inesperado:', err);
  return res.status(500).json({ erro: 'Erro interno. Tente novamente; se persistir, contate o suporte.' });
}

module.exports = { rotaNaoEncontrada, tratarErros };
