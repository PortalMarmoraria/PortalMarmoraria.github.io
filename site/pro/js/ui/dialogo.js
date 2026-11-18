/**
 * Diálogos com o elemento nativo <dialog>.
 * O navegador já cuida de: foco preso dentro do diálogo, tecla Esc e fundo
 * escuro. Aqui acrescentamos: botões [data-fechar], clique fora para fechar,
 * devolução do foco a quem abriu e a confirmação reutilizável.
 */

export function prepararDialogo(dialogo, { aoFechar } = {}) {
  let origem = null;

  dialogo.addEventListener("click", (evento) => {
    if (evento.target.closest("[data-fechar]")) {
      evento.preventDefault();
      dialogo.close("cancelar");
    } else if (evento.target === dialogo) {
      // Clique no fundo (fora da caixa): fecha
      dialogo.close("cancelar");
    }
  });

  dialogo.addEventListener("close", () => {
    aoFechar?.(dialogo.returnValue);
    if (origem && document.contains(origem)) origem.focus();
    origem = null;
  });

  return {
    abrir() {
      origem = document.activeElement;
      dialogo.returnValue = "";
      dialogo.showModal();
    },
    fechar(valor = "") {
      dialogo.close(valor);
    },
  };
}

/**
 * Pergunta de confirmação. Retorna Promise<boolean>.
 * O foco começa em "Cancelar" para que um Enter acidental não confirme.
 */
export function confirmar({ titulo, mensagem, itens = [], confirmar: textoConfirmar = "Confirmar", perigo = false }) {
  return new Promise((resolver) => {
    const dialogo = document.createElement("dialog");
    dialogo.className = "dialogo dialogo-confirmacao";
    dialogo.setAttribute("aria-labelledby", "confirmacaoTitulo");
    dialogo.setAttribute("aria-describedby", "confirmacaoTexto");
    dialogo.innerHTML = `
      <div class="dialogo-corpo">
        <h2 id="confirmacaoTitulo"></h2>
        <p id="confirmacaoTexto"></p>
        ${itens.length ? '<ul class="dialogo-lista"></ul>' : ""}
      </div>
      <footer class="dialogo-rodape">
        <button type="button" class="botao botao-fantasma" data-resposta="nao">Cancelar</button>
        <button type="button" class="botao ${perigo ? "botao-perigo" : "botao-primario"}" data-resposta="sim"></button>
      </footer>`;
    dialogo.querySelector("h2").textContent = titulo;
    dialogo.querySelector("p").textContent = mensagem;
    // Lista opcional (ex.: preços que vão mudar). Sempre como texto, nunca HTML.
    const lista = dialogo.querySelector(".dialogo-lista");
    for (const item of itens) lista.append(Object.assign(document.createElement("li"), { textContent: item }));
    dialogo.querySelector('[data-resposta="sim"]').textContent = textoConfirmar;

    const origem = document.activeElement;
    let resposta = false;
    dialogo.addEventListener("click", (evento) => {
      const botao = evento.target.closest("[data-resposta]");
      if (botao) {
        resposta = botao.dataset.resposta === "sim";
        dialogo.close();
      } else if (evento.target === dialogo) {
        dialogo.close();
      }
    });
    dialogo.addEventListener("close", () => {
      dialogo.remove();
      if (origem && document.contains(origem)) origem.focus();
      resolver(resposta);
    });

    document.body.appendChild(dialogo);
    dialogo.showModal();
    dialogo.querySelector('[data-resposta="nao"]').focus();
  });
}
