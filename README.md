# 🏗️ Portal Marmoraria

### Sistema Web de Gestão de Documentos para Marmorarias

O **Portal Marmoraria** é um sistema web desenvolvido para facilitar a criação, organização e gerenciamento de documentos comerciais de empresas do setor de mármores e granitos.

O projeto surgiu da necessidade de digitalizar processos administrativos, reduzir tarefas manuais e centralizar documentos em um ambiente acessível pela internet.

Atualmente, o portal contempla duas empresas: **MS Marmoraria** e **JD Marmoraria**, permitindo utilizar suas respectivas identidades visuais.

🌐 **[Acessar o Portal Marmoraria](https://portalmarmoraria.github.io/)**

---

## 🚀 Funcionalidades

### 📄 Gestão de documentos

O sistema permite trabalhar com três tipos de documentos:

- **Contratos:** formalização de serviços, valores, condições de pagamento e prazos.
- **Orçamentos:** elaboração de propostas comerciais para clientes.
- **Recibos:** registro e comprovação de pagamentos recebidos.

Entre as funcionalidades implementadas estão:

- Formulários para preenchimento de documentos.
- Geração de arquivos PDF.
- Seleção da empresa responsável.
- Identidade visual específica para cada marmoraria.
- Integração com banco de dados na nuvem.
- Histórico de documentos com filtros de pesquisa.
- Visualização e recuperação de documentos armazenados.
- Controle de acesso por usuário.

### 🧮 Orçamentos por peças (módulo integrado, antigo Marmoraria Pro)

Dentro do mesmo Portal, com o mesmo login, o mesmo banco e o mesmo visual:

- **Cadastros:** produtos (custo, venda, markup, margem e histórico de preços), fornecedores com comparação de preços de compra, acabamentos, serviços e clientes.
- **Novo orçamento:** várias peças com material, medidas, acabamento e serviços. O total é calculado a cada tecla, com centavos exatos.
- **Preços preservados:** cada orçamento guarda os preços do dia; reajustes posteriores não mudam orçamentos salvos.
- **Histórico de orçamentos:** filtros, edição, duplicação, status (rascunho, enviado, aprovado, recusado, cancelado) e histórico de status.
- **Resumo comercial** para o cliente, pronto para imprimir ou salvar em PDF, sem custos nem margens.
- **Painel de orçamentos:** valor orçado (não é faturamento), taxa de aprovação, ticket médio e materiais mais orçados.

As permissões seguem o **modelo de níveis** e são garantidas **no banco**. A tabela completa está em [`docs/BANCO-PRODUCAO.md`](docs/BANCO-PRODUCAO.md). Em resumo:
- Conta Suprema e administradores fazem tudo;
- cada usuário comum tem, por empresa, permissões de visualizar, criar, editar e excluir em cada módulo, e "ver custos" nos produtos.

O módulo convive com o **orçamento em documento** do Portal (Criar documento → Orçamento), que continua igual.

### 🔐 Autenticação e usuários

O portal utiliza o **Supabase Authentication** para autenticação por e-mail e senha.

| Nível | Finalidade |
|---|---|
| Conta Suprema | Tudo. Cria e exclui contas e muda o nível de alguém. |
| Administrador | Tudo nas duas empresas. Gerencia empresas, permissões e senhas dos usuários comuns. |
| Usuário | Só o que estiver marcado, por empresa e por módulo, na tela *Gerenciar usuários → Editar*. |

Conta nova ou senha redefinida: o sistema gera uma **senha temporária**. No primeiro acesso a pessoa define a própria senha (`site/definir-senha.html`); até lá, o banco não libera nada.

---

## 🛠️ Tecnologias utilizadas

| Tecnologia | Utilização |
|---|---|
| HTML5 | Estrutura das páginas |
| CSS3 | Estilização e interface |
| JavaScript | Lógica e interatividade |
| Supabase | Backend como serviço |
| PostgreSQL | Banco de dados relacional |
| Supabase Auth | Autenticação dos usuários |
| Supabase Storage | Armazenamento dos PDFs |
| Supabase Edge Functions | Operações administrativas do servidor |
| Git e GitHub | Versionamento do projeto |
| GitHub Pages | Hospedagem do frontend |
| Quill.js | Edição de conteúdo |
| html2pdf.js | Geração de documentos PDF |

---

## 🏛️ Arquitetura do sistema

O projeto utiliza uma arquitetura com frontend estático e serviços gerenciados na nuvem.

```text
           USUÁRIO
              |
              v
       GITHUB PAGES
      HTML / CSS / JS
              |
              | HTTPS
              v
           SUPABASE
              |
       +------+------+
       |      |      |
      Auth  Database Storage
       |      |      |
       |      |     PDFs
       |   PostgreSQL
       |
    Usuários
```

O GitHub Pages é responsável por disponibilizar a interface web. O Supabase fornece autenticação, persistência dos dados, armazenamento de arquivos e funções administrativas.

---

## 📁 Estrutura do projeto

```text
PortalMarmoraria.github.io/
├── index.html                 Início (empresas, perfil, documentos recentes, atalhos)
├── principal.html             Redireciona para index.html
├── README.md
├── img/                       Logos MS e JD, logo e símbolo do Portal
├── site/
│   ├── login.html · tipo.html · contrato.html · recibo.html · orcamento.html
│   ├── historico.html · usuarios.html · usuario-detalhes.html
│   ├── css/                   Design do Portal (tokens, base, layout, componentes, documentos/PDF)
│   ├── js/                    Portal: config, banco (sessão), proteger, ui (menu), documentos, usuários
│   └── pro/                   Módulo de orçamentos por peças
│       ├── painel.html · orcamento.html · historico.html · orcamento-ver.html · resumo.html
│       ├── produtos.html · fornecedores.html · acabamentos.html · servicos.html · clientes.html
│       ├── css/               pro.css (ajuste ao Portal) + estilos das telas do módulo
│       └── js/
│           ├── core/          regras puras: cálculo, editor, status, permissões, resumo, painel
│           ├── dados/         acesso ao Supabase (schema mpro) pela MESMA sessão do Portal
│           ├── ui/            componentes das telas do módulo
│           └── paginas/       um script por tela
└── docs/                      Banco de produção, relatório da integração, guia e cálculo do módulo

O SQL do Supabase e a Edge Function portal-contas ficam fora do site (ZIP separado).
```

## 🎨 Interface

O redesign transforma as páginas em um único produto: sidebar fixa à esquerda em todas as telas administrativas, topbar com o usuário autenticado, superfícies em granito escuro, ação primária em branco Carrara e acento petróleo extraído do logo. As cores MS e JD aparecem somente onde identificam a empresa.

- Desktop: sidebar completa · Tablet: trilho de ícones · Celular: menu sobreposto acessível.
- Acessibilidade: HTML semântico, rótulos associados, navegação por teclado, foco visível, modais nativos com foco, contraste AA e respeito a `prefers-reduced-motion`.
- Detalhes em [`docs/DESIGN.md`](docs/DESIGN.md).

**Regra de manutenção:** o conteúdo e o estilo do PDF ficam em `site/css/documento-pdf.css` e nos templates de `contrato.js`, `recibo.js` e `orcamento.js`. Mudanças de interface não devem tocar nesses pontos.

---

## 💻 Executar localmente

O projeto é estático e não tem etapa de build.

**Com o Supabase do Portal** (`site/js/config.js`), usando o Live Server do VS Code ou:

```bash
python3 -m http.server 8080
```

Abra `http://localhost:8080/site/login.html`. Abrir os arquivos com `file://` não funciona por causa dos caminhos e do Supabase.

## 🔒 Segurança

O projeto contempla mecanismos de segurança como:

- Autenticação de usuários pelo Supabase.
- Separação de perfis e empresas autorizadas.
- Políticas Row Level Security (RLS) no PostgreSQL.
- Armazenamento privado dos documentos PDF.
- URLs temporárias para acesso aos arquivos.
- Validações no banco de dados.
- Operações administrativas por funções do servidor.

**Atenção:** as permissões de banco e Storage estão em processo de revisão e validação. As regras de acesso não devem depender exclusivamente das restrições implementadas na interface JavaScript.

Chaves secretas, credenciais administrativas e senhas não devem ser armazenadas no repositório público.

---

## ⚙️ Implantação

### GitHub Pages

1. Envie todos os arquivos para a branch `main`, mantendo `index.html` na raiz.
2. Em `Settings → Pages → Build and deployment`, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)`.
3. Aguarde a publicação e acesse `https://<usuario>.github.io/`.
4. Depois de publicar, force a atualização do navegador (Ctrl+F5) para não usar CSS antigo do cache.

Todos os caminhos são relativos; o site funciona tanto na raiz de um domínio quanto em subpasta.

### Supabase (módulo de orçamentos)

Siga [`docs/BANCO-PRODUCAO.md`](docs/BANCO-PRODUCAO.md):
1. rode `APLICAR-NO-SUPABASE.sql` (ZIP do SQL) no SQL Editor (scripts 04 a 08 do módulo + regras do modelo B);
2. exponha o schema `mpro` na Data API;
3. publique a Edge Function `portal-contas` (ZIP do SQL);
4. dê as permissões aos usuários em *Gerenciar usuários*.

A implantação do GitHub Pages não cria a infraestrutura de banco de dados.

---

## 📄 Documentação

O relatório da integração está em [`docs/INTEGRACAO.md`](docs/INTEGRACAO.md) e o passo a passo do banco em [`docs/BANCO-PRODUCAO.md`](docs/BANCO-PRODUCAO.md).

---

## 📈 Evolução do projeto

O Portal Marmoraria está em desenvolvimento contínuo.

Entre os pontos de evolução estão a revisão das permissões de cada perfil, o aprimoramento da gestão de usuários, a validação completa das operações de documentos e as melhorias de usabilidade.

O objetivo é oferecer uma solução cada vez mais segura, organizada e prática para a rotina administrativa das marmorarias.

---

## 👨‍💻 Desenvolvimento

**Eduardo Mathias**

Estudante de Engenharia de Software, com interesse em desenvolvimento web, bancos de dados, automação de processos e segurança da informação.

O Portal Marmoraria é um projeto desenvolvido para aplicar conhecimentos de engenharia de software na resolução de necessidades reais de empresas.

---

**Portal Marmoraria | Tecnologia aplicada à gestão de documentos.**
