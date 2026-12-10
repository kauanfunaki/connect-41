import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PessoasEmpilhadas, type PessoaEmpilhada } from "./PessoasEmpilhadas";
import { textoDosNomes } from "@/lib/empresas/responsaveisDoServico";

// Os responsáveis no cartão do setor (09/12/2026, MEL-1283, escolha 1.1 A):
// avatares empilhados e os nomes escritos. Sem o provedor do cartão de perfil
// (o teste), os nomes ficam como texto.

const pessoas = (...nomes: string[]): PessoaEmpilhada[] => nomes.map((nome, i) => ({ id: `u${i}`, nome }));
// O texto à vista do HTML: tira os sr-only e as tags por varredura, sem regex
// (o CodeQL aponta a limpeza de tag por replace como incompleta).
const SR_ONLY = '<span class="sr-only">';
const texto = (html: string) => {
  const partes = html.split(SR_ONLY);
  let semSrOnly = partes[0];
  for (const parte of partes.slice(1)) {
    const fim = parte.indexOf("</span>");
    semSrOnly += fim < 0 ? parte : parte.slice(fim + "</span>".length);
  }
  let visivel = "";
  let dentroDaTag = false;
  for (const c of semSrOnly) {
    if (c === "<") dentroDaTag = true;
    else if (c === ">") dentroDaTag = false;
    else if (!dentroDaTag) visivel += c;
  }
  return visivel.split("&quot;").join('"');
};
const linha = (lista: PessoaEmpilhada[]) => renderToStaticMarkup(React.createElement(PessoasEmpilhadas, { pessoas: lista }));

describe("PessoasEmpilhadas", () => {
  it("escreve os nomes como o texto de referência, com as iniciais nos avatares", () => {
    for (const lista of [pessoas("Bruno Lima"), pessoas("Bruno Lima", "Carla Melo"), pessoas("Bruno Lima", "Carla Melo", "Diego Alves", "Fernanda Reis", "João Paulo")]) {
      const html = linha(lista);
      const nomes = lista.map((p) => p.nome);
      expect(texto(html)).toContain(textoDosNomes(nomes));
    }
  });

  it("até três avatares e o +N; quem fica no 'e mais N' vai para o leitor de tela", () => {
    const html = linha(pessoas("Bruno Lima", "Carla Melo", "Diego Alves", "Fernanda Reis", "João Paulo"));
    expect(html.match(/>BL<|>CM<|>DA<|>FR<|>JP</g)).toEqual([">BL<", ">CM<", ">DA<"]);
    expect(html).toContain("+2");
    expect(html).toContain('<span class="sr-only">: Diego Alves, Fernanda Reis, João Paulo</span>');
  });

  it("sem ninguém, a frase do vazio", () => {
    expect(texto(linha([]))).toBe("Sem responsável");
  });
});
