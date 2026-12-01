// Os construtores da descrição de uma ação da auditoria, pelo tipo do botão
// de filtro: criou, editou, excluiu ou outro. Usados no catálogo (acoes.ts) e
// nos arquivos por tema desta pasta.

import type { DescricaoDaAcao } from "../acoes";

export const c = (frase: string, extra: Partial<DescricaoDaAcao> = {}): DescricaoDaAcao => ({ tipo: "criou", frase, ...extra });
export const e = (frase: string, extra: Partial<DescricaoDaAcao> = {}): DescricaoDaAcao => ({ tipo: "editou", frase, ...extra });
export const x = (frase: string, extra: Partial<DescricaoDaAcao> = {}): DescricaoDaAcao => ({ tipo: "excluiu", frase, ...extra });
export const o = (frase: string, extra: Partial<DescricaoDaAcao> = {}): DescricaoDaAcao => ({ tipo: "outro", frase, ...extra });
