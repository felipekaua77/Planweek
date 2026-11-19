/** Configuração do Jest (RNF-SUP-04 — testes documentados e executáveis fora da produção). */
module.exports = {
  testEnvironment: 'node',
  roots: ['<rootDir>/tests'],
  collectCoverageFrom: ['src/domain/**/*.js', 'src/services/**/*.js'],
  coverageThreshold: {
    global: { branches: 80, functions: 85, lines: 85, statements: 85 },
  },
};
