# Banco de produção: o que rodar no seu Supabase

O site usa o **mesmo** projeto Supabase de hoje (`site/js/config.js`), as mesmas contas e o modelo de níveis que já existe no banco (`suprema`, `admin`, `usuario`).

**Nada disto foi executado no seu banco.** Este ambiente não tem acesso ao seu Supabase. Tudo foi testado numa **cópia local** do seu banco (os testes ficaram fora desta versão do projeto), montada com as tabelas, as funções e as regras que você enviou no levantamento (`sql/00-modelo-b.sql`). A cópia tinha dados parecidos com os seus: 3 contas, 16 documentos com PDF e 1 produto.

## O que o banco tem hoje (levantamento de 13/11/2026)

- **Portal:**
  - 3 contas: a Conta Suprema e 2 usuários;
  - 16 documentos (contratos, recibos e orçamentos da MS);
  - 20 PDFs.
- **Módulo de orçamentos (`mpro`):** scripts 01 a 03 aplicados; **04 a 08 faltam**.
- **Modelo de níveis:**
  - os níveis, as empresas de cada conta e as permissões por módulo já existem;
  - nenhuma regra de acesso usava esse modelo.
- **Brechas atuais:**
  - qualquer conta ativa lê **todos** os documentos e PDFs, das duas empresas;
  - qualquer conta com acesso à empresa lê todos os orçamentos.

## Passo a passo

1. **Cópia de segurança:** em *Database → Backups*, se o seu plano tiver.
2. **SQL Editor → New query:** cole **todo** o arquivo `APLICAR-NO-SUPABASE.sql` e clique em **Run**.
   - Ele aplica os scripts 04 a 08 do módulo e o 10 (modelo B).
   - Roda inteiro ou não grava nada.
   - Se já tiver sido aplicado, ele para sem alterar nada.
   - Para reaplicar só as regras, use `10-modelo_b.sql`, que pode ser repetido.
3. **Project Settings → Data API → Exposed schemas:** acrescente `mpro`, se ainda não estiver lá.
4. **Edge Functions → Deploy a new function → Via Editor:**
   - nome: **`portal-contas`**;
   - conteúdo: cole o `edge-function/portal-contas/index.ts` (do ZIP do SQL) e publique.

   A função antiga `dynamic-responder` pode ficar; o site não a usa mais. Se a tela de usuários mostrar "Invalid JWT", desligue **Verify JWT** na função. Ela mesma confere o login.
5. **Publique o site** no GitHub Pages e force a atualização no navegador (Ctrl+F5).
6. **Dê as permissões aos 2 usuários.** Entre como Conta Suprema, abra *Gerenciar usuários → Editar* e marque o que cada um pode fazer em cada empresa.

   **Importante:** até este passo, os 2 usuários não veem nada. Hoje eles não têm nenhuma permissão gravada, e as regras novas só liberam o que estiver marcado.
7. **Confira:** rode `00-diagnostico.sql`. As linhas de 01 a 10 devem vir `true`.

## Regras (modelo B)

| Nível | O que pode |
|---|---|
| **Conta Suprema** | Tudo nas duas empresas. É a única que **cria** e **exclui** contas e muda o nível de alguém. Não pode ser alterada nem excluída. |
| **Administrador** | Tudo nas duas empresas. Edita os usuários comuns: nome, e-mail, situação, empresas, permissões e nova senha temporária. Não mexe em outros administradores nem na Suprema. |
| **Usuário** | Só o que estiver marcado, empresa por empresa. |

Permissões de um usuário, em cada empresa:

| Módulo | Ações | O que libera |
|---|---|---|
| Documentos | visualizar, criar, editar, excluir | Contratos, recibos e orçamentos em PDF. Visualizar mostra **todos** os da empresa; quem criou sempre vê os seus. |
| Orçamentos por peças | visualizar, criar, editar, excluir | Visualizar mostra todos os da empresa; quem cria vê os seus. Editar também muda o status. Excluir vale só para rascunho. |
| Painel de orçamentos (`relatorios`) | visualizar | Painel com valores e taxa de aprovação |
| Clientes, Produtos, Acabamentos, Serviços, Fornecedores | visualizar, criar, editar, excluir | Cadastros. Quem cria ou edita orçamentos também vê o catálogo para orçar, só com o preço de venda. |
| Produtos | **ver custos** (`visualizar_custos`) | Custo, markup e margem. Sem ela, o custo não aparece nem é gravado. |
| Preços de compra (`precos`) | visualizar, criar, editar, excluir | Preços dos fornecedores e histórico de preços. O histórico de **custo** também exige "ver custos". |

Regras que valem para todos:
- **Senha temporária:** a conta que entra com senha temporária não acessa nada, nem pela API, até definir a própria senha.
- **Dados da empresa** (cabeçalho do resumo comercial): só administradores e a Conta Suprema alteram.
- **Onde vale:** tudo isso é garantido **no banco**, por RLS e funções, e não só na tela.

## Se precisar voltar atrás

- **Só as regras do modelo B:** rode `10-modelo_b-desfazer.sql`.
  - Ele volta as regras, as funções e o painel exatamente ao que eram antes do script 10. Isso foi conferido numa cópia do banco.
  - Não apaga dados. A coluna `trocar_senha` fica (zerada), e as permissões gravadas também ficam.
  - **Atenção:** voltar reabre as brechas, e todos voltam a ler todos os documentos.
- **Scripts 04 a 08:** só criam objetos no schema `mpro`: funções, visão do histórico, histórico de status, dados da empresa e painel. Para removê-los, fale comigo antes.
