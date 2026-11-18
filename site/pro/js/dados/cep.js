/**
 * Consulta de CEP no ViaCEP (o mesmo serviço usado pelo Portal Marmoraria).
 * É só uma ajuda para preencher o endereço: se o serviço falhar ou o CEP não
 * existir, o usuário continua podendo digitar tudo à mão.
 * Envia ao serviço apenas os 8 dígitos do CEP.
 */
import { somenteDigitos } from "../core/documentos.js";

export async function consultarCep(cep, { fetchFn = fetch, tempoLimite = 6000 } = {}) {
  const d = somenteDigitos(cep);
  if (d.length !== 8) return { ok: false, motivo: "invalido" };
  const controle = new AbortController();
  const relogio = setTimeout(() => controle.abort(), tempoLimite);
  try {
    const resposta = await fetchFn(`https://viacep.com.br/ws/${d}/json/`, { signal: controle.signal });
    if (!resposta.ok) return { ok: false, motivo: "indisponivel" };
    const dados = await resposta.json();
    if (dados.erro) return { ok: false, motivo: "nao_encontrado" };
    return {
      ok: true,
      endereco: dados.logradouro || "",
      bairro: dados.bairro || "",
      cidade: dados.localidade || "",
      uf: dados.uf || "",
    };
  } catch {
    return { ok: false, motivo: "indisponivel" };
  } finally {
    clearTimeout(relogio);
  }
}
