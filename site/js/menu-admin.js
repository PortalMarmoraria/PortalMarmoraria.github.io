"use strict";
const scriptMenu=document.currentScript.src;
(async()=>{
  try{
    await Banco.sessao();
    if(!Banco.ehAdmin())return;
    const link=document.createElement("a");link.href=new URL("../usuarios.html",scriptMenu).href;
    link.textContent="Gerenciar usuários";link.className="header-note";
    document.querySelector(".site-header").appendChild(link);
  }catch{}
})();
