> **No Portal Marmoraria integrado**, o módulo fica em `site/pro/` (código em `site/pro/js/`, telas em `site/pro/*.html`) e o SQL de produção em `sql/`. O acesso e os perfis vêm do Portal (`public.portal_usuarios`): veja [`../BANCO-PRODUCAO.md`](../BANCO-PRODUCAO.md) e [`../INTEGRACAO.md`](../INTEGRACAO.md). Este documento é do Marmoraria Pro original e foi mantido como referência.

# Motor de cálculo

Arquivo: `js/core/calculo.js`. É uma função pura: não acessa a tela, o banco nem a rede. Assim, o mesmo cálculo serve para a tela de orçamento, para os testes e, no futuro, para uma conferência no servidor.

## Unidades internas (sempre números inteiros)

| Grandeza | Unidade interna | Exemplo |
|---|---|---|
| Dinheiro | centavos | R$ 220,00 → `22000` |
| Medidas | milímetros | 2,50 m → `2500` |
| Quantidades decimais (metros de acabamento, m de rodabanca, m² de rebaixo) | milésimos | 3,10 → `3100` |
| Percentual | centésimos de ponto | 5,5% → `550` |

Os cálculos intermediários usam `BigInt`, então não há estouro mesmo com valores muito altos. Resultados acima do limite do banco (R$ 9.999.999.999,99) são recusados com uma mensagem.

## Regras

| Linha | Fórmula |
|---|---|
| Material por m² | comprimento × largura × quantidade × preço |
| Material por metro linear | comprimento × quantidade × preço |
| Material por unidade ou peça | quantidade × preço |
| Acabamento por metro linear | metros trabalhados **por peça** × quantidade de peças × preço |
| Acabamento por unidade | unidades **por peça** × quantidade de peças × preço |
| Acabamento fixo | uma vez **por peça** × quantidade de peças |
| Serviço da peça | quantidade **por peça** × quantidade de peças × preço (fixo: uma vez por peça) |
| Serviço geral (frete, instalação, deslocamento) | quantidade × preço (fixo: uma vez) |
| Subtotal | materiais + acabamentos + serviços (das peças e gerais) |
| Descontos | percentual sobre o subtotal e, depois, o desconto em reais |
| Total | subtotal − descontos + acréscimos |

**Decisões aprovadas na Etapa 8:**
- Cada linha é arredondada ao centavo (meio para cima) e as linhas arredondadas são somadas.
- A área é exata: nenhuma medida é arredondada, e não há perda de material nem cálculo por chapa.
- O desconto percentual vale sobre o subtotal inteiro.
- Primeiro se aplica o desconto percentual e depois o desconto em reais.

**Outras regras:**
- **Serviços são opcionais.** Uma peça pode não ter nenhum serviço, e o motor nunca acrescenta serviços sozinho.
- **O acabamento nunca é presumido.** Sem acabamento informado, o valor de acabamento é zero.

## Validações

O motor devolve uma lista de erros. Cada erro indica a peça ou o serviço afetado e o campo.

- Comprimento é obrigatório para materiais por m² e por metro linear; largura, só para m². As medidas devem ser maiores que zero e no máximo 100 m. Esse limite técnico existe para pegar erros de digitação, como 250 em vez de 2,50.
- A quantidade de peças é um número inteiro de 1 a 9.999.
- Metros de acabamento e quantidades de serviço são obrigatórios e maiores que zero. Nas cobranças por unidade, a quantidade tem de ser inteira.
- O desconto percentual fica entre 0% e 100%. Descontos e acréscimos não podem ser negativos. Os descontos nunca podem passar do subtotal.
- Uma peça com erro conta como zero nos totais, e as outras peças continuam sendo somadas. Assim a tela pode mostrar o total enquanto o usuário ainda está digitando.

## Ponto de extensão

O parâmetro `opcoes.ajustesMaterial` recebe funções que podem alterar o valor do material de cada peça. É ali que regras como perda de material, chapa inteira ou margem mínima podem ser encaixadas no futuro. **Nenhuma dessas regras está implementada.** Elas só serão criadas com sua aprovação.

## Como o cálculo foi verificado

Durante o desenvolvimento, o cálculo foi conferido por testes automáticos (que não fazem parte desta versão do projeto):
- 29 testes das fórmulas, do arredondamento, dos descontos e das validações, mais 2.000 orçamentos aleatórios conferindo que as somas fecham;
- 6.000 cálculos aleatórios comparados com o PostgreSQL (tipo decimal exato), com resultado idêntico centavo por centavo.
