import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { getAuthContext } from "@/lib/auth/context";
import { getEnabledModuleCodes } from "@/lib/modules";
import { getSectorMaps } from "@/lib/sectors";
import { setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { MODULO_FLUXOS, podeVerOsFluxos } from "@/lib/fluxos/regras";
import { lerRepositorio } from "@/lib/fluxos/servidor";
import { SCRIPT_DO_ESCURO, fluxoNoApoio } from "@/lib/apresentacao";
import { ApresentacaoDoFluxo } from "@/components/fluxos/ApresentacaoDoFluxo";

export const metadata: Metadata = { title: "Expandido · Connect" };

// O fluxo no Modo Apresentação (03/12/2026, funcionalidade-1016): fora do
// grupo (app), sem o menu e o topo do Connect. O acesso é o da aba Fluxos do
// Apoio — o mesmo setor (`setorDaTelaDoApoio`) e a mesma régua de ver —, e o
// fluxo precisa ser desse setor. Os parâmetros são os da aba: fluxo, versao e setor.
export default async function ApresentarFluxoPage({ searchParams }: { searchParams: Promise<{ fluxo?: string; versao?: string; setor?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId || !ctx.userId) notFound();
  const [pedido, ligados] = await Promise.all([searchParams, getEnabledModuleCodes(ctx.tenantId)]);
  if (!ligados.has(MODULO_FLUXOS) || !pedido.fluxo) notFound();
  const apoio = await setorDaTelaDoApoio(ctx, pedido.setor, "ver");
  if (!apoio || !podeVerOsFluxos(ctx, apoio.setor)) notFound();

  const [{ pastas, aberto, versaoAberta }, { labels }] = await Promise.all([
    // Traz também as pastas compartilhadas com o setor (16/12/2026, FUN-1369).
    lerRepositorio(ctx.tenantId, apoio.setor, { fluxo: pedido.fluxo, versao: pedido.versao }),
    getSectorMaps(ctx.tenantId),
  ]);
  // `lerRepositorio` cai no primeiro fluxo do setor quando o pedido não é dele.
  if (!aberto || aberto.id !== pedido.fluxo) notFound();
  const versao = versaoAberta?.versao ?? aberto.versao;
  const donoDaPasta = pastas.find((p) => p.id === aberto.pastaId)?.setor ?? apoio.setor;
  const setorNoEndereco = !apoio.noSetor && apoio.setores.length > 1 ? apoio.setor : null;

  return (
    <>
      {/* Com o nonce da CSP desta requisição (04/12/2026): script inline sem ele é barrado. */}
      <script nonce={(await headers()).get("x-nonce") ?? undefined} dangerouslySetInnerHTML={{ __html: SCRIPT_DO_ESCURO }} />
      <ApresentacaoDoFluxo
        titulo={versaoAberta?.titulo ?? aberto.titulo}
        subtitulo={`${labels[donoDaPasta] ?? apoio.rotulo} · ${versao > 0 ? `versão ${versao}` : "sem versão salva"}`}
        etapas={versaoAberta?.etapas ?? aberto.etapas}
        rotulosDosSetores={labels}
        voltarHref={fluxoNoApoio({ fluxo: aberto.id, versao: versaoAberta?.versao, setor: setorNoEndereco })}
      />
    </>
  );
}
