"use strict";
// Os detalhes e a edição da conta ficam na tela "Usuários" (janela Editar usuário).
const idConta = new URLSearchParams(location.search).get("id");
location.replace(idConta ? `usuarios.html?editar=${encodeURIComponent(idConta)}` : "usuarios.html");
