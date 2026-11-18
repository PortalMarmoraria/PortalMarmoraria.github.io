/**
 * Validação do cadastro de clientes. Mesmas regras do banco, com mensagens em
 * português. Arquivo puro.
 *
 * Só o nome é obrigatório. CPF/CNPJ, quando informado, é conferido pelos dígitos
 * verificadores e guardado só com dígitos (o banco impede repetição na empresa).
 */
import {
  documentoValido, emailValido, formatarTelefone, lerTelefone, somenteDigitos, cepValido, UFS,
} from "./documentos.js";

const texto = (v) => {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
};

const LIMITES = { nome: 200, endereco: 250, numero: 20, bairro: 120, cidade: 120, observacoes: 2000 };

export function validarCliente(entrada) {
  const erros = {};
  const cliente = {
    nome: texto(entrada.nome),
    documento: texto(entrada.documento) ? somenteDigitos(entrada.documento) : null,
    telefone: null,
    whatsapp: null,
    email: texto(entrada.email)?.toLowerCase() ?? null,
    cep: texto(entrada.cep) ? somenteDigitos(entrada.cep) : null,
    endereco: texto(entrada.endereco),
    numero: texto(entrada.numero),
    bairro: texto(entrada.bairro),
    cidade: texto(entrada.cidade),
    uf: texto(entrada.uf)?.toUpperCase() ?? null,
    observacoes: texto(entrada.observacoes),
  };

  if (!cliente.nome) erros.nome = "Informe o nome ou a razão social.";
  for (const [campo, maximo] of Object.entries(LIMITES)) {
    if (cliente[campo] && cliente[campo].length > maximo) erros[campo] = `Use no máximo ${maximo.toLocaleString("pt-BR")} caracteres.`;
  }

  if (texto(entrada.documento) && !documentoValido(entrada.documento)) {
    const n = somenteDigitos(entrada.documento).length;
    erros.documento = n === 11 || n === 14
      ? `${n === 11 ? "CPF" : "CNPJ"} inválido. Confira os dígitos.`
      : "Informe um CPF (11 dígitos) ou CNPJ (14 dígitos).";
  }

  for (const campo of ["telefone", "whatsapp"]) {
    if (!texto(entrada[campo])) continue;
    const digitos = lerTelefone(entrada[campo]);
    if (digitos) cliente[campo] = formatarTelefone(digitos);
    else erros[campo] = "Use o DDD e o número, ex.: (11) 98765-4321.";
  }

  if (cliente.email && !emailValido(cliente.email)) erros.email = "E-mail inválido.";
  if (cliente.cep && !cepValido(cliente.cep)) erros.cep = "O CEP tem 8 dígitos, ex.: 29300-000.";
  if (cliente.uf && !UFS.includes(cliente.uf)) erros.uf = "Escolha o estado.";

  return { valido: Object.keys(erros).length === 0, erros, cliente };
}
