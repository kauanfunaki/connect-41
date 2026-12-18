import { NextResponse } from "next/server";
import { getAuthContext } from "@/lib/auth/context";
import { isModuleEnabled } from "@/lib/modules";
import { MODULO_ARQUIVOS } from "@/lib/drive/regras";
import { armazenamentoDoDrive, arquivoParaAEquipe } from "@/lib/drive/servidor";

// A miniatura de um arquivo para a grade dos Arquivos (18/12/2026, MEL-1478,
// I3). A mesma régua da rota do arquivo (`arquivoParaAEquipe`): pasta de setor
// só para o setor, nada da lixeira, e fora disso 404 sem dizer qual dos casos.
// Sem miniatura gerada ainda, também 404 — a grade mostra o ícone do tipo.
//
// Cache privado de um dia: a miniatura de um arquivo não muda (gerar de novo
// troca a chave, mas o desenho é o mesmo), e a grade volta a pedir a mesma
// imagem a cada pasta aberta. `private`: nenhum cache no meio do caminho guarda.
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.userId || !ctx.tenantId) return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
  if (!(await isModuleEnabled(ctx.tenantId, MODULO_ARQUIVOS))) return NextResponse.json({ error: "Não encontrado." }, { status: 404 });

  const { id } = await params;
  const alvo = await arquivoParaAEquipe(ctx, id);
  if (!alvo) return NextResponse.json({ error: "Arquivo não encontrado." }, { status: 404 });
  if (!alvo.arquivo.thumbnailKey) return NextResponse.json({ error: "Sem miniatura." }, { status: 404 });

  const bytes = await armazenamentoDoDrive.lerAnexo(alvo.arquivo.thumbnailKey);
  if (!bytes) return NextResponse.json({ error: "Sem miniatura." }, { status: 404 });
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=86400",
    },
  });
}
