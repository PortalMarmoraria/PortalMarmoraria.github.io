/**
 * Tela "Resumo do orçamento" (resumo.html?id=...): o documento do cliente.
 *
 * Os textos vêm de core/resumo.js (função pura, reaproveitável para gerar PDF
 * no futuro). Esta tela só desenha, troca as opções e imprime.
 * "Imprimir ou salvar PDF" usa a impressão do navegador; o CSS de impressão
 * (css/resumo.css) deixa só a folha, em A4.
 */
import { montarResumo } from "../core/resumo.js";
import { validarEmpresa, linhasCabecalho, cabecalhoIncompleto } from "../core/empresa.js";
import { formatarCnpj, formatarCep, UFS } from "../core/documentos.js";
import { obterCliente } from "../dados/supabase.js";
import { exigir } from "../ui/acesso.js";
import { pode } from "../core/permissoes.js";
import { criarRepositorioOrcamentos } from "../dados/orcamentos.js";
import { criarRepositorioEmpresas } from "../dados/empresas.js";
import { prepararDialogo } from "../ui/dialogo.js";
import { criarControleFormulario, comCarregamento } from "../ui/formulario.js";
import { avisar } from "../ui/aviso.js";
import { escapar, formatarDataHora } from "../ui/formatos.js";

const $ = (id) => document.getElementById(id);
const parametros = new URLSearchParams(location.search);
const estado = { orcamento: null, empresa: null, repos: null };
const CAMPOS_EMPRESA = ["nome", "razao_social", "cnpj", "telefone", "whatsapp", "email", "site", "endereco", "cidade", "uf", "cep", "texto_resumo"];

function mostrarErro(mensagem, { tentar = true } = {}) {
  $("erroGeral").innerHTML = `<p></p>${tentar ? '<button type="button" class="botao botao-secundario botao-pequeno">Tentar novamente</button>' : ""}`;
  $("erroGeral").querySelector("p").textContent = mensagem;
  $("erroGeral").querySelector("button")?.addEventListener("click", iniciar, { once: true });
  $("erroGeral").hidden = false;
  $("area").hidden = true;
}

async function iniciar() {
  $("erroGeral").hidden = true;
  const id = parametros.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    mostrarErro("Orçamento não informado. Abra o resumo a partir da tela do orçamento.", { tentar: false });
    return;
  }
  $("voltar").href = `orcamento-ver.html?id=${encodeURIComponent(id)}`;
  try {
    const cliente = await obterCliente();
    const usuario = exigir("verOrcamentos");
    if (!usuario) return;
    $("editarEmpresa").hidden = true;
    estado.repos = { orcamentos: criarRepositorioOrcamentos(cliente), empresas: criarRepositorioEmpresas(cliente) };
    estado.orcamento = await estado.repos.orcamentos.buscar(id);
    // Dados do cabeçalho: só administradores alteram (o banco confere de novo).
    if (estado.orcamento) $("editarEmpresa").hidden = !pode(usuario, "editarEmpresa", { empresa: estado.orcamento.empresa });
    if (!estado.orcamento) {
      mostrarErro("Orçamento não encontrado. Ele pode ter sido excluído ou ser de uma empresa que você não acessa.", { tentar: false });
      return;
    }
    estado.empresa = await estado.repos.empresas.buscar(estado.orcamento.empresa);
  } catch (erro) {
    mostrarErro(erro.message);
    return;
  }
  $("area").hidden = false;
  desenhar();
}

// ---------------------------------------------------------------------------
// Documento
// ---------------------------------------------------------------------------
const bloco = (rotulo, texto) => (texto ? `<section class="folha-bloco"><h3>${rotulo}</h3><p class="folha-texto">${escapar(texto)}</p></section>` : "");

function desenhar() {
  const r = montarResumo(estado.orcamento, { mostrarValores: $("mostrarValores").checked, mostrarCalculo: $("mostrarCalculo").checked });
  const e = estado.empresa;
  // O título vira o nome sugerido do arquivo ao "salvar como PDF".
  document.title = `${r.titulo} - ${r.cliente.nome}`;

  $("alertaStatus").hidden = !r.alerta;
  $("alertaStatus").innerHTML = r.alerta ? `<p>${escapar(r.alerta)} Confira antes de entregar ao cliente.</p>` : "";
  $("alertaEmpresa").hidden = !cabecalhoIncompleto(e);

  const itens = r.itens.map((p) => `
    <li class="folha-item">
      <div class="folha-item-topo">
        <h4><span class="folha-item-numero">${p.numero}.</span> ${escapar(p.nome)}${p.tipo && p.tipo !== p.nome ? ` <span class="folha-suave">· ${escapar(p.tipo)}</span>` : ""}</h4>
        ${p.valor ? `<span class="folha-valor">${p.valor}</span>` : ""}
      </div>
      <p class="folha-item-linha">${escapar(p.material)}</p>
      <p class="folha-item-linha">${[p.medidas, p.quantidadeTexto].filter(Boolean).map(escapar).join(" · ")}</p>
      ${p.extras.length ? `<p class="folha-item-linha">${p.extras.map(escapar).join(" · ")}</p>` : ""}
      ${p.observacoes ? `<p class="folha-item-linha folha-suave folha-texto">${escapar(p.observacoes)}</p>` : ""}
      ${p.calculo.length ? `<ul class="folha-calculo">${p.calculo.map((l) => `<li>${escapar(l)}</li>`).join("")}</ul>` : ""}
    </li>`).join("");

  const servicos = r.servicos.length ? `
    <section class="folha-bloco">
      <h3>Serviços do orçamento</h3>
      <ul class="folha-servicos">${r.servicos.map((s) => `
        <li><span>${escapar(s.nome)}${s.detalhe ? ` <span class="folha-suave">(${escapar(s.detalhe)})</span>` : ""}</span><span class="folha-valor">${s.valor}</span></li>`).join("")}
      </ul>
    </section>` : "";

  const cliente = [r.cliente.documento, r.cliente.contato, r.cliente.local].filter(Boolean).map(escapar).join("<br>");

  $("folha").innerHTML = `
    <h2 class="sr-only">${escapar(r.titulo)}</h2>
    <header class="folha-cabecalho">
      <div class="folha-empresa">
        <p class="folha-empresa-nome">${escapar(e?.nome ?? estado.orcamento.empresa)}</p>
        ${linhasCabecalho(e ?? {}).map((l) => `<p>${escapar(l)}</p>`).join("")}
      </div>
      <dl class="folha-identificacao">
        <div><dt>Orçamento</dt><dd class="folha-numero">${escapar(r.numero)}</dd></div>
        <div><dt>Data</dt><dd>${r.data ?? "—"}</dd></div>
        ${r.validade ? `<div><dt>Válido até</dt><dd>${r.validade}</dd></div>` : ""}
      </dl>
    </header>

    <section class="folha-bloco folha-cliente">
      <h3>Cliente</h3>
      <p class="folha-cliente-nome">${escapar(r.cliente.nome)}</p>
      ${cliente ? `<p class="folha-suave">${cliente}</p>` : ""}
      ${r.descricao ? `<p class="folha-descricao"><strong>Serviço:</strong> ${escapar(r.descricao)}</p>` : ""}
    </section>

    <section class="folha-bloco">
      <h3>Peças</h3>
      <ol class="folha-itens">${itens}</ol>
    </section>
    ${servicos}

    <section class="folha-bloco folha-totais-bloco">
      <h3 class="sr-only">Valores</h3>
      <dl class="folha-totais">${r.totais.map((t) => `<div${t.destaque ? ' class="folha-total"' : ""}><dt>${escapar(t.rotulo)}</dt><dd>${t.valor}</dd></div>`).join("")}</dl>
    </section>

    ${bloco("Condições de pagamento", r.condicoesPagamento)}
    ${bloco("Observações", r.observacoes)}
    ${e?.texto_resumo ? `<section class="folha-bloco"><p class="folha-texto folha-suave">${escapar(e.texto_resumo)}</p></section>` : ""}

    <footer class="folha-rodape">
      ${r.validade ? `<p>Proposta válida até ${r.validade}.</p>` : ""}
      <p>Emitido em ${formatarDataHora(new Date().toISOString())}.</p>
    </footer>`;
}

$("mostrarValores").addEventListener("change", desenhar);
$("mostrarCalculo").addEventListener("change", desenhar);
$("imprimir").addEventListener("click", () => window.print());

// ---------------------------------------------------------------------------
// Dados da empresa
// ---------------------------------------------------------------------------
const form = $("formEmpresa");
$("emp_uf").innerHTML = `<option value="">—</option>${UFS.map((uf) => `<option value="${uf}">${uf}</option>`).join("")}`;
const formulario = criarControleFormulario(form, CAMPOS_EMPRESA, { alertaId: "erroFormularioEmpresa", prefixoErro: "emp_" });
const dialogo = prepararDialogo($("dialogoEmpresa"));

$("editarEmpresa").addEventListener("click", () => {
  const e = estado.empresa;
  form.reset();
  formulario.limparErros();
  formulario.preencher({ ...e, cnpj: e.cnpj ? formatarCnpj(e.cnpj) : "", cep: e.cep ? formatarCep(e.cep) : "" });
  $("dialogoEmpresaSubtitulo").textContent = `Empresa ${e.codigo}. Aparecem no cabeçalho de todos os resumos desta empresa. Última alteração: ${formatarDataHora(e.atualizado_em)}.`;
  dialogo.abrir();
  formulario.campo("nome").focus();
});

form.addEventListener("submit", async (evento) => {
  evento.preventDefault();
  formulario.limparErros();
  const { valido, erros, empresa } = validarEmpresa(formulario.ler());
  if (!valido) {
    formulario.mostrarErros(erros);
    return;
  }
  try {
    await comCarregamento($("salvarEmpresa"), async () => {
      estado.empresa = await estado.repos.empresas.atualizar(estado.empresa.codigo, empresa, { atualizadoEm: estado.empresa.atualizado_em });
    });
    dialogo.fechar("salvo");
    desenhar();
    avisar("Dados da empresa salvos.");
  } catch (erro) {
    formulario.mostrarErroDados(erro);
  }
});

iniciar();
