import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PessoasEmpilhadas, type PessoaEmpilhada } from "./PessoasEmpilhadas";
import { textoDosNomes } from "@/lib/empresas/responsaveisDoServico";

// Os responsáveis no cartão do setor (09/12/2026, MEL-1283, escolha 1.1 A):
// avatares empilhados e os nomes escritos. Sem o provedor do cartão de perfil
// (o teste), os nomes ficam como texto.

const pessoas = (...nomes: string[]): PessoaEmpilhada[] => nomes.map((nome, i) => ({ id: `u${i}`, nome }));
const texto = (html: string) =>
  html
    .replace(/<span class="sr-only">[^<]*<\/span>/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&quot;/g, '"');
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
