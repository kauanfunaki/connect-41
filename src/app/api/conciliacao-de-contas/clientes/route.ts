import { NextResponse } from "next/server";
import { parsearArquivoRazao } from "@/lib/contabil-core/concilpro/razao";
import { abrirPortaDoContabil } from "@/lib/contabil/telasDoContabil";
import { conciliarClientes } from "@/lib/contabil/conciliacao/clientes";
import { MODULO_CONCILIACAO_CONTAS } from "@/lib/contabil/conciliacao/contas";

export const runtime = "nodejs";

// A conciliação de clientes (18/12/2026, FUN-1471): o Razão da conta de clientes
// (PDF, .xlsx ou .xls, o mesmo leitor do ConcilPro) conciliado na hora pelo
// FIFO. Não grava nada (premissa: é conferência; para guardar, a pessoa guarda
// o Razão). Sem IA: só a leitura pelas colunas, para nenhum dado de cliente sair
// do Connect sem a chave do escritório.

const TAMANHO_MAXIMO = 10 * 1024 * 1024;

export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Envie o arquivo do Razão." }, { status: 400 });
  const porta = await abrirPortaDoContabil(MODULO_CONCILIACAO_CONTAS, "agir", String(form.get("empresa") ?? ""));
  if (!porta.ok) return NextResponse.json({ error: porta.erro }, { status: porta.status });
  const arquivo = form.get("arquivo");
  if (!(arquivo instanceof File) || arquivo.size === 0) return NextResponse.json({ error: "Envie o arquivo do Razão." }, { status: 400 });
  if (arquivo.size > TAMANHO_MAXIMO) return NextResponse.json({ error: "O arquivo passa de 10 MB." }, { status: 413 });
  try {
    const lido = await parsearArquivoRazao(new Uint8Array(await arquivo.arrayBuffer()), { tenantId: porta.tenantId, documentosFinanceirosLiberados: false, userId: porta.userId });
    const resultado = conciliarClientes(lido.razao);
    if (resultado.clientes.length === 0) return NextResponse.json({ error: "Nenhuma conta de cliente foi lida no arquivo. Confira se é o Razão analítico das contas de clientes." }, { status: 422 });
    return NextResponse.json({ resultado, avisos: lido.diagnostico?.avisos ?? [] }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[conciliacao-de-contas] clientes", err);
    return NextResponse.json({ error: err instanceof Error ? err.message : "Não deu para ler o Razão." }, { status: 422 });
  }
}
