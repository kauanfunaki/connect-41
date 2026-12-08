import { redirect } from "next/navigation";
import { enderecoNaAba } from "@/lib/fiscal/abasDosDocumentos";

/**
 * O endereço antigo da consulta de CT-e (favoritos, links de antes): desde
 * 07/12/2026 (Notion 07/12, ponto 20) a consulta é a aba "Consultar CT-e" de
 * Documentos (`AbaDoCte`), com a raiz, a janela da rota e o cursor de antes.
 * A aba confere o acesso (módulo e setor), como as outras.
 */
export default async function CteAntigoPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  redirect(enderecoNaAba("cte", await searchParams));
}
