const crypto = require('crypto');
const { ErroValidacao } = require('../domain/erros');

const TAMANHO_SAL = 16;
const TAMANHO_CHAVE = 64;
const TAMANHO_MIN_SENHA = 6;
const TAMANHO_MAX_SENHA = 128;

/**
 * Hash de senhas com scrypt (nativo do Node) — nunca guardamos senha em texto (RNF-SEG-01).
 * Formato armazenado: "scrypt$<sal hex>$<hash hex>".
 */
class SenhaService {
  constructor() {
    const salDummy = crypto.randomBytes(TAMANHO_SAL).toString('hex');
    const hashDummy = crypto.scryptSync('planweek-timing-guard-1', salDummy, TAMANHO_CHAVE).toString('hex');
    this.hashFicticio = `scrypt$${salDummy}$${hashDummy}`;
  }

  validarForca(senha) {
    if (typeof senha !== 'string' || senha.length < TAMANHO_MIN_SENHA) {
      throw new ErroValidacao('A senha deve ter pelo menos 6 caracteres.');
    }
    if (senha.length > TAMANHO_MAX_SENHA) {
      throw new ErroValidacao(`A senha deve ter no máximo ${TAMANHO_MAX_SENHA} caracteres.`);
    }
    if (!/[A-Za-z]/.test(senha) || !/\d/.test(senha)) {
      throw new ErroValidacao('A senha deve conter letras e números.');
    }
  }

  gerarHash(senha) {
    this.validarForca(senha);
    const sal = crypto.randomBytes(TAMANHO_SAL).toString('hex');
    const hash = crypto.scryptSync(senha, sal, TAMANHO_CHAVE).toString('hex');
    return `scrypt$${sal}$${hash}`;
  }

  verificar(senha, armazenado) {
    if (typeof senha !== 'string' || typeof armazenado !== 'string') return false;
    if (senha.length === 0 || senha.length > TAMANHO_MAX_SENHA) return false;
    const [algoritmo, sal, hash] = armazenado.split('$');
    if (algoritmo !== 'scrypt' || !sal || !hash) return false;
    const esperado = Buffer.from(hash, 'hex');
    if (esperado.length !== TAMANHO_CHAVE) return false;
    const calculado = crypto.scryptSync(senha, sal, TAMANHO_CHAVE);
    return crypto.timingSafeEqual(calculado, esperado);
  }

  /**
   * Executa scrypt contra um hash fictício para manter tempo de resposta constante
   * quando o login informado não existe no banco (mitigação de enumeração por timing).
   */
  verificarFicticio(senha) {
    const entrada = typeof senha === 'string' ? senha.slice(0, TAMANHO_MAX_SENHA) || 'x' : 'x';
    this.verificar(entrada, this.hashFicticio);
    return false;
  }
}

module.exports = SenhaService;
