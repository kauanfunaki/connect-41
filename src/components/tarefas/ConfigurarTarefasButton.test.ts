import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TASK_WIDGETS, type TaskWidgetKey } from "@/lib/taskWidgets";
import { PainelDoMeuDia, type AlvoDoMeuDia } from "./ConfigurarTarefasButton";

/** O catálogo de quem é só do Fiscal: sem os blocos do BPO (02/12/2026). */
const DO_FISCAL: TaskWidgetKey[] = TASK_WIDGETS.map((w) => w.key).filter((k) => !k.startsWith("bpo-"));
/** Só as origens e as listas de sempre: sem modelo nenhum. */
const SO_COMUNS: TaskWidgetKey[] = TASK_WIDGETS.filter((w) => !w.setores && w.key !== "societario").map((w) => w.key);

const EU: AlvoDoMeuDia = {
  tipo: "pessoa",
  id: "u1",
  rotulo: "Você",
  eu: true,
  blocos: ["processos", "reunioes"],
  proprio: false,
  disponiveis: SO_COMUNS,
  fixos: [],
};
const COLEGA: AlvoDoMeuDia = {
  tipo: "pessoa",
  id: "u2",
  rotulo: "Pessoa da equipe",
  eu: false,
  blocos: ["processos", "fiscal-obrigacoes"],
  proprio: true,
  disponiveis: DO_FISCAL,
  fixos: ["fiscal-obrigacoes"],
};
const SETOR: AlvoDoMeuDia = {
  tipo: "setor",
  code: "fiscal",
  rotulo: "Setor de exemplo",
  blocos: ["processos", "agora"],
  disponiveis: DO_FISCAL,
  fixos: ["agora"],
};

function painel(alvos: AlvoDoMeuDia[], alvo: AlvoDoMeuDia, extras: { restaurando?: boolean } = {}): string {
  return renderToStaticMarkup(
    h(PainelDoMeuDia, {
      alvos,
      alvo,
      blocos: alvo.blocos,
      fixos: alvo.fixos,
      restaurando: extras.restaurando ?? false,
      onEscolher: () => {},
      onTrocar: () => {},
      onFixar: () => {},
      onModelo: () => {},
      onRestaurar: () => {},
    })
  );
}

/** Os interruptores, na ordem da tela: o nome e se está ligado. */
function interruptores(markup: string): { nome: string; ligado: boolean }[] {
  return Array.from(markup.matchAll(/<button[^>]*role="switch"[^>]*aria-checked="(true|false)"[^>]*>[\s\S]*?<\/button>/g)).map((m) => ({
    nome: m[0].replace(/<[^>]+>/g, ""),
    ligado: m[1] === "true",
  }));
}

/** O botão do pé (a volta ao padrão): o último que não é interruptor, seletor, cadeado nem "?". */
function botaoDoPe(markup: string): string {
  return Array.from(markup.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g))
    .map((m) => m[0])
    .filter((b) => !/role="(switch|combobox)"|aria-pressed|data-dica/.test(b))
    .at(-1)!;
}

describe("painel do Configurar do Meu dia", () => {
  it("um interruptor por bloco que o alvo alcança, na ordem dos grupos, ligado conforme o alvo", () => {
    const markup = painel([EU], EU);
    const daqui = TASK_WIDGETS.filter((w) => SO_COMUNS.includes(w.key));
    const naOrdem = [
      ...daqui.filter((w) => w.grupo === "origem"),
      ...daqui.filter((w) => w.grupo === "bloco" && w.slot === "main"),
      ...daqui.filter((w) => w.grupo === "bloco" && w.slot === "side"),
    ];
    expect(interruptores(markup)).toEqual(naOrdem.map((w) => ({ nome: w.label, ligado: EU.blocos.includes(w.key) })));
    expect(markup).toMatch(/role="group" aria-label="Nas listas"/);
    expect(markup).toMatch(/role="group" aria-label="Blocos"/);
    expect(markup).toMatch(/role="group" aria-label="Ao lado"/);
  });

  // 02/12/2026 (FUN-948): só o catálogo dos setores do alvo.
  it("não oferece bloco de outro setor", () => {
    const nomes = interruptores(painel([EU, COLEGA], COLEGA)).map((i) => i.nome);
    expect(nomes).toContain("Obrigações da semana");
    expect(nomes).not.toContain("Contas a pagar de hoje");
  });

  it("“Para quem” só aparece com mais de um alvo", () => {
    expect(painel([EU], EU)).not.toMatch(/Para quem/);
    const comEquipe = painel([EU, COLEGA, SETOR], EU);
    expect(comEquipe).toMatch(/role="combobox"[^>]*aria-label="Para quem"/);
    expect(comEquipe).toMatch(/<optgroup label="Equipe">/);
    expect(comEquipe).toMatch(/<optgroup label="Padrão do setor">/);
  });

  it("o modelo por função só aparece quando os setores do alvo têm modelo", () => {
    expect(painel([EU], EU)).not.toMatch(/aria-label="Modelo"/);
    const fiscal = painel([EU, COLEGA], COLEGA);
    expect(fiscal).toMatch(/aria-label="Modelo"/);
    expect(fiscal).toContain("Analista fiscal");
    expect(fiscal).not.toContain("Analista do BPO");
    expect(fiscal).toMatch(/<option value="" disabled="" selected="">Personalizado<\/option>/);
  });

  it("na pessoa, o fixo do setor fica ligado, travado e com o cadeado", () => {
    const markup = painel([EU, COLEGA], COLEGA);
    expect(markup).toMatch(/role="switch"[^>]*aria-checked="true"[^>]*disabled=""[^>]*>[\s\S]*?Obrigações da semana/);
    expect(markup).toMatch(/aria-label="Travado — Obrigações da semana: Fixo no padrão do setor"/);
    expect(markup).not.toMatch(/aria-pressed/);
  });

  it("no padrão do setor, cada bloco tem o cadeado, e o fixo está fechado", () => {
    const markup = painel([EU, SETOR], SETOR);
    expect(markup).toMatch(/aria-pressed="true"[^>]*aria-label="Soltar para todo o setor: Pede você agora"/);
    expect(markup).toMatch(/aria-pressed="false"[^>]*aria-label="Fixar para todo o setor: Em andamento"/);
    // As origens das listas não fixam.
    expect(markup).not.toMatch(/para todo o setor: Processos/);
  });

  it("no pé, a volta ao padrão: desabilitada para a pessoa que já está no padrão do setor", () => {
    expect(botaoDoPe(painel([EU], EU))).toMatch(/disabled=""[^>]*>[\s\S]*Voltar ao padrão do setor/);
    const comProprio = botaoDoPe(painel([EU, COLEGA], COLEGA));
    expect(comProprio).toMatch(/Voltar ao padrão do setor/);
    expect(comProprio).not.toMatch(/disabled=""/);
  });

  it("no padrão de um setor, a ação é “Restaurar padrão”", () => {
    const pe = botaoDoPe(painel([EU, SETOR], SETOR));
    expect(pe).toMatch(/Restaurar padrão/);
    expect(pe).not.toMatch(/disabled=""/);
  });

  it("enquanto volta ao padrão, os interruptores e a própria ação ficam travados", () => {
    const markup = painel([EU, COLEGA], COLEGA, { restaurando: true });
    expect(markup.match(/role="switch"[^>]*disabled=""/g)).toHaveLength(DO_FISCAL.length);
    expect(botaoDoPe(markup)).toMatch(/disabled=""/);
  });

  it("não tem mais Concluir, Cancelar nem o título e a frase da faixa (melhoria-714)", () => {
    const markup = painel([EU, COLEGA, SETOR], EU);
    for (const texto of ["Concluir", "Cancelar", "Configurando o Meu dia", "Só para você"]) expect(markup).not.toContain(texto);
  });
});
