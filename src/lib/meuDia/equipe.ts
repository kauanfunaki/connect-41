// As regras dos blocos da equipe na galeria do Meu dia (07/12/2026, Notion
// 07/12, ponto 5 · A, MEL-1185): "Minha equipe hoje", "Carga por pessoa" e
// "Aniversários e ausências". Puro, sem banco — as consultas estão em
// blocosDaEquipe.ts e blocosDaPessoa.ts.
//
// As ausências vêm da ficha em Pessoas ligada à conta (`Person.linkedUserId`),
// com os períodos da Academia (src/lib/academia/ausencias.ts): férias e
// afastamentos do DP, a folga da escala e, desde 08/12/2026, o atestado e a
// falta abonada de DP › Colaboradores › Atestados e faltas. Quem não tem ficha
// ligada não tem ausência registrada — o bloco só não sabe dela.

import { somarDias } from "@/lib/datas/calendario";
import type { Periodo } from "@/lib/academia/ausencias";
import type { LinhaDoTime } from "@/lib/meuDia";
import type { LinhaDeAcao } from "./blocosComuns";

export type TipoDeAusencia = "ferias" | "afastamento" | "folga" | "atestado" | "falta";

export type AusenciaRegistrada = { tipo: TipoDeAusencia; periodo: Periodo };

/** Como a ausência se lê na linha ("De férias", "Afastado", "De folga", "De atestado"). */
export const ROTULO_DA_AUSENCIA: Record<TipoDeAusencia, string> = {
  ferias: "De férias",
  afastamento: "Afastado",
  folga: "De folga",
  atestado: "De atestado",
  falta: "Falta abonada",
};

/** "dd/mm" de "aaaa-mm-dd". */
export const diaMes = (dia: string) => `${dia.slice(8, 10)}/${dia.slice(5, 7)}`;

/**
 * A ausência que cobre `hoje`, ou `null`. Com duas (a folga no meio das
 * férias), vale a que vai mais longe; o "até" é o último dia dela.
 */
export function ausenciaDeHoje(ausencias: readonly AusenciaRegistrada[], hoje: string): { tipo: TipoDeAusencia; ate: string } | null {
  let melhor: { tipo: TipoDeAusencia; ate: string } | null = null;
  for (const a of ausencias) {
    if (a.periodo.inicio > hoje || a.periodo.fim < hoje) continue;
    if (!melhor || a.periodo.fim > melhor.ate) melhor = { tipo: a.tipo, ate: a.periodo.fim };
  }
  return melhor;
}

export type PessoaDaEquipe = { id: string; nome: string };

/**
 * As linhas de "Minha equipe hoje": quem tem atividade atrasada (o que pede a
 * coordenação primeiro, mais atrasados antes) e quem está fora hoje. Quem
 * está por aqui e em dia não entra — o bloco é do que muda o dia.
 */
export function linhasDaEquipeHoje(
  pessoas: readonly PessoaDaEquipe[],
  ausentes: ReadonlyMap<string, { tipo: TipoDeAusencia; ate: string }>,
  atrasados: ReadonlyMap<string, number>,
  hoje: string,
): LinhaDeAcao[] {
  const linhas = pessoas
    .map((p) => ({ p, fora: ausentes.get(p.id) ?? null, n: atrasados.get(p.id) ?? 0 }))
    .filter((x) => x.fora || x.n > 0)
    .sort((a, b) => b.n - a.n || Number(!!b.fora) - Number(!!a.fora) || a.p.nome.localeCompare(b.p.nome, "pt-BR"));
  return linhas.map(({ p, fora, n }) => {
    const ausencia = fora ? (fora.ate === hoje ? `${ROTULO_DA_AUSENCIA[fora.tipo]} hoje` : `${ROTULO_DA_AUSENCIA[fora.tipo]} até ${diaMes(fora.ate)}`) : null;
    const atraso = n > 0 ? `${n} ${n === 1 ? "atividade atrasada" : "atividades atrasadas"}` : null;
    return {
      id: p.id,
      titulo: p.nome,
      detalhe: [ausencia, atraso].filter(Boolean).join(" · "),
      selo: n > 0 ? { texto: "Com atraso", tom: "perigo" as const } : undefined,
      ...(n > 0 ? { href: `/tarefas?visao=time&pessoa=${encodeURIComponent(p.id)}&situacao=atrasados`, acao: "Ver" } : {}),
    };
  });
}

/**
 * As linhas de "Carga por pessoa", da matriz do Meu time (mais atrasados
 * primeiro, depois quem tem mais em aberto): o total em aberto à direita e o
 * que pede atenção no detalhe.
 */
export function linhasDaCarga(pessoas: readonly LinhaDoTime[], nomeDe: (id: string) => string): LinhaDeAcao[] {
  return pessoas
    .filter((l) => l.abertos > 0)
    .map((l) => {
      const partes = [
        l.n.atrasados ? `${l.n.atrasados} ${l.n.atrasados === 1 ? "atrasada" : "atrasadas"}` : null,
        l.n.parados ? `${l.n.parados} ${l.n.parados === 1 ? "parada" : "paradas"}` : null,
        l.n.vencendo ? `${l.n.vencendo} vencendo` : null,
        l.n.andamento ? `${l.n.andamento} em andamento` : null,
      ].filter(Boolean);
      const situacao = l.n.atrasados ? "atrasados" : l.n.parados ? "parados" : l.n.vencendo ? "vencendo" : l.n.andamento ? "andamento" : "fila";
      return {
        id: l.chave,
        titulo: nomeDe(l.chave),
        detalhe: partes.length ? partes.join(" · ") : "Nada pedindo atenção",
        valor: `${l.abertos} em aberto`,
        selo: l.n.atrasados ? { texto: "Com atraso", tom: "perigo" as const } : undefined,
        href: `/tarefas?visao=time&pessoa=${encodeURIComponent(l.chave)}&situacao=${situacao}`,
        acao: "Ver",
      };
    });
}

/** "MM-DD" do nascimento, guardado como data-calendário (meia-noite UTC). */
export const mesDiaDoNascimento = (d: Date) => d.toISOString().slice(5, 10);

/**
 * O dia do próximo aniversário em `[hoje, hoje + dias)`, ou `null`. Quem
 * nasceu em 29/02 faz aniversário em 28/02 nos anos que não são bissextos.
 */
export function proximoAniversario(mesDia: string, hoje: string, dias = 7): string | null {
  for (let i = 0, d = hoje; i < dias; i++, d = somarDias(d, 1)) {
    const md = d.slice(5);
    if (md === mesDia) return d;
    if (mesDia === "02-29" && md === "02-28" && somarDias(d, 1).slice(5) === "03-01") return d;
  }
  return null;
}

export type EventoDaSemana = { id: string; nome: string; dia: string; tipo: "aniversario" | TipoDeAusencia; ate?: string };

/**
 * Os aniversários e as ausências da semana, numa lista por dia: o aniversário
 * no dia dele; a ausência no primeiro dia dela dentro da semana (quem já
 * estava fora aparece hoje), com o último dia.
 */
export function eventosDaSemana(
  pessoas: readonly (PessoaDaEquipe & { nascimento: string | null; ausencias: readonly AusenciaRegistrada[] })[],
  hoje: string,
  dias = 7,
): EventoDaSemana[] {
  const fim = somarDias(hoje, dias - 1);
  const eventos: EventoDaSemana[] = [];
  for (const p of pessoas) {
    const aniversario = p.nascimento ? proximoAniversario(p.nascimento, hoje, dias) : null;
    if (aniversario) eventos.push({ id: `${p.id}:aniversario`, nome: p.nome, dia: aniversario, tipo: "aniversario" });
    // Uma linha por pessoa e tipo: a folga de cada dia da escala vira uma só.
    const porTipo = new Map<TipoDeAusencia, Periodo>();
    for (const a of p.ausencias) {
      if (a.periodo.fim < hoje || a.periodo.inicio > fim) continue;
      const atual = porTipo.get(a.tipo);
      if (!atual || a.periodo.inicio < atual.inicio) porTipo.set(a.tipo, a.periodo);
    }
    for (const [tipo, periodo] of porTipo) {
      eventos.push({ id: `${p.id}:${tipo}`, nome: p.nome, dia: periodo.inicio < hoje ? hoje : periodo.inicio, tipo, ate: periodo.fim });
    }
  }
  return eventos.sort((a, b) => a.dia.localeCompare(b.dia) || a.nome.localeCompare(b.nome, "pt-BR"));
}

// "Aniversários e ausências" é de todos do setor: o atestado e a falta abonada
// aparecem só como "Ausência", sem dizer que é de saúde (08/12/2026). O
// "Atestado" fica no "Minha equipe hoje", que é da coordenação.
const ROTULO_DO_EVENTO: Record<EventoDaSemana["tipo"], string> = { aniversario: "Aniversário", ferias: "Férias", afastamento: "Afastamento", folga: "Folga", atestado: "Ausência", falta: "Ausência" };

/** A linha do bloco: o nome, o que é e até quando, e o dia à direita. */
export function linhaDoEvento(e: EventoDaSemana, rotuloDoDia: (dia: string) => string): LinhaDeAcao {
  const ate = e.ate && e.ate !== e.dia ? ` até ${diaMes(e.ate)}` : "";
  return {
    id: e.id,
    titulo: e.nome,
    detalhe: `${ROTULO_DO_EVENTO[e.tipo]}${ate}`,
    valor: rotuloDoDia(e.dia),
    selo: e.tipo === "aniversario" ? { texto: "Aniversário", tom: "marca" } : undefined,
  };
}
