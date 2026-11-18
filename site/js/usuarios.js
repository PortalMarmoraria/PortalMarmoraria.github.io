"use strict";
// Gerenciar usuários (modelo de níveis: suprema, admin, usuario).
//   Conta Suprema: cria contas, muda o nível, exclui; edita todas as contas.
//   Administrador: edita usuários comuns (nome, e-mail, situação, empresas, permissões, nova senha).
// Quem confere de verdade é o banco (portal_listar_contas, portal_salvar_acessos,
// portal_gerenciar_nivel) e a Edge Function portal-contas.

const EMPRESAS_CONTA = [["MS", "MS Marmoraria"], ["JD", "JD Marmoraria"]];
const COLUNAS = [["visualizar", "Visualizar"], ["criar", "Criar"], ["editar", "Editar"], ["excluir", "Excluir"], ["visualizar_custos", "Ver custos"]];
const CRUD = ["visualizar", "criar", "editar", "excluir"];
const MODULOS = [
  {id: "documentos", nome: "Documentos", dica: "Contratos, recibos e orçamentos em PDF", acoes: CRUD},
  {id: "orcamentos", nome: "Orçamentos por peças", dica: "Visualizar: todos os da empresa", acoes: CRUD},
  {id: "relatorios", nome: "Painel de orçamentos", dica: "Valores e aprovação", acoes: ["visualizar"]},
  {id: "clientes", nome: "Clientes", acoes: CRUD},
  {id: "produtos", nome: "Produtos", dica: "Ver custos: custo, markup e margem", acoes: [...CRUD, "visualizar_custos"]},
  {id: "acabamentos", nome: "Acabamentos", acoes: CRUD},
  {id: "servicos", nome: "Serviços", acoes: CRUD},
  {id: "fornecedores", nome: "Fornecedores", acoes: CRUD},
  {id: "precos", nome: "Preços de compra", dica: "Preços dos fornecedores e histórico (mostram custos)", acoes: CRUD},
];
const NOMES_NIVEL = {suprema: "Conta Suprema", admin: "Administrador", usuario: "Usuário"};

const $ = id => document.getElementById(id);
const statusPagina = $("status");
const dialogo = $("dialogoConta");
let contas = [], edicao = null, ocupado = false;

// ---------------------------------------------------------------- lista
function avisar(texto) { statusPagina.textContent = texto; }

async function carregar() {
  const {data, error} = await Banco.iniciar().rpc("portal_listar_contas");
  if (error) throw new Error("Não foi possível carregar as contas. Atualize a página.");
  contas = data || [];
  desenhar();
}

function desenhar() {
  const busca = ($("buscarUsuarios").value || "").trim().toLocaleLowerCase("pt-BR");
  const nivel = $("filtrarNivel").value;
  const visiveis = contas.filter(c => (!nivel || c.nivel_acesso === nivel)
    && (!busca || `${c.nome} ${c.email || ""}`.toLocaleLowerCase("pt-BR").includes(busca)));
  const corpo = $("usuarios");
  corpo.replaceChildren();
  for (const conta of visiveis) corpo.append(linha(conta));
  if (!visiveis.length) {
    const tr = document.createElement("tr"); tr.className = "table-empty";
    const td = document.createElement("td"); td.colSpan = 6;
    const box = document.createElement("div"); box.className = "empty-state";
    const forte = document.createElement("strong"); forte.textContent = contas.length ? "Nenhuma conta encontrada" : "Nenhuma conta";
    const p = document.createElement("p"); p.textContent = contas.length ? "Ajuste a busca ou o filtro." : "As contas criadas aparecem aqui.";
    box.append(forte, p); td.append(box); tr.append(td); corpo.append(tr);
  }
  $("countBadge").textContent = String(contas.length);
  $("filteredLabel").textContent = visiveis.length === 1 ? "1 conta" : `${visiveis.length} contas`;
}

function linha(conta) {
  const tr = document.createElement("tr");
  tr.dataset.id = conta.id;
  const celula = (rotulo, classe = "") => { const td = document.createElement("td"); td.dataset.label = rotulo; if (classe) td.className = classe; tr.append(td); return td; };
  const pessoa = document.createElement("span"); pessoa.className = "person";
  const avatar = document.createElement("span"); avatar.className = "avatar is-sm"; avatar.setAttribute("aria-hidden", "true");
  avatar.textContent = (conta.nome || "U").trim().slice(0, 1).toUpperCase();
  const nome = document.createElement("span"); nome.textContent = conta.nome || "Usuário";
  pessoa.append(avatar, nome); celula("Nome").append(pessoa);
  celula("E-mail", "muted").textContent = conta.email || "—";
  const papel = document.createElement("span");
  papel.className = "role-badge" + (conta.nivel_acesso === "usuario" ? "" : " is-principal");
  papel.textContent = NOMES_NIVEL[conta.nivel_acesso] || "Sem nível";
  celula("Nível").append(papel);
  const celEmp = celula("Empresas");
  if (conta.nivel_acesso !== "usuario") { celEmp.textContent = "Todas"; celEmp.classList.add("muted"); }
  else if ((conta.empresas || []).length) {
    const chips = document.createElement("span"); chips.className = "chips";
    for (const e of conta.empresas) { const c = document.createElement("span"); c.className = `company-badge ${e.toLowerCase()}`; c.textContent = e; chips.append(c); }
    celEmp.append(chips);
  } else { celEmp.textContent = "Sem empresa"; celEmp.classList.add("muted"); }
  const sit = celula("Situação");
  const pill = document.createElement("span"); pill.className = "state-pill " + (conta.ativo ? "is-active" : "is-inactive");
  pill.textContent = conta.ativo ? "Ativa" : "Inativa"; sit.append(pill);
  if (conta.trocar_senha) { const t = document.createElement("span"); t.className = "tag-temp"; t.textContent = "Senha temporária"; sit.append(t); }

  const acoesTd = celula("Ações", "row-actions-cell");
  const acoes = document.createElement("div"); acoes.className = "row-actions"; acoesTd.append(acoes);
  const botao = (texto, rotulo, aoClicar, classe = "btn btn-sm") => {
    const b = document.createElement("button"); b.type = "button"; b.className = classe; b.textContent = texto;
    b.setAttribute("aria-label", rotulo); b.addEventListener("click", aoClicar); acoes.append(b); return b;
  };
  const propria = conta.id === Banco.usuario?.id;
  botao("Editar", `Editar ${conta.nome}`, () => abrirEdicao(conta));
  if (conta.nivel_acesso !== "suprema" && !propria) botao("Nova senha", `Gerar nova senha temporária para ${conta.nome}`, () => novaSenha(conta));
  if (Banco.ehSuprema() && conta.nivel_acesso !== "suprema" && !propria) {
    botao("Excluir", `Excluir a conta de ${conta.nome}`, () => excluir(conta), "btn btn-sm btn-danger");
  }
  return tr;
}

// ---------------------------------------------------------------- editor de acessos
function permissoesMarcadas() {
  const lista = [];
  for (const card of $("editorAcessos").querySelectorAll(".acesso-empresa")) {
    if (!card.querySelector(".acesso-liberar input").checked) continue;
    for (const caixa of card.querySelectorAll(".acesso-grade input:checked")) {
      lista.push({empresa: card.dataset.empresa, modulo: caixa.dataset.modulo, acao: caixa.dataset.acao});
    }
  }
  return lista;
}
function empresasMarcadas() {
  return [...$("editorAcessos").querySelectorAll(".acesso-empresa")]
    .filter(card => card.querySelector(".acesso-liberar input").checked).map(card => card.dataset.empresa);
}

function montarEditor(empresas, permissoes) {
  const area = $("editorAcessos");
  area.replaceChildren();
  for (const [codigo, nomeEmpresa] of EMPRESAS_CONTA) {
    const card = document.createElement("article");
    card.className = `acesso-empresa is-${codigo.toLowerCase()}`;
    card.dataset.empresa = codigo;
    const topo = document.createElement("div"); topo.className = "acesso-topo";
    const liberar = document.createElement("label"); liberar.className = "acesso-liberar";
    const caixa = document.createElement("input"); caixa.type = "checkbox"; caixa.checked = empresas.includes(codigo);
    caixa.setAttribute("aria-controls", `grade${codigo}`);
    const selo = document.createElement("span"); selo.className = `company-badge ${codigo.toLowerCase()}`; selo.textContent = codigo;
    liberar.append(caixa, selo, document.createTextNode(nomeEmpresa));
    const direita = document.createElement("div"); direita.className = "acesso-atalhos";
    const resumo = document.createElement("span"); resumo.className = "acesso-resumo";
    const atalho = (texto, marcar) => {
      const b = document.createElement("button"); b.type = "button"; b.className = "btn btn-sm btn-ghost"; b.textContent = texto;
      b.setAttribute("aria-label", `${texto} em ${nomeEmpresa}`);
      b.addEventListener("click", () => { card.querySelectorAll(".acesso-grade input").forEach(i => { i.checked = marcar(i); }); atualizarCard(); });
      direita.append(b);
    };
    atalho("Tudo", () => true);
    atalho("Só visualizar", i => i.dataset.acao === "visualizar");
    atalho("Nenhuma", () => false);
    direita.prepend(resumo);
    topo.append(liberar, direita);

    const grade = document.createElement("table"); grade.className = "acesso-grade"; grade.id = `grade${codigo}`;
    const cap = document.createElement("caption"); cap.className = "sr-only"; cap.textContent = `Permissões em ${nomeEmpresa}`; grade.append(cap);
    const thead = document.createElement("thead"); const trh = document.createElement("tr");
    const th0 = document.createElement("th"); th0.scope = "col"; th0.textContent = "Módulo"; trh.append(th0);
    for (const [, rotulo] of COLUNAS) { const th = document.createElement("th"); th.scope = "col"; th.textContent = rotulo; trh.append(th); }
    thead.append(trh); grade.append(thead);
    const tbody = document.createElement("tbody");
    for (const m of MODULOS) {
      const tr = document.createElement("tr");
      const th = document.createElement("th"); th.scope = "row"; th.textContent = m.nome;
      if (m.dica) { const s = document.createElement("small"); s.textContent = m.dica; th.append(s); }
      tr.append(th);
      for (const [acao, rotulo] of COLUNAS) {
        const td = document.createElement("td");
        if (!m.acoes.includes(acao)) { td.className = "na"; td.textContent = "—"; td.setAttribute("aria-hidden", "true"); tr.append(td); continue; }
        const lab = document.createElement("label");
        const c = document.createElement("input"); c.type = "checkbox";
        c.dataset.modulo = m.id; c.dataset.acao = acao;
        c.checked = permissoes.some(p => p.empresa === codigo && p.modulo === m.id && p.acao === acao && p.permitido !== false);
        c.setAttribute("aria-label", `${m.nome}: ${rotulo} (${codigo})`);
        const r = document.createElement("span"); r.className = "rotulo-celula"; r.textContent = rotulo;
        lab.append(c, r); td.append(lab); tr.append(td);
      }
      tbody.append(tr);
    }
    grade.append(tbody);
    card.append(topo, grade);
    area.append(card);

    function atualizarCard() {
      const liberada = caixa.checked;
      grade.hidden = !liberada;
      direita.querySelectorAll("button").forEach(b => { b.hidden = !liberada; });
      const n = grade.querySelectorAll("input:checked").length;
      resumo.textContent = liberada ? (n === 1 ? "1 permissão" : `${n} permissões`) : "Sem acesso";
    }
    caixa.addEventListener("change", atualizarCard);
    grade.addEventListener("change", atualizarCard);
    atualizarCard();
  }
}

function mostrarAcessosPorNivel() {
  const nivel = edicao?.conta?.nivel_acesso === "suprema" ? "suprema" : $("contaNivel").value;
  const total = nivel !== "usuario";
  $("editorAcessos").hidden = total;
  $("textoAcessos").hidden = total;
  $("aviso-total").hidden = !total;
  $("aviso-total").textContent = nivel === "suprema"
    ? "A Conta Suprema tem acesso total às duas empresas e não pode ser alterada."
    : "Administradores têm acesso total às duas empresas e gerenciam os usuários comuns.";
}
$("contaNivel").addEventListener("change", mostrarAcessosPorNivel);

// ---------------------------------------------------------------- abrir criação / edição
function prepararDialogo({titulo, subtitulo, botao}) {
  $("tituloConta").textContent = titulo;
  $("subtituloConta").textContent = subtitulo;
  $("salvarConta").textContent = botao;
  $("msgConta").textContent = "";
  $("avisoConta").textContent = "";
}

function abrirCriacao() {
  if (ocupado || !Banco.ehSuprema()) return;
  edicao = {nova: true};
  prepararDialogo({titulo: "Novo usuário", subtitulo: "Uma senha temporária será gerada. No primeiro acesso, a pessoa cria a própria senha.", botao: "Criar usuário"});
  $("contaNome").value = ""; $("contaEmail").value = "";
  $("contaNome").disabled = false; $("contaEmail").disabled = false;
  $("campoNivel").hidden = false; $("contaNivel").disabled = false; $("contaNivel").value = "usuario";
  $("campoAtivo").hidden = true;
  montarEditor([], []);
  mostrarAcessosPorNivel();
  dialogo.showModal();
  $("contaNome").focus();
}

async function abrirEdicao(conta) {
  if (ocupado) return;
  edicao = {conta};
  const suprema = conta.nivel_acesso === "suprema";
  prepararDialogo({titulo: "Editar usuário", subtitulo: `${NOMES_NIVEL[conta.nivel_acesso] || ""}${conta.trocar_senha ? " · aguardando a pessoa criar a senha" : ""}`, botao: "Salvar alterações"});
  $("contaNome").value = conta.nome || ""; $("contaEmail").value = conta.email || "";
  $("contaNome").disabled = suprema;
  $("contaEmail").disabled = suprema && conta.id !== Banco.usuario?.id;
  $("campoNivel").hidden = suprema || !Banco.ehSuprema();
  $("contaNivel").value = conta.nivel_acesso === "admin" ? "admin" : "usuario";
  $("campoAtivo").hidden = suprema;
  $("contaAtiva").checked = Boolean(conta.ativo);
  $("avisoConta").textContent = suprema ? "Na Conta Suprema só o e-mail de acesso pode ser alterado, e só por ela mesma." : "A mudança de e-mail vale imediatamente para o login.";
  let permissoes = [];
  if (conta.nivel_acesso === "usuario") {
    const {data, error} = await Banco.iniciar().rpc("portal_listar_permissoes_usuario", {p_usuario_id: conta.id});
    if (error) { avisar("Não foi possível carregar as permissões desta conta."); return; }
    permissoes = data || [];
  }
  montarEditor(conta.nivel_acesso === "usuario" ? conta.empresas || [] : [], permissoes);
  mostrarAcessosPorNivel();
  dialogo.showModal();
  $("contaNome").focus();
}

// ---------------------------------------------------------------- salvar
function erroBanco(error, padrao) {
  const texto = error?.message || "";
  if (/Conta Suprema/i.test(texto)) return "A Conta Suprema não pode ser alterada.";
  if (/administrador|administrativo/i.test(texto)) return "Sua conta não pode alterar esta conta.";
  return padrao;
}

$("formConta").addEventListener("submit", async evento => {
  evento.preventDefault();
  if (ocupado || !edicao) return;
  const msg = $("msgConta");
  const nome = $("contaNome").value.trim();
  const email = $("contaEmail").value.trim().toLowerCase();
  if (!nome) { msg.textContent = "Informe o nome."; $("contaNome").focus(); return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = "Informe um e-mail válido."; $("contaEmail").focus(); return; }
  const nivel = $("contaNivel").value;
  const empresas = empresasMarcadas();
  const permissoes = permissoesMarcadas();
  if (nivel === "usuario" && !empresas.length && (edicao.nova || edicao.conta.nivel_acesso !== "suprema")) {
    msg.textContent = "Libere pelo menos uma empresa para o usuário."; return;
  }
  bloquear(true);
  msg.dataset.tone = "loading"; msg.textContent = "Salvando…";
  try {
    if (edicao.nova) {
      const r = await GestaoUsuarios.chamar({acao: "criar", nome, email, nivel, empresas, permissoes});
      dialogo.close();
      await carregar().catch(() => {});
      mostrarSenha(nome, r.senhaTemporaria, "Conta criada.");
      avisar(`Conta de ${nome} criada.`);
      return;
    }
    const conta = edicao.conta;
    let emailAlterado = false;
    if (email !== (conta.email || "").toLowerCase()) {
      const r = await GestaoUsuarios.chamar({acao: "alterar_email", id: conta.id, email});
      emailAlterado = r.alterado && r.propriaConta;
    }
    if (conta.nivel_acesso !== "suprema") {
      if (Banco.ehSuprema() && nivel !== conta.nivel_acesso) {
        const {error} = await Banco.iniciar().rpc("portal_gerenciar_nivel", {p_usuario_id: conta.id, p_novo_nivel: nivel});
        if (error) throw new Error(erroBanco(error, "Não foi possível mudar o nível."));
      }
      const dados = {nome, ativo: $("contaAtiva").checked};
      if (nivel === "usuario") Object.assign(dados, {empresas, permissoes});
      const {error} = await Banco.iniciar().rpc("portal_salvar_acessos", {p_usuario_id: conta.id, p_dados: dados});
      if (error) throw new Error(erroBanco(error, "Não foi possível salvar as permissões."));
    }
    dialogo.close();
    avisar("Alterações salvas.");
    if (emailAlterado) { avisar("Seu e-mail mudou. Entre novamente com o novo endereço."); await Banco.sair(); location.replace("login.html"); return; }
    await carregar();
  } catch (erro) {
    msg.dataset.tone = ""; msg.textContent = erro.message || "Não foi possível salvar.";
  } finally {
    bloquear(false);
  }
});

function bloquear(valor) {
  ocupado = valor;
  $("formConta").inert = valor;
  $("gestao").inert = valor;
}

// ---------------------------------------------------------------- senha temporária e exclusão
function mostrarSenha(nome, senha, prefixo) {
  $("textoSenhaTemp").textContent = `${prefixo} Entregue esta senha a ${nome}. Ela vale para o primeiro acesso.`;
  $("senhaTemp").textContent = senha;
  $("msgSenha").textContent = "";
  $("dialogoSenha").showModal();
}
$("copiarSenha").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("senhaTemp").textContent); $("msgSenha").textContent = "Senha copiada."; }
  catch { $("msgSenha").textContent = "Não foi possível copiar. Selecione e copie a senha."; }
});
$("fecharSenha").addEventListener("click", () => { $("senhaTemp").textContent = ""; $("dialogoSenha").close(); });
$("dialogoSenha").addEventListener("cancel", e => e.preventDefault()); // fecha só pelo botão

async function novaSenha(conta) {
  if (ocupado) return;
  if (!(await UI.confirmar({titulo: "Gerar nova senha?", mensagem: `${conta.nome} vai precisar entrar com a nova senha temporária e criar outra senha. A senha atual deixa de valer.`, confirmar: "Gerar senha"}))) return;
  bloquear(true); avisar("Gerando senha…");
  try {
    const r = await GestaoUsuarios.chamar({acao: "nova_senha", id: conta.id});
    await carregar().catch(() => {});
    avisar("");
    mostrarSenha(conta.nome, r.senhaTemporaria, "Nova senha gerada.");
  } catch (erro) { avisar(erro.message); }
  finally { bloquear(false); }
}

async function excluir(conta) {
  if (ocupado) return;
  if (!(await UI.confirmar({titulo: "Excluir conta?", mensagem: `Excluir definitivamente a conta de ${conta.nome} (${conta.email})? Os documentos dela continuam salvos. Esta ação não pode ser desfeita.`, confirmar: "Excluir conta", perigo: true}))) return;
  bloquear(true); avisar("Excluindo conta…");
  try {
    await GestaoUsuarios.chamar({acao: "excluir", id: conta.id, confirmacao: conta.id});
    avisar("Conta excluída. Os documentos foram preservados.");
    await carregar();
  } catch (erro) { avisar(erro.message); }
  finally { bloquear(false); }
}

// ---------------------------------------------------------------- início
dialogo.addEventListener("cancel", e => { if (ocupado) e.preventDefault(); });
dialogo.querySelectorAll("[data-fechar]").forEach(b => b.addEventListener("click", () => { if (!ocupado) dialogo.close(); }));
$("novoUsuario").addEventListener("click", abrirCriacao);
$("buscarUsuarios").addEventListener("input", desenhar);
$("filtrarNivel").addEventListener("change", desenhar);
$("atualizar").addEventListener("click", async () => {
  if (ocupado) return;
  avisar("Atualizando…");
  try { await carregar(); avisar(""); } catch (erro) { avisar(erro.message); }
});

(async () => {
  try {
    await Banco.sessao();
    if (!Banco.ehAdmin()) throw new Error("Esta página é exclusiva da Conta Suprema e dos administradores.");
    $("novoUsuario").hidden = !Banco.ehSuprema();
    $("gestao").hidden = false;
    avisar("Carregando contas…");
    await carregar();
    avisar("");
    const alvo = new URLSearchParams(location.search).get("editar");
    const conta = alvo && contas.find(c => c.id === alvo);
    if (conta) abrirEdicao(conta);
  } catch (erro) { avisar(erro.message); }
})();
