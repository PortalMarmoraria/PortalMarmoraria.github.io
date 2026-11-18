> **No Portal Marmoraria integrado**, o módulo fica em `site/pro/` (código em `site/pro/js/`, telas em `site/pro/*.html`) e o SQL de produção em `sql/`. O acesso e os perfis vêm do Portal (`public.portal_usuarios`): veja [`../BANCO-PRODUCAO.md`](../BANCO-PRODUCAO.md) e [`../INTEGRACAO.md`](../INTEGRACAO.md). Este documento é do Marmoraria Pro original e foi mantido como referência.

# Guia de uso

Para quem usa o sistema no dia a dia. Não é preciso saber nada de programação.

## Antes do primeiro orçamento

Faça os cadastros **de cada empresa** (MS e JD têm cadastros separados; o seletor MS/JD fica no topo de cada tela).

1. **Fornecedores** (opcional): quem vende as chapas para vocês.
2. **Produtos**: um produto por material **e espessura** (ex.: Verde Labrador 2 cm e 3 cm são dois produtos).
   - **Custo** é quanto vocês pagam; **venda** é o preço que vai para o cliente. O orçamento usa **sempre o preço de venda**.
   - O custo pode vir do fornecedor principal (botão "Fornecedores e preços de compra" → "Usar como custo").
   - Todo reajuste fica no **Histórico de preços** do produto.
3. **Acabamentos**: reto, meia esquadria, boleado… cobrados por metro linear, por unidade ou valor fixo.
4. **Serviços**: furos, recortes, rodabanca, frete, instalação… Nenhum serviço entra sozinho no orçamento: você escolhe o que cada peça precisa.
5. **Clientes**: dá para cadastrar também na hora, dentro do orçamento.
6. **Dados da empresa** (para o documento do cliente): abra qualquer resumo → "Dados da empresa".

Produto, acabamento, serviço ou cliente que já foi usado em orçamento **não pode ser excluído**, só **desativado**: ele some das listas de escolha, e os orçamentos antigos continuam iguais.

## Fazer um orçamento

**Novo orçamento** no menu:

1. **Cliente**: digite parte do nome, CPF/CNPJ ou telefone e escolha na lista (↓ ↑ e Enter também funcionam). Não existe? "+ Cadastrar novo cliente".
2. **Dados**: data (hoje) e validade (opcional).
3. **Peças**: para cada peça, nome, material, medidas **em metros** (2,50 × 0,60), quantidade, acabamento (com os metros que recebem acabamento) e os serviços daquela peça.
   - Material por m²: comprimento e largura. Por metro linear (soleira): só comprimento. Por unidade ou peça: sem medidas.
   - **Duplicar** copia a peça logo abaixo; as setas mudam a ordem.
4. **Serviços do orçamento**: frete, instalação… cobrados uma vez.
5. **Valores**: desconto em % e/ou em R$, acréscimo, condições de pagamento e observações.

O total muda a cada tecla. **Conferir pendências** lista o que falta; clique numa pendência para ir ao campo. **Salvar orçamento** grava e mostra o número (ex.: MS-2026-0012). Ele fica como **Rascunho**.

O preço de cada material/acabamento/serviço é **copiado no momento em que você escolhe**. Reajustes feitos depois no cadastro não mudam esse orçamento.

## Depois de salvo

Em **Histórico**, pesquise por número, cliente ou CPF/CNPJ e filtre por status, material e período. Clique em **Ver**.

Na tela do orçamento:

| Ação | Quando |
|---|---|
| **Editar orçamento** | Só em Rascunho ou Enviado. O número não muda |
| **Duplicar** | Sempre. Cria um novo rascunho (com outro número) a partir deste |
| **Resumo para o cliente** | O documento para imprimir ou salvar em PDF |
| **Mudar status** | Marcar como enviado, aprovado, recusado, cancelar… (só as mudanças permitidas aparecem) |
| **Excluir rascunho** | Só rascunhos. Os demais podem ser cancelados |

**Aprovado, recusado e cancelado ficam travados.** Para mudar um aprovado, duplique-o. Um recusado pode voltar para enviado se o cliente voltar a negociar.

**Preços mudaram desde o orçamento?** Ao editar ou duplicar, aparece um aviso na seção Peças. "Ver e usar preços atuais" mostra cada mudança e o novo total; só muda se você confirmar.

**Duas pessoas editando o mesmo orçamento:** quem salvar por último é avisado e nada é sobrescrito.

## Resumo para o cliente

- Mostra cliente, peças, serviços, totais e condições. **Nunca** mostra custo, margem, código interno ou fornecedor.
- "Mostrar o valor de cada peça" e "Mostrar o cálculo de cada valor" são escolhidos na hora.
- **Imprimir ou salvar PDF** → na janela do navegador, escolha a impressora ou "Salvar como PDF".

## Dashboard

A página inicial mostra o período escolhido (este mês, mês passado, últimos 90 dias):

- **Valor orçado**: o que foi proposto aos clientes (sem os cancelados). **Não é faturamento.**
- **Taxa de aprovação**: aprovados ÷ (aprovados + recusados).
- **Ticket médio** dos aprovados.
- Listas por status, materiais mais orçados, enviados que vencem em 7 dias e os mais recentes. Clique numa linha para ver os orçamentos no Histórico.

## Dúvidas comuns

| Situação | O que fazer |
|---|---|
| "Medida acima de 100 m" | A medida foi digitada em centímetros. Use metros: 2,50 (não 250) |
| Material não aparece na lista | Ele está desativado ou é da outra empresa (confira o seletor MS/JD) |
| "Foi alterado por outra pessoa" | Abra a versão atual e refaça a alteração |
| "Não pode ser editado. Para mudar, duplique-o" | O orçamento está aprovado, recusado ou cancelado |
| O PDF sai com o menu ou fundo escuro | Use o botão "Imprimir ou salvar PDF" do resumo (não o atalho do navegador em outra tela) |
