/**
 * Seletor de empresa (MS/JD) como grupo de opções (role="radiogroup").
 * Teclado: setas esquerda/direita trocam a empresa. Lembra a última escolha
 * no navegador (conveniência; se o armazenamento falhar, usa a primeira).
 */
import { escapar } from "./formatos.js";

// Mesma chave usada pelo Portal (index, tipo e "Criar documento"): a empresa
// escolhida vale para o sistema inteiro.
const CHAVE = "empresaSelecionada";

/**
 * @param {object} opcoes
 * @param {(codigo) => void} opcoes.aoTrocar
 * @param {() => Promise<boolean>|boolean} [opcoes.antesDeTrocar]  devolve false para cancelar a troca
 */
export function criarSeletorEmpresa(container, empresas, { aoTrocar, antesDeTrocar }) {
  let salva = null;
  try { salva = localStorage.getItem(CHAVE); } catch { /* armazenamento indisponível */ }
  let atual = empresas.some((e) => e.codigo === salva) ? salva : empresas[0]?.codigo ?? null;

  function desenhar() {
    container.hidden = empresas.length < 2;
    container.innerHTML = empresas.map((e) => `
      <button type="button" role="radio" data-empresa="${escapar(e.codigo)}" aria-checked="${e.codigo === atual}"
        tabindex="${e.codigo === atual ? 0 : -1}" title="${escapar(e.nome)}">${escapar(e.codigo)}</button>`).join("");
  }

  async function trocar(codigo) {
    if (codigo === atual) return;
    if (antesDeTrocar && !(await antesDeTrocar(codigo))) {
      container.querySelector('[aria-checked="true"]')?.focus();
      return;
    }
    atual = codigo;
    try { localStorage.setItem(CHAVE, codigo); } catch { /* ignora */ }
    desenhar();
    // Os botões foram redesenhados: devolve o foco à opção escolhida.
    container.querySelector('[aria-checked="true"]').focus();
    aoTrocar(codigo);
  }

  container.addEventListener("click", (e) => {
    const botao = e.target.closest("[data-empresa]");
    if (botao) trocar(botao.dataset.empresa);
  });
  container.addEventListener("keydown", (e) => {
    if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
    e.preventDefault();
    const i = empresas.findIndex((x) => x.codigo === atual);
    const passo = e.key === "ArrowRight" ? 1 : -1;
    trocar(empresas[(i + passo + empresas.length) % empresas.length].codigo);
  });

  desenhar();
  return { get atual() { return atual; } };
}
