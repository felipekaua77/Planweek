const crypto = require('crypto');
const { ErroValidacao } = require('../domain/erros');

const TAMANHO_SAL = 16;
const TAMANHO_CHAVE = 64;

/**
 * Hash de senhas com scrypt (nativo do Node) — nunca guardamos senha em texto (RNF-SEG-01).
 * Formato armazenado: "scrypt$<sal hex>$<hash hex>".
 */
class SenhaService {
  validarForca(senha) {
    if (typeof senha !== 'string' || senha.length < 6) {
      throw new ErroValidacao('A senha deve ter pelo menos 6 caracteres.');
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
    const [algoritmo, sal, hash] = armazenado.split('$');
    if (algoritmo !== 'scrypt' || !sal || !hash) return false;
    const calculado = crypto.scryptSync(senha, sal, TAMANHO_CHAVE);
    const esperado = Buffer.from(hash, 'hex');
    return esperado.length === calculado.length && crypto.timingSafeEqual(calculado, esperado);
  }
}

module.exports = SenhaService;
