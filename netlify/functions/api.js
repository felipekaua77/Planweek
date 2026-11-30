const { criarHandlerServerless } = require('../../src/serverless');

// Instância reutilizada entre invocações "warm" do container Netlify Functions
const handler = criarHandlerServerless();

exports.handler = handler;
