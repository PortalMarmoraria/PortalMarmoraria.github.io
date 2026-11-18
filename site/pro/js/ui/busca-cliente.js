/**
 * Campo de busca de cliente com sugestões (padrão "combobox" acessível).
 * Teclado: ↓/↑ percorrem as opções, Enter escolhe, Esc fecha.
 * A última opção é sempre "Cadastrar novo cliente".
 *
 * Uso:
 *   criarBuscaCliente({ entrada, lista, pesquisar: (termo) => Promise<cliente[]>,
 *                       aoEscolher: (cliente) => {}, aoCadastrar: (termo) => {} })
 */
import { formatarDocumento } from "../core/documentos.js";
import { escapar } from "./formatos.js";

export function criarBuscaCliente({ entrada, lista, pesquisar, aoEscolher, aoCadastrar, podeCadastrar = () => true }) {
  let opcoes = [];        // [{ tipo: "cliente"|"novo", cliente? }]
  let ativa = -1;
  let requisicao = 0;
  let temporizador;

  entrada.setAttribute("role", "combobox");
  entrada.setAttribute("aria-autocomplete", "list");
  entrada.setAttribute("aria-expanded", "false");
  entrada.setAttribute("aria-controls", lista.id);
  lista.setAttribute("role", "listbox");

  function fechar() {
    lista.hidden = true;
    entrada.setAttribute("aria-expanded", "false");
    entrada.removeAttribute("aria-activedescendant");
    ativa = -1;
  }

  function marcar(indice) {
    ativa = indice;
    lista.querySelectorAll("[role=option]").forEach((li, i) => li.setAttribute("aria-selected", String(i === indice)));
    const atual = lista.querySelector(`[data-indice="${indice}"]`);
    if (atual) {
      entrada.setAttribute("aria-activedescendant", atual.id);
      atual.scrollIntoView({ block: "nearest" });
    }
  }

  function desenhar(clientes, termo, carregando = false) {
    // "Cadastrar novo cliente" só para quem pode criar clientes nesta empresa.
    opcoes = [...clientes.map((c) => ({ tipo: "cliente", cliente: c })), ...(podeCadastrar() ? [{ tipo: "novo" }] : [])];
    const linha = (o, i) => {
      if (o.tipo === "novo") {
        return `<li role="option" id="${lista.id}-novo" data-indice="${i}" class="opcao-novo" aria-selected="false">
          <strong>+ Cadastrar novo cliente</strong>${termo ? ` <span class="muted">"${escapar(termo)}"</span>` : ""}</li>`;
      }
      const c = o.cliente;
      const detalhes = [c.documento ? formatarDocumento(c.documento) : null, [c.cidade, c.uf].filter(Boolean).join("/") || null, c.whatsapp || c.telefone]
        .filter(Boolean).map(escapar).join(" · ");
      return `<li role="option" id="${lista.id}-${i}" data-indice="${i}" aria-selected="false">
        <strong>${escapar(c.nome)}</strong>${detalhes ? `<span>${detalhes}</span>` : ""}</li>`;
    };
    lista.innerHTML = (carregando ? `<li class="opcao-info" aria-hidden="true">Pesquisando…</li>` : "")
      + (!carregando && !clientes.length && termo ? `<li class="opcao-info" aria-hidden="true">Nenhum cliente encontrado.</li>` : "")
      + opcoes.map(linha).join("");
    lista.hidden = false;
    entrada.setAttribute("aria-expanded", "true");
    if (opcoes.length) marcar(clientes.length ? 0 : opcoes.length - 1);
  }

  async function buscar() {
    const termo = entrada.value.trim();
    const numero = ++requisicao;
    try {
      const clientes = await pesquisar(termo);
      if (numero === requisicao && document.activeElement === entrada) desenhar(clientes, termo);
    } catch {
      if (numero === requisicao) desenhar([], termo);
    }
  }

  function escolher(indice) {
    const o = opcoes[indice];
    if (!o) return;
    fechar();
    if (o.tipo === "novo") aoCadastrar(entrada.value.trim());
    else aoEscolher(o.cliente);
  }

  entrada.addEventListener("input", () => {
    clearTimeout(temporizador);
    temporizador = setTimeout(buscar, 250);
  });
  entrada.addEventListener("focus", () => buscar());
  entrada.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (lista.hidden) { buscar(); return; }
      const passo = e.key === "ArrowDown" ? 1 : -1;
      marcar((ativa + passo + opcoes.length) % opcoes.length);
    } else if (e.key === "Enter") {
      if (!lista.hidden && ativa >= 0) {
        e.preventDefault();
        escolher(ativa);
      }
    } else if (e.key === "Escape" && !lista.hidden) {
      e.preventDefault();
      e.stopPropagation();
      fechar();
    }
  });
  entrada.addEventListener("blur", () => setTimeout(fechar, 150));
  // mousedown em vez de click: escolhe antes de o campo perder o foco
  lista.addEventListener("mousedown", (e) => {
    const li = e.target.closest("[data-indice]");
    if (!li) return;
    e.preventDefault();
    escolher(Number(li.dataset.indice));
  });

  return { fechar };
}
