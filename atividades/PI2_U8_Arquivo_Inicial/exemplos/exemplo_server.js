// Exemplo de servidor Express pronto para produção (AgendaFácil).
// Copie só o que faltar no seu projeto. O package.json precisa ter "type": "module".
// Dependências: npm install express cors pg
import express from 'express';
import cors from 'cors';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
// Sem este tratamento, uma queda da conexão com o banco derruba a API inteira.
pool.on('error', () => console.error('Conexão com o banco perdida'));
const app = express();

app.use(express.json());
// Sem FRONT_URL definido, nenhuma outra origem é autorizada.
app.use(cors({ origin: process.env.FRONT_URL || false }));

// Rota do passo 2 da verificação: abra /saude no navegador.
app.get('/saude', async (_, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  } catch {
    // Não devolve detalhes do erro: eles podem conter dados da conexão.
    console.error('Falha ao conectar ao banco');
    res.status(503).json({ status: 'erro' });
  }
});

// A hospedagem informa a porta na variável PORT.
const porta = process.env.PORT || 3000;
app.listen(porta, '0.0.0.0', () => {
  console.log(`API na porta ${porta}`);
});
