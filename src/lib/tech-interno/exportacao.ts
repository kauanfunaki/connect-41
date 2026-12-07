// O Exportar do Controle interno (02/12/2026, melhoria-956, decisão 13: o
// "Copiar resumo" virou "Exportar"). A lista filtrada sai em CSV e em Excel
// (Tabela do Excel, `planilha/tabelaDoExcel`), com as mesmas colunas; o PDF do
// resumo fica em `resumoEmPdf.ts`. Puro e testado; quem busca é a rota.

import type { CelulaDaTabela, ColunaDaTabela } from "@/lib/planilha/tabelaDoExcel";
import { PRIORIDADES, SITUACOES, TAMANHOS, TIPOS, hojeEmSaoPaulo, idCurtoDoItem } from "./regras";

/** O que a exportação lê de cada item (o `incluir` do servidor já traz). */
export type ItemParaExportar = {
  number: number;
  type: keyof typeof TIPOS;
  title: string;
  priority: number;
  status: keyof typeof SITUACOES;
  size: keyof typeof TAMANHOS | null;
  /** O nome do sistema, já resolvido (`nomeDoSistema`). */
  sistema: string;
  assignee: { name: string } | null;
  createdAt: Date;
  dueDate: Date | null;
  completedAt: Date | null;
  prUrl: string | null;
  commitSha: string | null;
  /** O link curto do item, completo (com o domínio). */
  link: string;
};

export const COLUNAS_DA_EXPORTACAO: ColunaDaTabela[] = [
  { nome: "Id", tipo: "texto", largura: 10 },
  { nome: "Título", tipo: "texto", largura: 50 },
  { nome: "Tipo", tipo: "texto", largura: 18 },
  { nome: "Prioridade", tipo: "texto", largura: 11 },
  { nome: "Situação", tipo: "texto", largura: 14 },
  { nome: "Sistema", tipo: "texto", largura: 24 },
  { nome: "Responsável", tipo: "texto", largura: 24 },
  { nome: "Tamanho", tipo: "texto", largura: 10 },
  { nome: "Aberto em", tipo: "data", largura: 12 },
  { nome: "Prazo", tipo: "data", largura: 12 },
  { nome: "Concluído em", tipo: "data", largura: 13 },
  { nome: "PR", tipo: "texto", largura: 40 },
  { nome: "Commit", tipo: "texto", largura: 12 },
  { nome: "Link", tipo: "texto", largura: 40 },
];

/** Uma linha por item, na ordem das colunas. Datas em "AAAA-MM-DD", no dia de São Paulo (o prazo já é dia). */
export function linhasDaExportacao(itens: ItemParaExportar[]): CelulaDaTabela[][] {
  return itens.map((i) => [
    idCurtoDoItem(i),
    i.title,
    TIPOS[i.type],
    PRIORIDADES[i.priority] ?? null,
    SITUACOES[i.status],
    i.sistema,
    i.assignee?.name ?? "Sem responsável",
    i.size ? `${TAMANHOS[i.size]} (${i.size})` : null,
    hojeEmSaoPaulo(i.createdAt),
    i.dueDate ? i.dueDate.toISOString().slice(0, 10) : null,
    i.completedAt ? hojeEmSaoPaulo(i.completedAt) : null,
    i.prUrl,
    i.commitSha ? i.commitSha.slice(0, 7) : null,
    i.link,
  ]);
}

/**
 * O CSV que o Excel em português abre sem perguntar: BOM, ";" e CRLF. Data em
 * dd/mm/aaaa. Texto que começa com =, +, -, @ ganha um apóstrofo — título de
 * item não vira fórmula na planilha de ninguém.
 */
export function csvDaExportacao(colunas: ColunaDaTabela[], linhas: CelulaDaTabela[][]): string {
  const campo = (v: CelulaDaTabela, tipo: ColunaDaTabela["tipo"]) => {
    if (v === null) return "";
    let t = typeof v === "number" ? String(v).replace(".", ",") : tipo === "data" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)}` : v; // nosemgrep: ajinabraham.njsscan.dos.regex_dos.regex_dos — regex sem quantificador aninhado, sem retrocesso exponencial (MEL-1032)
    if (typeof v === "string" && /^[=+\-@\t\r]/.test(t)) t = `'${t}`;
    return /[";\r\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
  };
  return "﻿" + [colunas.map((c) => campo(c.nome, "texto")).join(";"), ...linhas.map((l) => l.map((v, i) => campo(v, colunas[i]?.tipo ?? "texto")).join(";"))].join("\r\n");
}

/** O nome do arquivo: "controle-interno-2026-12-02". */
export const nomeDoArquivo = (agora = new Date(), sufixo = "") => `controle-interno${sufixo ? `-${sufixo}` : ""}-${hojeEmSaoPaulo(agora)}`;
