"use strict";
// Primeiro acesso (ou nova senha temporária): a pessoa define a própria senha.
// A troca é feita pela Edge Function portal-contas, que libera a conta no banco.
(() => {
  const $ = id => document.getElementById(id);
  const status = $("status");
  const botao = $("salvar");
  const informar = (texto, tipo = "") => { status.textContent = texto; status.className = "status" + (tipo ? ` ${tipo}` : ""); };

  (async () => {
    try {
      await Banco.sessao();
      location.replace("../index.html"); // senha já definida
      return;
    } catch (erro) {
      if (erro.codigo !== "trocar_senha") { location.replace("login.html"); return; }
    }
    const nome = (Banco.perfil?.nome || "").trim().split(/\s+/)[0];
    if (nome) $("saudacao").textContent = `Olá, ${nome}. Você entrou com uma senha temporária. Crie a sua senha para continuar.`;
    document.documentElement.classList.remove("auth-pending");
    $("novaSenha").focus();
  })();

  $("formSenha").addEventListener("submit", async evento => {
    evento.preventDefault();
    if (botao.disabled) return;
    const senha = $("novaSenha").value;
    if (senha.length < 8) { informar("A senha precisa ter pelo menos 8 caracteres.", "error"); return; }
    if (senha !== $("confirmarSenha").value) { informar("As senhas precisam ser iguais.", "error"); return; }
    botao.disabled = true;
    $("textoSalvar").textContent = "Salvando…";
    informar("Salvando a sua senha…");
    try {
      const email = Banco.usuario?.email;
      await GestaoUsuarios.chamar({acao: "definir_senha", senha});
      // Trocar a senha encerra as sessões abertas: entra de novo com a senha nova.
      await Banco.entrar(email, senha);
      informar("Senha definida. Entrando…", "success");
      location.replace("../index.html");
    } catch (erro) {
      informar(erro.message || "Não foi possível salvar a senha. Tente novamente.", "error");
      botao.disabled = false;
      $("textoSalvar").textContent = "Salvar e entrar";
    } finally {
      $("novaSenha").value = "";
      $("confirmarSenha").value = "";
    }
  });

  $("sair").addEventListener("click", async () => {
    try { await Banco.sair(); } catch {}
    location.replace("login.html");
  });
})();
