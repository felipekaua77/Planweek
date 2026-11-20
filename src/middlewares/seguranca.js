/**
 * Cabeçalhos básicos de segurança (RNF-SEG-02 / RNF-RES-03).
 * O frontend não usa scripts inline, permitindo CSP restritiva para scripts.
 */
function cabecalhosSeguranca(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; form-action 'self'"
  );
  next();
}

module.exports = { cabecalhosSeguranca };
