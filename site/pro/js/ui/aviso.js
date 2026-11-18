/**
 * Avisos rápidos ("toasts") no canto da tela.
 * Requer na página: <div class="avisos" id="avisos" role="status" aria-live="polite"></div>
 * O texto é inserido com textContent (nunca innerHTML), então é seguro mostrar
 * qualquer conteúdo vindo do banco.
 */
const DURACAO = 4500;

export function avisar(mensagem, tipo = "sucesso") {
  const area = document.getElementById("avisos");
  if (!area) return;
  const aviso = document.createElement("div");
  aviso.className = `aviso aviso-${tipo}`;
  aviso.textContent = mensagem;
  area.appendChild(aviso);
  const remover = () => {
    aviso.classList.add("saindo");
    setTimeout(() => aviso.remove(), 200);
  };
  setTimeout(remover, tipo === "erro" ? DURACAO * 2 : DURACAO);
  aviso.addEventListener("click", remover);
}
