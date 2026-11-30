/* Tela de login (RF-AUT-01). */
(function () {
  const form = document.getElementById('form-login');
  const mensagem = document.getElementById('mensagem');
  const botao = document.getElementById('btn-entrar');
  const inputSenha = document.getElementById('senha');
  const btnToggleSenha = document.getElementById('btn-toggle-senha');

  if (btnToggleSenha && inputSenha) {
    btnToggleSenha.addEventListener('click', () => {
      const oculto = inputSenha.type === 'password';
      inputSenha.type = oculto ? 'text' : 'password';
      btnToggleSenha.textContent = oculto ? 'Ocultar' : 'Mostrar';
      inputSenha.focus();
    });
  }

  function mostrar(texto, tipo) {
    mensagem.textContent = texto;
    mensagem.className = `alerta alerta-${tipo}`;
  }

  // Mensagem vinda de redirecionamento (ex.: sessão expirada — RF-AUT-02).
  const motivo = new URLSearchParams(location.search).get('motivo');
  if (motivo === 'expirada') mostrar('Sua sessão foi encerrada por inatividade. Entre novamente.', 'info');
  if (motivo === 'saiu') mostrar('Você saiu do sistema com segurança.', 'sucesso');

  // Se já houver sessão ativa, vai direto para a agenda.
  fetch('/api/auth/sessao').then((r) => { if (r.ok) location.href = '/app.html'; });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const login = form.login.value.trim();
    const senha = form.senha.value;
    if (!login || !senha) {
      mostrar('Informe usuário e senha.', 'erro');
      return;
    }
    botao.disabled = true;
    botao.textContent = 'Entrando...';
    try {
      const resposta = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ login, senha }),
      });
      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) throw new Error(dados.erro || 'Não foi possível entrar.');
      location.href = '/app.html';
    } catch (erro) {
      mostrar(erro.message, 'erro');
      botao.disabled = false;
      botao.textContent = 'Entrar';
    }
  });
})();
