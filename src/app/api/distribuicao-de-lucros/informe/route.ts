import { NextResponse } from "next/server";
import { formatInstantDate } from "@/lib/format";
import { nomeExibicao } from "@/lib/companyName";
import { abrirPortaDoContabil } from "@/lib/contabil/telasDoContabil";
import { informeDoSocio, MODULO_LUCROS, resumoPorMesESocio } from "@/lib/contabil/lucros/regras";
import { pagamentosDoAno, parametrosDaRetencao } from "@/lib/contabil/lucros/servidor";
import { nomeDoInforme, pdfDoInforme } from "@/lib/contabil/lucros/informe";

export const runtime = "nodejs";

// O informe anual de lucros do sócio em PDF, para baixar (18/12/2026, FUN-1470). Não grava nada.

export async function GET(req: Request) {
  const url = new URL(req.url);
  const porta = await abrirPortaDoContabil(MODULO_LUCROS, "exportar", url.searchParams.get("empresa"));
  if (!porta.ok) return NextResponse.json({ error: porta.erro }, { status: porta.status });
  const ano = Number(url.searchParams.get("ano"));
  const socio = url.searchParams.get("socio") ?? "";
  if (!Number.isInteger(ano) || ano < 2000 || ano > 2100) return NextResponse.json({ error: "Ano inválido." }, { status: 400 });
  const [pagamentos, parametros] = await Promise.all([pagamentosDoAno(porta.tenantId, porta.empresa.id, ano), parametrosDaRetencao(porta.tenantId)]);
  const doSocio = pagamentos.find((p) => p.socioChave === socio);
  if (!doSocio) return NextResponse.json({ error: "Esse sócio não recebeu lucros no ano." }, { status: 404 });
  const pdf = await pdfDoInforme({
    ano,
    empresa: { nome: nomeExibicao(porta.empresa), cnpj: porta.empresa.cnpj },
    socio: { nome: doSocio.socioNome, documento: doSocio.socioDocumento },
    ...informeDoSocio(resumoPorMesESocio(pagamentos, parametros), socio, ano),
    emitidoEm: formatInstantDate(new Date()),
  });
  const nome = encodeURIComponent(nomeDoInforme(ano, doSocio.socioNome));
  return new Response(new Uint8Array(pdf), {
    headers: { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${nome}"; filename*=UTF-8''${nome}`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
