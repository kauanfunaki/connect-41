// Os modelos de transferência do escritório — as regras, sem banco (17/12/2026,
// FUN-1439). A Controladoria cria, edita e exclui; os outros setores usam.
//
// Os de fábrica moram em src/lib/handoffTemplates.ts. A linha do escritório com
// a mesma chave passa por cima do de fábrica, e a excluída o esconde: sem linha
// nenhuma, o escritório começa com os de fábrica, e um modelo novo de fábrica
// aparece sozinho.

import { z } from "zod";
import {
  HANDOFF_TEMPLATES,
  TAREFAS_POR_SETOR,
  TAREFA_MAXIMA,
  normalizarTexto,
  tarefasParaGravar,
  type CampoDoModelo,
  type HandoffTemplate,
} from "@/lib/handoffTemplates";

export const NOME_MAXIMO = 120;
export const PERGUNTAS_POR_MODELO = 20;
export const PERGUNTA_MAXIMA = 120;
export const OPCOES_POR_PERGUNTA = 20;
export const OPCAO_MAXIMA = 80;

export const TIPOS_DE_PERGUNTA: { valor: CampoDoModelo["tipo"]; rotulo: string }[] = [
  { valor: "texto", rotulo: "Texto curto" },
  { valor: "longo", rotulo: "Texto longo" },
  { valor: "opcoes", rotulo: "Lista de opções" },
  { valor: "data", rotulo: "Data" },
];

const pergunta = z.object({
  chave: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  rotulo: z.string().max(1000),
  tipo: z.enum(["texto", "longo", "opcoes", "data"]),
  opcoes: z.array(z.string().max(1000)).max(200).optional(),
});
const setorComTarefas = z.object({ setor: z.string().min(1).max(40), tarefas: z.array(z.string().max(5000)).max(500) });

/** O que a janela manda para gravar. */
const dadosDoModelo = z.object({
  label: z.string().max(1000),
  campos: z.array(pergunta).max(200),
  setores: z.array(setorComTarefas).max(100),
  exigeContrato: z.boolean(),
  prazo: z.string().max(1000).nullable(),
  dicaDaDescricao: z.string().max(300),
  notaDoCadastro: z.string().max(500),
});
export type DadosDoModelo = z.infer<typeof dadosDoModelo>;

/** A linha da tabela `handoff_templates`, no que as regras usam. */
export type LinhaDoModelo = {
  key: string;
  label: string;
  fields: unknown;
  sectors: unknown;
  deadlineLabel: string | null;
  descriptionHint: string | null;
  registrationNote: string | null;
  requiresContract: boolean;
  deletedAt: Date | null;
};

/** A linha do banco como modelo. O que não tem a forma certa fica de fora, sem derrubar a tela. */
export function modeloDaLinha(l: LinhaDoModelo): HandoffTemplate {
  const campos = z.array(pergunta).safeParse(l.fields);
  const setores = z.array(setorComTarefas).safeParse(l.sectors);
  return {
    key: l.key,
    label: l.label,
    campos: campos.success ? campos.data : [],
    setores: setores.success ? setores.data : [],
    exigeContrato: l.requiresContract,
    ...(l.deadlineLabel ? { prazo: { rotulo: l.deadlineLabel } } : {}),
    ...(l.descriptionHint ? { dicaDaDescricao: l.descriptionHint } : {}),
    ...(l.registrationNote ? { notaDoCadastro: l.registrationNote } : {}),
  };
}

/** Os modelos que valem no escritório e os excluídos: os de fábrica, com as linhas do escritório por cima. */
export function juntarModelos(linhas: readonly LinhaDoModelo[], deFabrica: readonly HandoffTemplate[] = HANDOFF_TEMPLATES) {
  const porChave = new Map(linhas.map((l) => [l.key, l]));
  const chavesDeFabrica = new Set(deFabrica.map((t) => t.key));
  const todos = [
    ...deFabrica.map((t) => {
      const l = porChave.get(t.key);
      return { modelo: l ? modeloDaLinha(l) : t, excluido: Boolean(l?.deletedAt) };
    }),
    ...linhas.filter((l) => !chavesDeFabrica.has(l.key)).map((l) => ({ modelo: modeloDaLinha(l), excluido: Boolean(l.deletedAt) })),
  ];
  return {
    ativos: todos.filter((t) => !t.excluido).map((t) => t.modelo),
    excluidos: todos.filter((t) => t.excluido).map((t) => t.modelo),
  };
}

const limpo = (texto: string) => texto.replace(/\s+/g, " ").trim();

export type ModeloParaGravar = {
  label: string;
  fields: CampoDoModelo[];
  sectors: { setor: string; tarefas: string[] }[];
  deadlineLabel: string | null;
  descriptionHint: string | null;
  registrationNote: string | null;
  requiresContract: boolean;
};

/**
 * Confere o que a janela mandou e devolve a linha, ou a frase do que falta.
 * `setoresAtivos` são os códigos dos setores do escritório; `outros`, os nomes
 * dos outros modelos, para não haver dois iguais na lista de assuntos.
 */
export function conferirModelo(
  entrada: unknown,
  contexto: { setoresAtivos: readonly string[]; outros: readonly string[] }
): { ok: true; modelo: ModeloParaGravar } | { ok: false; erro: string } {
  const lido = dadosDoModelo.safeParse(entrada);
  if (!lido.success) return { ok: false, erro: "Não deu para ler o modelo. Atualize a página e tente de novo." };
  const d = lido.data;
  const recusa = (erro: string) => ({ ok: false as const, erro });

  const label = limpo(d.label);
  if (!label) return recusa("Escreva o nome do modelo.");
  if (label.length > NOME_MAXIMO) return recusa(`O nome pode ter até ${NOME_MAXIMO} caracteres.`);
  if (contexto.outros.some((o) => normalizarTexto(o) === normalizarTexto(label))) return recusa(`Já existe um modelo chamado “${label}”.`);

  if (d.campos.length > PERGUNTAS_POR_MODELO) return recusa(`Um modelo tem até ${PERGUNTAS_POR_MODELO} perguntas.`);
  const fields: CampoDoModelo[] = [];
  for (const [i, c] of d.campos.entries()) {
    const rotulo = limpo(c.rotulo);
    if (!rotulo) return recusa(`Escreva a pergunta ${i + 1} ou tire-a da lista.`);
    if (rotulo.length > PERGUNTA_MAXIMA) return recusa(`A pergunta ${i + 1} passa de ${PERGUNTA_MAXIMA} caracteres.`);
    if (fields.some((f) => f.chave === c.chave)) return recusa("Não deu para ler o modelo. Atualize a página e tente de novo.");
    if (fields.some((f) => normalizarTexto(f.rotulo) === normalizarTexto(rotulo))) return recusa(`A pergunta “${rotulo}” está repetida.`);
    if (c.tipo !== "opcoes") {
      fields.push({ chave: c.chave, rotulo, tipo: c.tipo });
      continue;
    }
    const opcoes = [...new Set((c.opcoes ?? []).map(limpo).filter(Boolean))];
    if (opcoes.length < 2) return recusa(`Escreva pelo menos duas opções para “${rotulo}”.`);
    if (opcoes.length > OPCOES_POR_PERGUNTA) return recusa(`“${rotulo}” pode ter até ${OPCOES_POR_PERGUNTA} opções.`);
    if (opcoes.some((o) => o.length > OPCAO_MAXIMA)) return recusa(`Cada opção de “${rotulo}” pode ter até ${OPCAO_MAXIMA} caracteres.`);
    fields.push({ chave: c.chave, rotulo, tipo: c.tipo, opcoes });
  }

  const sectors: ModeloParaGravar["sectors"] = [];
  for (const s of d.setores) {
    if (!contexto.setoresAtivos.includes(s.setor)) return recusa("Um dos setores escolhidos não está mais ativo. Atualize a página.");
    if (sectors.some((x) => x.setor === s.setor)) continue;
    if (s.tarefas.some((t) => limpo(t).length > TAREFA_MAXIMA)) return recusa(`Cada tarefa pode ter até ${TAREFA_MAXIMA} caracteres.`);
    if (s.tarefas.filter((t) => limpo(t)).length > TAREFAS_POR_SETOR) return recusa(`Cada setor tem até ${TAREFAS_POR_SETOR} tarefas.`);
    sectors.push({ setor: s.setor, tarefas: tarefasParaGravar(s.tarefas) });
  }

  const deadlineLabel = d.prazo === null ? null : limpo(d.prazo);
  if (deadlineLabel === "") return recusa("Escreva o nome do prazo ou desligue o prazo.");
  if (deadlineLabel && deadlineLabel.length > 80) return recusa("O nome do prazo pode ter até 80 caracteres.");

  return {
    ok: true,
    modelo: {
      label,
      fields,
      sectors,
      deadlineLabel,
      descriptionHint: limpo(d.dicaDaDescricao) || null,
      registrationNote: limpo(d.notaDoCadastro) || null,
      requiresContract: d.exigeContrato,
    },
  };
}
