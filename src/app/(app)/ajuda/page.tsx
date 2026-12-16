import { PageHeader } from "@/components/ui/PageHeader";
import { PageContainer } from "@/components/shared/PageContainer";
import { CentralDeAjuda, type SetorDaAjuda, type TelaDaAjuda } from "@/components/ajuda/CentralDeAjuda";
import { getAuthContext } from "@/lib/auth/context";
import { setorParaMostrar } from "@/lib/modulo-setor";
import { getModuleRoute } from "@/lib/module-catalog";
import { getSectorMaps } from "@/lib/sectors";
import { CAMINHO_DOS_QUADROS, TELAS_GERAIS } from "@/lib/ia/ferramentas-ajuda";
import { artigoDaChave, artigoDoCaminho } from "@/lib/ajuda/artigos";
import { abreConfiguracoes, modulosDosSetores, podeLerOArtigo, telasGeraisDaPessoa } from "@/lib/ajuda/acesso";
import { ajudaDaPessoa } from "@/lib/ajuda/acessoServidor";
import { videoDoArtigo } from "@/lib/ajuda/videos";
import { montarTutorialDaEquipe } from "@/lib/tutorial/servidor";
import { BotaoVerTutorial } from "@/components/tutorial/TutorialDoPrimeiroAcesso";
import { concluirTutorialDaEquipe } from "@/app/(app)/tutorial-actions";
import { buscarArtigosDaAjuda } from "./actions";

/**
 * O endereço do passo a passo da tela, se ela tem artigo, e o vídeo do artigo,
 * se já tem (05/10/2026). O vídeo toca no artigo; na central, o cartão da tela
 * só ganha a etiqueta "Vídeo" (08/10/2026).
 */
function ajudaDaTela(codigo: string | undefined, caminho: string, abre: ReadonlySet<string>): Pick<TelaDaAjuda, "artigo" | "video"> {
  const artigo = (codigo ? artigoDaChave(codigo) : null) ?? (caminho.startsWith("/") ? artigoDoCaminho(caminho) : null);
  if (!artigo || !podeLerOArtigo(artigo, abre)) return {};
  return { artigo: `/ajuda/${encodeURIComponent(artigo.chave)}`, video: videoDoArtigo(artigo.chave) ?? undefined };
}

/**
 * Central de ajuda (30/09) — o destino do "?" da topbar.
 *
 * Primeira versão da base de conhecimento decidida no mesmo dia: dentro do
 * Connect, por setor, com busca. As telas seguem a regra do menu
 * (`lib/ajuda/acesso.ts`), a mesma da Ceci e do "?": a central nunca mostra
 * tela que a pessoa não abre, nem a que saiu do menu.
 * Os artigos passo a passo de cada tela entraram em 02/10, e os vídeos deles
 * (`lib/ajuda/videos.ts`) em 05/10, numa seção própria no topo.
 */
export default async function AjudaPage() {
  const ctx = await getAuthContext();
  // O tutorial do primeiro acesso, para rever (13/10/2026): os mesmos passos que a pessoa viu.
  const [{ estados, abre }, { labels, colors }, tutorial] = await Promise.all([
    ajudaDaPessoa(ctx),
    getSectorMaps(ctx.tenantId),
    montarTutorialDaEquipe(ctx),
  ]);

  const porSetor = new Map<string, TelaDaAjuda[]>();
  for (const m of modulosDosSetores(estados, abre)) {
    // A tela de mais de um setor entra uma vez, no setor da pessoa (21/10/2026).
    const setor = setorParaMostrar(m.sectorCodes, ctx);
    const lista = porSetor.get(setor) ?? [];
    const caminho = getModuleRoute(m.code) ?? `/setor/${m.sectorCode}/${m.code}`;
    lista.push({
      chave: m.code,
      titulo: m.label,
      caminho,
      descricao: m.description,
      codigo: m.code,
      ...ajudaDaTela(m.code, caminho, abre),
    });
    porSetor.set(setor, lista);
  }

  // Com setor ativo, ele vem primeiro: é o que a pessoa está fazendo agora.
  const codigos = Array.from(porSetor.keys()).sort((a, b) =>
    a === ctx.activeSector ? -1 : b === ctx.activeSector ? 1 : (labels[a] ?? a).localeCompare(labels[b] ?? b, "pt-BR")
  );
  const setores: SetorDaAjuda[] = codigos.map((code) => ({
    code,
    rotulo: labels[code] ?? code,
    cor: colors[code] ?? "#586577",
    telas: porSetor.get(code)!,
  }));

  // "Quadros" (até 14/10/2026, "Espaços") é por setor: aponta para o do setor
  // ativo (ou o primeiro que a pessoa enxerga); sem nenhum, sai da lista. Achada
  // pelo caminho, e não pelo nome, para o nome poder mudar sem quebrar isto.
  const setorDosQuadros = ctx.activeSector ?? codigos[0] ?? null;
  const gerais: TelaDaAjuda[] = telasGeraisDaPessoa(TELAS_GERAIS, { abre, configura: abreConfiguracoes(ctx) }).flatMap((t): TelaDaAjuda[] => {
    if (t.tela === "Ajuda") return [];
    if (t.caminho === CAMINHO_DOS_QUADROS) {
      const caminho = `/setor/${setorDosQuadros}`;
      return setorDosQuadros ? [{ chave: t.tela, titulo: t.tela, caminho, descricao: t.descricao, ...ajudaDaTela(undefined, caminho, abre) }] : [];
    }
    return [{ chave: t.tela, titulo: t.tela, caminho: t.caminho, descricao: t.descricao, codigo: t.modulo, ...ajudaDaTela(t.modulo, t.caminho, abre) }];
  });

  return (
    <PageContainer>
      <PageHeader
        title="Ajuda"
        action={<BotaoVerTutorial tutorial={tutorial} concluir={concluirTutorialDaEquipe} />}
      />
      <CentralDeAjuda gerais={gerais} setores={setores} buscarArtigos={buscarArtigosDaAjuda} />
    </PageContainer>
  );
}
