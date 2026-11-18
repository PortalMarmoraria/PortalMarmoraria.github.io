# js/dados: acesso ao banco

A **única** camada que conhece o Supabase. Cada arquivo é um repositório de uma entidade (`produtos.js`, `clientes.js`…), com funções como `listar`, `buscarPorId`, `salvar` e `desativar`.

As telas nunca chamam o Supabase diretamente. Assim, na integração com o Portal, só `supabase.js` (cliente e sessão) precisa mudar.

Começa na Etapa 2 ou 3.
