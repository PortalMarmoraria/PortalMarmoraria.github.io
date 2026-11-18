# Relatório da integração: Portal Marmoraria + Marmoraria Pro (modelo B)

O Portal Marmoraria é o sistema principal. O Marmoraria Pro virou um módulo dele, em `site/pro/`: **orçamentos por peças e cadastros**. Ele usa o mesmo login, a mesma sessão, o mesmo banco, o mesmo menu e o mesmo visual.

As permissões seguem o **modelo B**, que já existia no seu banco:
- níveis: Conta Suprema, Administrador e Usuário;
- empresas liberadas por conta;
- permissões por módulo e por ação.

## 1. Diagnóstico

| Ponto | Situação encontrada | Decisão |
|---|---|---|
| Banco de produção | Levantado por consultas só de leitura (`sql/00-inventario.sql` e `sql/00-modelo-b.sql`): 3 contas, 16 documentos, 20 PDFs, módulo com scripts 01 a 03 | Cópia local fiel do banco, usada para testar durante o desenvolvimento |
| Permissões | Modelo de níveis criado no banco, mas **nenhuma regra o usava**. Nos documentos, qualquer conta ativa lia tudo. | Modelo B aplicado a documentos, PDFs e módulo, no banco (`sql/10-modelo_b.sql`) |
| Contas | `portal_usuarios` sem e-mail; criação de contas pela Edge Function antiga, com os perfis antigos | Nova Edge Function `portal-contas`, com senha temporária e troca obrigatória no primeiro acesso |
| Sessão e login | `Banco.sessao()` do Portal | Mantido. Agora lê nível, empresas e permissões. Quem tem senha temporária vai para "Defina sua senha". |
| Orçamento | Documento em PDF (Portal) e orçamento por peças (Pro) | Os dois mantidos, com nomes distintos no menu |

## 2. Arquivos do Portal alterados

| Arquivo | Alteração |
|---|---|
| `site/js/banco.js` | Nível, empresas e permissões da conta; `Banco.pode(empresa, módulo, ação)`; `Banco.permite` para documentos pelo módulo "documentos"; senha temporária |
| `site/js/login.js`, `site/js/proteger.js` | Senha temporária leva a `definir-senha.html` |
| `site/definir-senha.html`, `site/js/definir-senha.js` | **Novos:** primeiro acesso, em que a pessoa define a própria senha |
| `site/usuarios.html`, `site/js/usuarios.js`, `site/css/usuarios.css` | **Nova tela de usuários:** lista com nível, empresas e situação. Janela "Editar usuário" com a grade de permissões por empresa. Criar conta com senha temporária, gerar nova senha e excluir. |
| `site/js/ui.js` | Menu por permissão (`data-permissao`). "Gerenciar usuários" aparece para a Suprema e os administradores. |
| `index.html`, `site/js/index.js`, `site/js/historico.js` | Atalhos, exclusão e limpeza de PDFs conforme as permissões |
| `site/js/gestao-api.js` | Chama a função `portal-contas` |
| `site/usuario-detalhes.html` | Redireciona para a tela de usuários (a edição agora é na janela) |

Não foram tocados:
- contratos, recibos e o orçamento em documento (formulários e PDF);
- o `config.js`;
- o CSS do Portal e o do PDF.

## 3. Módulo de orçamentos (`site/pro/`)

- **Regras na tela:** `js/core/permissoes.js` tem as mesmas regras do banco (conferidas tela × banco em todas as combinações durante o desenvolvimento).
- **Telas:**
  - cada tela abre se a conta puder "visualizar" em alguma empresa;
  - o seletor de empresa mostra só as empresas permitidas;
  - os botões (novo, editar, desativar, excluir) seguem a permissão na empresa escolhida.
- **Produtos:** sem "ver custos", não aparecem as colunas de custo, markup e margem nem o campo de custo. O banco também ignora o custo enviado.
- **Orçamentos:**
  - editar e mudar status exigem "editar";
  - excluir rascunho exige "excluir";
  - duplicar exige "criar".

## 4. Banco

O SQL e a Edge Function ficam num ZIP separado do site:

| Arquivo | Para quê |
|---|---|
| `sql/APLICAR-NO-SUPABASE.sql` | O que rodar no seu banco: scripts 04 a 08 e 10, de uma vez |
| `sql/10-modelo_b.sql` | Regras do modelo B (pode ser repetido) |
| `sql/10-modelo_b-desfazer.sql` | Volta exatamente ao estado de antes do script 10 |
| `sql/00-diagnostico.sql`, `00-inventario.sql`, `00-modelo-b.sql` | Consultas só de leitura |
| `edge-function/portal-contas/index.ts` | Edge Function de contas |

O passo a passo e a tabela de permissões estão em [`BANCO-PRODUCAO.md`](BANCO-PRODUCAO.md).

## 5. Decisões tomadas por você

1. "Visualizar" mostra **todos** os registros da empresa.
2. As permissões são dadas pelo administrador e pela Suprema, na janela "Editar usuário", com um layout novo.
3. O administrador tem acesso às duas empresas, sem limitar ao vínculo.
4. Só a Conta Suprema cria contas. Também deixei só a Suprema **excluir** contas, a opção mais segura. Se quiser que administradores excluam usuários comuns, é uma linha na função.
5. O módulo "documentos" vale igual para contrato, recibo e orçamento em PDF.

## 6. Removido nesta etapa

- O modelo antigo de perfis no site e no banco (o `sql/09`).
- Os testes automáticos, os scripts de desenvolvimento, o banco local (`supabase/`) e o `package.json`: não são usados pelo site publicado.
- O "banco do zero" (`RECRIAR-BANCO-COMPLETO.sql` e `sql/portal/`): era para banco vazio, e o seu não está vazio.
- A versão reconstruída da `dynamic-responder`.
