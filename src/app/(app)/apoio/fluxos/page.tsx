import { notFound } from "next/navigation";
import { PageContainer } from "@/components/shared/PageContainer";
import { getAuthContext } from "@/lib/auth/context";
import { getEnabledModuleCodes } from "@/lib/modules";
import { getSectorMaps } from "@/lib/sectors";
import { abasDoApoioDaPessoa, setorDaTelaDoApoio } from "@/lib/apoio/servidor";
import { FileiraDoApoio, temSeletorDeSetor } from "@/components/apoio/CabecalhoDoApoio";
import { RepositorioDeFluxos } from "@/components/fluxos/RepositorioDeFluxos";
import { MODULO_FLUXOS, podeEditarOsFluxos, podeExcluirDosFluxos, podeExcluirEsteFluxo, podeVerOsFluxos } from "@/lib/fluxos/regras";
import { AGENTE_DOS_FLUXOS } from "@/lib/fluxos/geracao";
import { estadoDosAgentes } from "@/lib/ia/data";
import { getPrisma } from "@/lib/prisma";
import { gerarRascunhoDeFluxo } from "./ceci-actions";
import { lerRepositorio, pessoasDoSetor } from "@/lib/fluxos/servidor";
import { podeCompartilharDoSetor } from "@/lib/apoio/compartilhamento";
import { telasParaEscolher } from "@/lib/fluxos/telas";
import {
  criarFluxo,
  criarPastaDeFluxos,
  excluirAnexoDoFluxo,
  excluirFluxo,
  excluirPastaDeFluxos,
  mudarIconeDaPastaDeFluxos,
  renomearPastaDeFluxos,
  salvarVersaoDoFluxo,
} from "./actions";

// O Repositório de fluxos (10/11/2026, pedido do Kauan): no Apoio, ao lado do
// Repositório de senhas e do de manuais, cada setor guarda os fluxogramas e as
// metodologias dele. Organização dos manuais (pastas → fluxos), o desenho
// feito a partir de uma lista de etapas e, na leitura, a etapa ao lado do
// desenho. O setor é o da pessoa — ver `setorDaTelaDoApoio`.
export default async function FluxosPage({ searchParams }: { searchParams: Promise<{ setor?: string; fluxo?: string; versao?: string; editar?: string }> }) {
  const ctx = await getAuthContext();
  if (!ctx.tenantId) notFound();
  const [pedido, ligados] = await Promise.all([searchParams, getEnabledModuleCodes(ctx.tenantId)]);
  if (!ligados.has(MODULO_FLUXOS)) notFound();
  const [apoio, abas] = await Promise.all([setorDaTelaDoApoio(ctx, pedido.setor, "ver"), abasDoApoioDaPessoa(ctx, "fluxos")]);
  if (!apoio || !podeVerOsFluxos(ctx, apoio.setor)) notFound();
  const setor = apoio.setor;

  const [{ pastas, aberto, versaoAberta }, { labels, options }] = await Promise.all([
    lerRepositorio(ctx.tenantId, setor, { fluxo: pedido.fluxo, versao: pedido.versao }),
    getSectorMaps(ctx.tenantId),
  ]);
  const podeEditar = podeEditarOsFluxos(ctx, setor);
  // O fluxo de uma pasta compartilhada por outro setor (16/12/2026, FUN-1369) é só leitura aqui.
  const abertoDaqui = !!aberto && pastas.find((p) => p.id === aberto.pastaId)?.setor === setor;
  const pessoas = podeEditar && aberto && abertoDaqui ? await pessoasDoSetor(ctx.tenantId, setor, aberto.donoId) : [];
  // "Gerar com a Ceci" (02/12/2026, funcionalidade-983): para quem edita, com a
  // Ceci · Fluxos ligada e a chave do escritório; os manuais são só do setor.
  const ceciDosFluxos = podeEditar ? (await estadoDosAgentes(ctx.tenantId, [AGENTE_DOS_FLUXOS])).get(AGENTE_DOS_FLUXOS) : undefined;
  const ceci =
    ceciDosFluxos?.ligado && ceciDosFluxos.temChave
      ? {
          manuais: (
            await getPrisma().manualDocument.findMany({ where: { tenantId: ctx.tenantId, sectorCode: setor }, orderBy: { title: "asc" }, select: { id: true, title: true } })
          ).map((m) => ({ id: m.id, titulo: m.title })),
          gerar: gerarRascunhoDeFluxo,
        }
      : null;
  const telas = podeEditar && aberto && abertoDaqui ? telasParaEscolher(ligados, aberto.etapas.map((e) => e.tela).filter((t): t is string => !!t)).map((t) => ({ href: t.href, rotulo: t.rotulo })) : [];

  // Altura fechada, sem rolagem de página: o cabeçalho fica fixo e a área de
  // trabalho ocupa o que sobra, com as rolagens por dentro (como os manuais).
  return (
    <PageContainer className="h-full flex flex-col">
      <RepositorioDeFluxos
        setor={setor}
        setorRotulo={apoio.rotulo}
        rotulosDosSetores={labels}
        comSetorNoEndereco={!apoio.noSetor && apoio.setores.length > 1}
        pastas={pastas}
        aberto={aberto}
        versaoAberta={versaoAberta}
        editarDeInicio={pedido.editar === "1"}
        podeEditar={podeEditar}
        podeExcluir={podeExcluirDosFluxos(ctx, setor)}
        podeCompartilhar={podeCompartilharDoSetor(ctx, setor)}
        podeExcluirAberto={!!aberto && abertoDaqui && podeExcluirEsteFluxo(ctx, setor, { versao: aberto.versao, criadoPorId: aberto.criadoPorId })}
        ceci={ceci}
        pessoas={pessoas}
        setores={options.map((o) => ({ codigo: o.value, rotulo: o.label }))}
        outrosSetores={options.filter((o) => o.value !== setor).map((o) => ({ value: o.value, label: o.label, cor: o.color }))}
        telas={telas}
        comSeletor={temSeletorDeSetor(apoio)}
        fileira={<FileiraDoApoio abas={abas} ativa="fluxos" apoio={apoio} />}
        acoes={{
          criarPasta: criarPastaDeFluxos.bind(null, setor),
          renomearPasta: renomearPastaDeFluxos,
          mudarIcone: mudarIconeDaPastaDeFluxos,
          excluirPasta: excluirPastaDeFluxos,
          criarFluxo,
          salvarVersao: salvarVersaoDoFluxo,
          excluirFluxo,
          excluirAnexo: excluirAnexoDoFluxo,
        }}
      />
    </PageContainer>
  );
}
