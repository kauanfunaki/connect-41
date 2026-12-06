import { redirect } from "next/navigation";
import { CircleCheck, CircleHelp, OctagonAlert } from "lucide-react";
import { abrirTelaDoModulo, podeNoModulo } from "@/lib/auth/modulo";
import { PageContainer } from "@/components/shared/PageContainer";
import { PageHeader } from "@/components/ui/PageHeader";
import { EmptyState } from "@/components/ui/EmptyState";
import { Aviso } from "@/components/ui/Aviso";
import { FaixaDeTotais } from "@/components/ui/FaixaDeTotais";
import { modoDoFiscal } from "@/lib/fiscal/motor/servidor";
import { prepararTelaDoMotor } from "@/lib/fiscal/motor/tela";
import { hrefDoProgressoPelaUrl } from "@/lib/fiscal/sped/mesDoFiscal";
import { hrefDoMotor, param } from "@/lib/fiscal/motor/url";
import { CAMINHO_DAS_QUESTOES, MODULO_DAS_QUESTOES, filtrarQuestoes, recorteDasQuestoes, resumoDasQuestoes, type RecorteDasQuestoes } from "@/lib/fiscal/sped/questoes";
import { lerQuestoes } from "@/lib/fiscal/sped/questoesServidor";
import { CascoDoMotor } from "@/components/fiscal/motor/CascoDoMotor";
import { ListaDeQuestoes, NovaQuestao } from "@/components/fiscal/sped/QuestoesFiscais";

export const dynamic = "force-dynamic";

const TITULO = "Questões fiscais";
const NUMERO = new Intl.NumberFormat("pt-BR");

/**
 * Questões fiscais do Fiscal (05/12/2026, MIG-1056): as perguntas ao fiscal,
 * abertas e respondidas, no recorte do alto (raiz, estabelecimento e
 * competência). Os números do alto filtram a lista; "Nova questão" abre a
 * janela, e cada linha abre o painel para responder ou reabrir. As questões
 * moram no Connect (a API do motor não as tem); a tela usa o motor só para o
 * recorte, como as outras do SPED.
 *
 * Desde 06/12/2026 (MEL-1132, seção 7 A) as questões da empresa no mês ficam
 * no Progresso, e este endereço leva para lá, com a empresa e a competência.
 * Esta lista continua com `todas=1`: é o "Ver todas as questões" do Progresso
 * (todos os estabelecimentos da raiz) e o aviso da Entrega.
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const params = await searchParams;
  if (param(params, "todas") !== "1") {
    await abrirTelaDoModulo("fiscal_painel");
    redirect(await hrefDoProgressoPelaUrl(params));
  }
  const { ctx } = await abrirTelaDoModulo(MODULO_DAS_QUESTOES);
  const tela = await modoDoFiscal(ctx) === "motor" ? await prepararTelaDoMotor(params) : null;
  if (!tela) return <PageContainer>
    <PageHeader title={TITULO} />
    <EmptyState title="Questões fiscais usa o motor SPED" description="A integração com o motor SPED ainda não está ligada neste escritório." />
  </PageContainer>;

  const { contexto, estabelecimento } = tela;
  const recorte = recorteDasQuestoes(param(params, "situacao"));
  const [pode, leitura] = await Promise.all([
    podeNoModulo(ctx, MODULO_DAS_QUESTOES, "agir"),
    contexto ? lerQuestoes(ctx.tenantId, { raiz: contexto.raiz, companyId: estabelecimento?.companyId ?? null, competencia: contexto.competencia }) : null,
  ]);
  const estabelecimentos = tela.mapa.visiveis.map((e) => ({ companyId: e.companyId, rotulo: `${e.companyNome} · ${e.uf}${e.matriz ? " · matriz" : ""}` }));
  const nova = contexto && leitura && !leitura.semTabela
    ? <NovaQuestao raiz={contexto.raiz} competencia={contexto.competencia} estabelecimentos={estabelecimentos} companyIdDoFiltro={estabelecimento?.companyId ?? null} pode={pode} />
    : null;
  const questoes = leitura?.questoes ?? [];
  const resumo = resumoDasQuestoes(questoes);
  // Clicar no número aceso volta para todas.
  const href = (r: RecorteDasQuestoes) => hrefDoMotor(CAMINHO_DAS_QUESTOES, contexto, { todas: 1, situacao: recorte === r ? null : r });

  return <PageContainer>
    <CascoDoMotor tela={tela} caminho={CAMINHO_DAS_QUESTOES} titulo={TITULO} acao={nova} semEscritaNoMotor>
      {leitura?.semTabela
        ? <Aviso tom="atencao">As questões fiscais ainda não estão disponíveis neste banco: falta aplicar a migration.</Aviso>
        : <div className="space-y-5">
          <FaixaDeTotais itens={[
            { rotulo: "Abertas", valor: NUMERO.format(resumo.abertas), icone: <CircleHelp />, tom: resumo.abertas ? "text-warning-fg" : undefined, href: href("abertas"), ativo: recorte === "abertas" },
            { rotulo: "Respondidas", valor: NUMERO.format(resumo.respondidas), icone: <CircleCheck />, tom: resumo.respondidas ? "text-success-fg" : undefined, href: href("respondidas"), ativo: recorte === "respondidas" },
            { rotulo: "Bloqueiam a entrega", valor: NUMERO.format(resumo.bloqueiam), icone: <OctagonAlert />, tom: resumo.bloqueiam ? "text-danger" : undefined, href: href("bloqueiam"), ativo: recorte === "bloqueiam" },
          ]} />
          <ListaDeQuestoes questoes={filtrarQuestoes(questoes, recorte)} total={questoes.length} pode={pode} />
        </div>}
    </CascoDoMotor>
  </PageContainer>;
}
