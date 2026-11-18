"use strict";
const Banco = {
  cliente: null,
  usuario: null,
  perfil: null,
  // Modelo de níveis (public.portal_usuarios.nivel_acesso). As MESMAS regras estão
  // no banco (public.portal_tem_permissao e sql/10-modelo_b.sql): a tela só usa
  // estas funções para não mostrar o que o banco recusaria.
  nomesNiveis: {suprema:"Conta Suprema",admin:"Administrador",usuario:"Usuário"},
  EMPRESAS: ["MS","JD"],
  nomePerfil() {return this.nomesNiveis[this.perfil?.nivel] || "Sem acesso";},
  /** Permissão de um módulo numa empresa (suprema e admin: tudo). */
  pode(empresa, modulo, acao) {
    const p=this.perfil;
    if(!p?.ativo || p.trocar_senha || !this.EMPRESAS.includes(empresa))return false;
    if(["suprema","admin"].includes(p.nivel))return true;
    return p.nivel==="usuario" && p.empresas.includes(empresa) && p.permissoes.includes(`${empresa}:${modulo}.${acao}`);
  },
  /** Em alguma das empresas da conta. */
  podeEmAlguma(modulo, acao) {return this.EMPRESAS.some(e=>this.pode(e,modulo,acao));},
  ehAdmin() {return ["suprema","admin"].includes(this.perfil?.nivel) && this.perfil.ativo && !this.perfil.trocar_senha;},
  ehSuprema() {return this.perfil?.nivel==="suprema" && this.perfil.ativo && !this.perfil.trocar_senha;},
  /** Documentos (contrato, recibo, orçamento em PDF): módulo "documentos". */
  permite(acao, doc) {
    if(!["contrato","recibo","orcamento"].includes(doc?.tipo))return false;
    if(acao==="ler")return this.pode(doc.empresa,"documentos","visualizar")
      || (Boolean(doc.criado_por) && doc.criado_por===this.usuario?.id && this.perfil?.empresas.includes(doc.empresa) && !this.perfil.trocar_senha);
    if(["criar","editar","excluir"].includes(acao))return this.pode(doc.empresa,"documentos",acao);
    return false;
  },
  iniciar() {
    const config = window.PORTAL_CONFIG || {};
    if (!config.supabaseUrl || !config.supabaseKey) {
      throw new Error("Configure a URL e a chave pública do Supabase em site/js/config.js.");
    }
    if (!window.supabase) throw new Error("Não foi possível carregar o serviço de login. Verifique sua conexão.");
    if (!this.cliente) this.cliente = window.supabase.createClient(config.supabaseUrl, config.supabaseKey, {
      auth: {storage: window.sessionStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false}
    });
    return this.cliente;
  },
  async sessao() {
    const cliente = this.iniciar();
    const {data, error} = await cliente.auth.getUser();
    if (error || !data.user) throw new Error("Entre na sua conta para acessar os documentos.");
    const conta = await cliente.from("portal_usuarios").select("*").eq("id", data.user.id).single();
    if (conta.error || !conta.data?.ativo) throw new Error("Sua conta não está autorizada. Entre em contato com o administrador.");
    const c = conta.data;
    const nivel = c.nivel_acesso || (c.perfil === "admin" ? "admin" : "usuario");
    let empresas = [...this.EMPRESAS], permissoes = [];
    if (nivel === "usuario") {
      const [e, p] = await Promise.all([
        cliente.from("portal_usuario_empresas").select("empresa").eq("usuario_id", data.user.id),
        cliente.from("portal_usuario_permissoes").select("empresa,modulo,acao").eq("usuario_id", data.user.id).eq("permitido", true),
      ]);
      if (e.error || p.error) throw new Error("Não foi possível carregar as permissões da conta. Tente novamente.");
      empresas = this.EMPRESAS.filter(x => e.data.some(l => l.empresa === x));
      permissoes = p.data.map(l => `${l.empresa}:${l.modulo}.${l.acao}`);
    }
    this.usuario = data.user;
    this.perfil = {...c, nivel, empresas, permissoes, trocar_senha: c.trocar_senha === true};
    if (this.perfil.trocar_senha) {
      const erro = new Error("Defina a sua senha para continuar.");
      erro.codigo = "trocar_senha";
      throw erro;
    }
    return this.perfil;
  },
  async entrar(email, senha) {
    const {error} = await this.iniciar().auth.signInWithPassword({email, password: senha});
    if (error) throw new Error("Não foi possível entrar. Confira seu e-mail e sua senha.");
    try {return await this.sessao();} catch (erro) {
      // Senha temporária: a sessão continua, para a pessoa definir a própria senha.
      if (erro.codigo !== "trocar_senha") await this.cliente.auth.signOut();
      throw erro;
    }
  },
  async sair() {
    if (this.cliente) {
      const {error} = await this.cliente.auth.signOut();
      if (error) throw new Error("Não foi possível sair. Tente novamente.");
    }
    this.usuario = null; this.perfil = null;
  },
  async obter(id) {
    const {data, error} = await this.iniciar().from("documentos").select("*").eq("id", id).single();
    if (error) throw new Error("Documento não encontrado ou acesso não autorizado.");
    return data;
  },
  async listar(filtros, pagina = 0) {
    let consulta = this.iniciar().from("documentos")
      .select("id,empresa,tipo,cliente_nome,valor,data_documento,criado_em,versao,criado_por", {count: "exact"})
      .order("criado_em", {ascending: false}).order("id");
    if (filtros.nome) consulta = consulta.ilike("cliente_nome", "%" + filtros.nome.replace(/[%_\\]/g, "\\$&") + "%");
    if (filtros.empresa) consulta = consulta.eq("empresa", filtros.empresa);
    if (filtros.tipo) consulta = consulta.eq("tipo", filtros.tipo);
    if (filtros.inicio) consulta = consulta.gte("data_documento", filtros.inicio);
    if (filtros.fim) consulta = consulta.lte("data_documento", filtros.fim);
    const {data, error, count} = await consulta.range(pagina * 20, pagina * 20 + 19);
    if (error) throw new Error("Não foi possível carregar os documentos. Tente novamente.");
    return {documentos: data, total: count};
  },
  async salvar({id, empresa, tipo, dados, pdf, existente}) {
    await this.sessao();
    if(existente){
      const atual=await this.obter(id);
      if(atual.empresa!==empresa || atual.tipo!==tipo || !this.permite("editar",atual))throw new Error("Sua conta não pode editar este documento.");
    }else if(!this.permite("criar",{empresa,tipo}))throw new Error("Sua conta não pode criar este documento nesta empresa.");
    const dataBR = dados.dataano.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (!dataBR) throw new Error("Data do documento inválida.");
    const valor = Number(dados.valor.replace(/R\$|\s|\./g, "").replace(",", "."));
    if (!Number.isFinite(valor) || valor < 0) throw new Error("Valor inválido.");
    const caminho = `${this.usuario.id}/${id}/${crypto.randomUUID()}.pdf`;
    const armazenamento = this.cliente.storage.from("documentos");
    const upload = await armazenamento.upload(caminho, pdf, {contentType: "application/pdf", upsert: false});
    if (upload.error) throw new Error("Não foi possível armazenar o PDF. Confira a conexão e o limite de armazenamento.");
    const registro = {
      cliente_nome: dados.nome, valor, data_documento: `${dataBR[3]}-${dataBR[2]}-${dataBR[1]}`,
      dados, pdf_path: caminho, atualizado_por: this.usuario.id,
      versao: existente ? existente.versao + 1 : 1
    };
    try {
      const resultado = existente
        ? await this.cliente.from("documentos").update(registro).eq("id", id).eq("versao", existente.versao).select().maybeSingle()
        : await this.cliente.from("documentos").insert({...registro, id, empresa, tipo, criado_por: this.usuario.id}).select().single();
      if (resultado.error) throw new Error("O documento não foi salvo. Verifique a conexão e as permissões da conta.");
      if (!resultado.data) throw new Error("O documento foi alterado em outra sessão. Reabra pelo histórico antes de editar.");
      return resultado.data;
    } catch (erro) {
      // Se a resposta foi perdida após o commit, confirmar o registro evita duplicações.
      try {
        const confirmado = await this.cliente.from("documentos").select("*").eq("id", id).maybeSingle();
        const atual = confirmado.data;
        const igual = atual && Object.keys(dados).length === Object.keys(atual.dados || {}).length
          && Object.keys(dados).every(chave => dados[chave] === atual.dados[chave]);
        if (!confirmado.error && atual && (atual.pdf_path === caminho || (!existente && atual.criado_por === this.usuario.id
          && atual.empresa === empresa && atual.tipo === tipo && atual.versao === 1 && igual))) {
          if (atual.pdf_path !== caminho) await armazenamento.remove([caminho]).catch(() => {});
          return atual;
        }
      } catch {}
      // A política do banco impede apagar um PDF caso a gravação tenha sido concluída.
      await armazenamento.remove([caminho]).catch(() => {});
      throw erro;
    }
  },
  async excluir(id, versao) {
    await this.sessao();
    if (!this.podeEmAlguma("documentos", "excluir")) throw new Error("Sua conta não pode excluir documentos.");
    const {data, error} = await this.cliente.rpc("excluir_documento_admin", {documento_id: id, versao_esperada: versao});
    if (error) throw new Error("Não foi possível confirmar a exclusão. Atualize o histórico; confira a migração SQL e tente novamente.");
    const pendente = !(await this.limparTarefa({id:data.tarefa_id, arquivos:data.arquivos}));
    return {pendente};
  },
  async limparTarefa(tarefa) {
    try {
      const storage = this.iniciar().storage.from("documentos");
      for (let i = 0; i < tarefa.arquivos.length; i += 100) {
        const {error} = await storage.remove(tarefa.arquivos.slice(i, i + 100));
        if (error) return false;
      }
      const resultado = await this.cliente.from("documentos_limpeza").delete().eq("id", tarefa.id).select("id").maybeSingle();
      return !resultado.error && !!resultado.data;
    } catch {return false;}
  },
  async limparPendentes() {
    if (!this.podeEmAlguma("documentos", "excluir")) return 0;
    const {data, error} = await this.iniciar().from("documentos_limpeza").select("id,arquivos").order("criado_em").limit(20);
    if (error) return -1;
    let pendentes = 0;
    for (const tarefa of data) if (!(await this.limparTarefa(tarefa))) pendentes++;
    return pendentes;
  },
  async linkPDF(caminho) {
    const {data, error} = await this.iniciar().storage.from("documentos").createSignedUrl(caminho, 300);
    if (error) throw new Error("Não foi possível abrir o PDF. Tente novamente.");
    return data.signedUrl;
  }
};
