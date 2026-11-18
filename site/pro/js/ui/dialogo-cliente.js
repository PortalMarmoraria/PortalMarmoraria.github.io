/**
 * Diálogo de cadastro/edição de cliente, REUTILIZÁVEL.
 * Monta o próprio HTML, então qualquer tela pode usá-lo:
 *   - a tela Clientes (Etapa 7);
 *   - a tela de orçamento, para "cadastrar novo cliente" sem sair dela (Etapa 9).
 *
 * Uso:
 *   const dialogo = criarDialogoCliente({ repo, empresa: () => "MS" });
 *   const salvo = await dialogo.abrir();          // novo  → cliente salvo ou null
 *   const salvo = await dialogo.abrir(cliente);   // editar
 */
import { validarCliente } from "../core/cliente.js";
import { formatarCep, formatarDocumento, tipoDocumento, UFS } from "../core/documentos.js";
import { consultarCep } from "../dados/cep.js";
import { prepararDialogo } from "./dialogo.js";
import { criarControleFormulario, comCarregamento } from "./formulario.js";
import { avisar } from "./aviso.js";
import { formatarDataHora } from "./formatos.js";

const CAMPOS = ["nome", "documento", "telefone", "whatsapp", "email", "cep", "endereco", "numero", "bairro", "cidade", "uf", "observacoes"];

const campo = (id, rotulo, { span = 2, obrigatorio = false, tipo = "text", modo, max, dica, ajuda, classe = "" } = {}) => `
  <div class="campo span-${span}">
    <label for="cli_${id}">${rotulo}${obrigatorio ? ' <span class="obrigatorio" aria-hidden="true">*</span>' : ""}</label>
    <input id="cli_${id}" name="${id}" type="${tipo}" class="entrada ${classe}" autocomplete="off"${obrigatorio ? " required" : ""}${modo ? ` inputmode="${modo}"` : ""}${max ? ` maxlength="${max}"` : ""}${dica ? ` placeholder="${dica}"` : ""}
      aria-describedby="${ajuda ? `cli_${id}Ajuda ` : ""}cli_${id}Erro">
    ${ajuda ? `<p class="campo-ajuda" id="cli_${id}Ajuda">${ajuda}</p>` : ""}
    <p class="campo-erro" id="cli_${id}Erro"></p>
  </div>`;

function montarHtml() {
  return `
  <dialog class="dialogo dialogo-largo" id="dialogoCliente" aria-labelledby="dialogoClienteTitulo">
    <form id="formCliente" novalidate>
      <header class="dialogo-cabecalho">
        <div>
          <h2 id="dialogoClienteTitulo">Novo cliente</h2>
          <p class="dialogo-subtitulo" id="dialogoClienteSubtitulo"></p>
        </div>
        <button type="button" class="botao botao-icone" data-fechar aria-label="Fechar">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>
        </button>
      </header>
      <div class="dialogo-corpo">
        <div class="alerta alerta-erro" id="erroFormularioCliente" role="alert" hidden></div>
        <fieldset class="grupo">
          <legend>Identificação</legend>
          <div class="grade-campos">
            ${campo("nome", "Nome ou razão social", { span: 4, obrigatorio: true, max: 200, dica: "João Silva" })}
            ${campo("documento", "CPF ou CNPJ", { span: 2, modo: "numeric", max: 18, classe: "entrada-mono", ajuda: "Opcional. Os dígitos verificadores são conferidos." })}
          </div>
        </fieldset>
        <fieldset class="grupo">
          <legend>Contato</legend>
          <div class="grade-campos">
            ${campo("telefone", "Telefone", { tipo: "tel", modo: "tel", max: 20, classe: "entrada-mono", dica: "(11) 3333-4444" })}
            ${campo("whatsapp", "WhatsApp", { tipo: "tel", modo: "tel", max: 20, classe: "entrada-mono", dica: "(11) 98765-4321" })}
            ${campo("email", "E-mail", { tipo: "email", modo: "email", max: 200, dica: "cliente@email.com" })}
          </div>
        </fieldset>
        <fieldset class="grupo">
          <legend>Endereço</legend>
          <div class="grade-campos">
            <div class="campo span-2">
              <label for="cli_cep">CEP</label>
              <div class="entrada-com-botao">
                <input id="cli_cep" name="cep" class="entrada entrada-mono" inputmode="numeric" maxlength="9" autocomplete="off" placeholder="00000-000" aria-describedby="cli_cepAjuda cli_cepErro">
                <button type="button" class="botao botao-secundario" id="buscarCep">Buscar</button>
              </div>
              <p class="campo-ajuda" id="cli_cepAjuda" aria-live="polite"></p>
              <p class="campo-erro" id="cli_cepErro"></p>
            </div>
            ${campo("endereco", "Endereço", { span: 4, max: 250, dica: "Rua, avenida…" })}
            ${campo("numero", "Número", { span: 1, max: 20 })}
            ${campo("bairro", "Bairro", { span: 2, max: 120 })}
            ${campo("cidade", "Cidade", { span: 2, max: 120 })}
            <div class="campo span-1">
              <label for="cli_uf">Estado</label>
              <select id="cli_uf" name="uf" class="entrada" aria-describedby="cli_ufErro">
                <option value="">—</option>
                ${UFS.map((uf) => `<option value="${uf}">${uf}</option>`).join("")}
              </select>
              <p class="campo-erro" id="cli_ufErro"></p>
            </div>
          </div>
        </fieldset>
        <fieldset class="grupo">
          <legend>Observações</legend>
          <div class="campo">
            <label for="cli_observacoes" class="sr-only">Observações</label>
            <textarea id="cli_observacoes" name="observacoes" class="entrada" rows="3" maxlength="2000" aria-describedby="cli_observacoesErro"></textarea>
            <p class="campo-erro" id="cli_observacoesErro"></p>
          </div>
        </fieldset>
        <dl class="metadados" id="metadadosCliente" hidden>
          <div><dt>Cadastrado em</dt><dd id="cliMetaCriado"></dd></div>
          <div><dt>Última alteração</dt><dd id="cliMetaAlterado"></dd></div>
          <div><dt>Orçamentos</dt><dd id="cliMetaOrcamentos"></dd></div>
        </dl>
      </div>
      <footer class="dialogo-rodape">
        <button type="button" class="botao botao-fantasma" data-fechar>Cancelar</button>
        <button type="submit" class="botao botao-primario" id="salvarCliente">Salvar cliente</button>
      </footer>
    </form>
  </dialog>`;
}

/**
 * @param {object} opcoes
 * @param {object} opcoes.repo               repositório de clientes
 * @param {() => string} opcoes.empresa      empresa atual
 * @param {typeof fetch} [opcoes.fetchCep]   permite trocar a consulta de CEP (testes)
 */
export function criarDialogoCliente({ repo, empresa, fetchCep }) {
  document.body.insertAdjacentHTML("beforeend", montarHtml());
  const $ = (id) => document.getElementById(id);
  const form = $("formCliente");
  const formulario = criarControleFormulario(form, CAMPOS, { alertaId: "erroFormularioCliente", prefixoErro: "cli_" });
  let editando = null;
  let resolver = null;
  let salvo = null;

  const controle = prepararDialogo($("dialogoCliente"), {
    aoFechar: () => {
      resolver?.(salvo);
      resolver = null;
    },
  });

  // Formatação ao sair dos campos
  formulario.campo("documento").addEventListener("blur", () => {
    const c = formulario.campo("documento");
    if (tipoDocumento(c.value)) c.value = formatarDocumento(c.value);
  });
  formulario.campo("cep").addEventListener("blur", () => {
    const c = formulario.campo("cep");
    c.value = formatarCep(c.value);
  });

  // Busca de CEP (ajuda opcional; não apaga o que o usuário já digitou)
  const ajudaCep = $("cli_cepAjuda");
  $("buscarCep").addEventListener("click", async () => {
    const botao = $("buscarCep");
    ajudaCep.textContent = "";
    const r = await comCarregamento(botao, () => consultarCep(formulario.campo("cep").value, fetchCep ? { fetchFn: fetchCep } : {}));
    if (!r.ok) {
      ajudaCep.textContent = {
        invalido: "Digite os 8 dígitos do CEP.",
        nao_encontrado: "CEP não encontrado. Preencha o endereço à mão.",
        indisponivel: "Não foi possível consultar o CEP agora. Preencha o endereço à mão.",
      }[r.motivo];
      return;
    }
    formulario.campo("cep").value = formatarCep(formulario.campo("cep").value);
    for (const nome of ["endereco", "bairro", "cidade", "uf"]) {
      if (r[nome] && !formulario.campo(nome).value.trim()) formulario.campo(nome).value = r[nome];
    }
    ajudaCep.textContent = "Endereço preenchido pelo CEP. Confira e informe o número.";
    formulario.campo("numero").focus();
  });

  form.addEventListener("submit", async (evento) => {
    evento.preventDefault();
    formulario.limparErros();
    const { valido, erros, cliente } = validarCliente(formulario.ler());
    if (!valido) {
      formulario.mostrarErros(erros);
      return;
    }
    try {
      await comCarregamento($("salvarCliente"), async () => {
        salvo = editando
          ? await repo.atualizar(editando.id, cliente, { atualizadoEm: editando.atualizado_em })
          : await repo.criar(empresa(), cliente);
      });
      avisar(`Cliente ${salvo.nome} ${editando ? "atualizado" : "cadastrado"}.`);
      controle.fechar("salvo");
    } catch (erro) {
      formulario.mostrarErroDados(erro);
    }
  });

  return {
    /** Abre o diálogo. Sem argumento: novo cliente. Devolve o cliente salvo ou null. */
    abrir(cliente = null, { nomeInicial = "" } = {}) {
      editando = cliente;
      salvo = null;
      form.reset();
      formulario.limparErros();
      ajudaCep.textContent = "";
      formulario.preencher(cliente
        ? { ...cliente, documento: cliente.documento ? formatarDocumento(cliente.documento) : "", cep: cliente.cep ? formatarCep(cliente.cep) : "" }
        : { nome: nomeInicial });
      $("dialogoClienteTitulo").textContent = cliente ? "Editar cliente" : "Novo cliente";
      $("dialogoClienteSubtitulo").textContent = cliente ? cliente.nome : `Empresa ${empresa()}`;
      $("salvarCliente").textContent = cliente ? "Salvar alterações" : "Cadastrar cliente";
      $("metadadosCliente").hidden = !cliente;
      if (cliente) {
        $("cliMetaCriado").textContent = formatarDataHora(cliente.criado_em);
        $("cliMetaAlterado").textContent = formatarDataHora(cliente.atualizado_em);
        $("cliMetaOrcamentos").textContent = String(cliente.totalOrcamentos ?? 0);
      }
      controle.abrir();
      formulario.campo("nome").focus();
      return new Promise((r) => { resolver = r; });
    },
  };
}


