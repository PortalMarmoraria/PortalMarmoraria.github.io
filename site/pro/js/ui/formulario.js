/**
 * Ajuda comum aos formulários de cadastro:
 * ler os campos, preencher, mostrar e limpar erros de validação.
 *
 * Convenção do HTML: para cada campo "x" existe <p id="xErro" class="campo-erro">
 * e o campo tem aria-describedby apontando para ele.
 * Com `prefixoErro: "cli_"`, o id passa a ser "cli_xErro" (evita colisão quando
 * dois formulários estão na mesma página).
 */
export function criarControleFormulario(form, campos, { alertaId, prefixoErro = "" } = {}) {
  const idErro = (n) => `${prefixoErro}${n}Erro`;
  const campo = (nome) => form.elements[nome];
  const alerta = alertaId ? document.getElementById(alertaId) : null;

  return {
    campo,

    ler() {
      return Object.fromEntries(campos.map((n) => [n, campo(n).value]));
    },

    preencher(valores) {
      for (const n of campos) campo(n).value = valores?.[n] ?? "";
    },

    limparErros() {
      if (alerta) alerta.hidden = true;
      for (const n of campos) {
        campo(n).removeAttribute("aria-invalid");
        const erro = document.getElementById(idErro(n));
        if (erro) erro.textContent = "";
      }
    },

    /** Mostra as mensagens nos campos e coloca o foco no primeiro com erro. */
    mostrarErros(erros) {
      for (const [n, mensagem] of Object.entries(erros)) {
        campo(n)?.setAttribute("aria-invalid", "true");
        const alvo = document.getElementById(idErro(n));
        if (alvo) alvo.textContent = mensagem;
      }
      const primeiro = campos.find((n) => erros[n]);
      if (primeiro) campo(primeiro).focus();
    },

    /** Erro que não é de um campo específico (conexão, conflito...). */
    mostrarAlerta(mensagem) {
      if (!alerta) return;
      alerta.textContent = mensagem;
      alerta.hidden = false;
      alerta.scrollIntoView({ block: "nearest" });
    },

    /** Mostra o erro no campo, se ele tiver um; senão, no alerta. */
    mostrarErroDados(erro) {
      if (erro.campo && campos.includes(erro.campo)) this.mostrarErros({ [erro.campo]: erro.message });
      else this.mostrarAlerta(erro.message);
    },
  };
}

/** Estado "salvando" no botão de envio. */
export async function comCarregamento(botao, tarefa) {
  botao.disabled = true;
  botao.classList.add("carregando");
  try {
    return await tarefa();
  } finally {
    botao.disabled = false;
    botao.classList.remove("carregando");
  }
}
