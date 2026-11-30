/**
 * Erros de domínio. Cada um carrega o status HTTP correspondente, para que o
 * middleware de erros responda de forma padronizada (RNF-US-07: mensagens claras).
 */
class ErroAplicacao extends Error {
  constructor(mensagem, status = 400, detalhes = undefined) {
    super(mensagem);
    this.name = this.constructor.name;
    this.status = status;
    this.detalhes = detalhes;
  }
}

/** Dados inválidos ou regra de negócio violada (HTTP 400). */
class ErroValidacao extends ErroAplicacao {
  constructor(mensagem, detalhes) {
    super(mensagem, 400, detalhes);
  }
}

/** Login/senha incorretos ou sessão ausente/expirada (HTTP 401). */
class ErroAutenticacao extends ErroAplicacao {
  constructor(mensagem = 'Usuário ou senha inválidos.') {
    super(mensagem, 401);
  }
}

/** Perfil sem permissão para a ação (HTTP 403 — RF-AUT-04). */
class ErroPermissao extends ErroAplicacao {
  constructor(mensagem = 'Seu perfil não tem permissão para esta operação.') {
    super(mensagem, 403);
  }
}

/** Registro inexistente (HTTP 404). */
class ErroNaoEncontrado extends ErroAplicacao {
  constructor(entidade = 'Registro') {
    super(`${entidade} não encontrado(a).`, 404);
  }
}

/** Conflito de horário (HTTP 409 — RF-AGE-03 / RN-01 / RN-04). */
class ErroConflito extends ErroAplicacao {
  constructor(mensagem, conflitos = []) {
    super(mensagem, 409, conflitos);
    this.conflitos = conflitos;
  }
}

/** Excesso de tentativas / rate limit atingido (HTTP 429 — RNF-SEG-02). */
class ErroMuitasTentativas extends ErroAplicacao {
  constructor(
    mensagem = 'Muitas tentativas seguidas. Aguarde alguns minutos antes de tentar novamente.',
    segundosRestantes = undefined
  ) {
    super(mensagem, 429, segundosRestantes ? { tentarNovamenteEmSegundos: segundosRestantes } : undefined);
    this.segundosRestantes = segundosRestantes;
  }
}

module.exports = {
  ErroAplicacao,
  ErroValidacao,
  ErroAutenticacao,
  ErroPermissao,
  ErroNaoEncontrado,
  ErroConflito,
  ErroMuitasTentativas,
};
