import { notFound } from "next/navigation";
import { CircleCheck, FileText, Gift, Puzzle, TriangleAlert } from "lucide-react";
import { PageContainer } from "@/components/shared/PageContainer";
import { AbasDeLink, type AbaDeLink } from "@/components/ui/AbasDeLink";
import { FaixaDeTotais, type ItemDeTotal } from "@/components/ui/FaixaDeTotais";
import { CabecalhoDaAcademia } from "@/components/academia/CabecalhoDaAcademia";
import { LugarDaAcao } from "@/components/shared/AcaoNoAlto";
import { TextosDaAcademia } from "@/components/academia/admin/TextosDaAcademia";
import { QuestoesDaAcademia } from "@/components/academia/admin/QuestoesDaAcademia";
import { PremioDoMes } from "@/components/academia/admin/PremioDoMes";
import { abrirAcademia, ativosDoBanco, listarQuestoes, listarTextos, premiosDosMeses } from "@/lib/academia/servidor";
import { mesAnterior, mesDoInstante, nomeDoMes, podeExcluirDoBanco } from "@/lib/academia/regras";
import { premiosQueAparecem } from "@/lib/academia/premio";
import type { PremiosDoMesNaAdministracao } from "@/lib/academia/tipos";
import { ativosEmTexto, faltaCadastrar, faltaEmDetalhe, faltaEmTexto, totalDeAtivos, type AtivosPorNivel, type Banco } from "@/lib/academia/saude";

type Aba = "textos" | "questoes" | "premio";
// Abas no desenho do app (02/12/2026, MEL-976): eram um seletor de segmentos
// trocando a tela, com outro desenho que o das abas da Academia logo acima.
const ABAS: AbaDeLink[] = [
  { chave: "textos", rotulo: "Textos de digitação", icone: <FileText />, href: "/academia/admin?aba=textos" },
  { chave: "questoes", rotulo: "Questões de lógica", icone: <Puzzle />, href: "/academia/admin?aba=questoes" },
  { chave: "premio", rotulo: "Prêmio do mês", icone: <Gift />, href: "/academia/admin?aba=premio" },
];

/** O próximo mês ("AAAA-MM"). */
function mesSeguinte(mes: string): string {
  const [a, m] = mes.split("-").map(Number);
  return m === 12 ? `${a + 1}-01` : `${a}-${String(m + 1).padStart(2, "0")}`;
}

const maiuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/**
 * A faixa do painel de saúde (7B): os ativos de cada banco por nível, o que
 * está abaixo do mínimo (em âmbar) e o prêmio do mês, com o do mês seguinte
 * embaixo. Cada cartão abre a aba do que mostra.
 */
function itensDaSaude(ativos: Record<Banco, AtivosPorNivel>, premios: Record<string, PremiosDoMesNaAdministracao>, atual: string, seguinte: string): ItemDeTotal[] {
  const falta = faltaCadastrar(ativos);
  // Só o prêmio ligado conta (MEL-1143): desligado, o texto fica guardado e não aparece.
  const doMes = (m: string) => {
    const p = premios[m];
    const { podio, evolucao } = premiosQueAparecem(p ? { texto: p.podio, textoEvolucao: p.evolucao, podioLigado: p.podioLigado, evolucaoLigada: p.evolucaoLigada } : null);
    return podio || evolucao || "";
  };
  const premio = doMes(atual);
  const proximo = doMes(seguinte);
  return [
    { rotulo: "Textos ativos", valor: String(totalDeAtivos(ativos.textos)), detalhe: ativosEmTexto(ativos.textos), icone: <FileText />, href: "/academia/admin?aba=textos" },
    { rotulo: "Questões ativas", valor: String(totalDeAtivos(ativos.questoes)), detalhe: ativosEmTexto(ativos.questoes), icone: <Puzzle />, href: "/academia/admin?aba=questoes" },
    falta.length
      ? {
          rotulo: "Falta cadastrar",
          valor: faltaEmTexto(falta[0]),
          detalhe: `${faltaEmDetalhe(falta[0])}${falta.length > 1 ? ` · mais ${falta.length - 1} ${falta.length === 2 ? "nível" : "níveis"}: ${falta.slice(1).map(faltaEmTexto).join(", ")}` : ""}`,
          tom: "text-warning-fg",
          icone: <TriangleAlert />,
          href: `/academia/admin?aba=${falta[0].banco}`,
        }
      : { rotulo: "Falta cadastrar", valor: "Nada", detalhe: "Todos os níveis no mínimo", tom: "text-success-fg", icone: <CircleCheck /> },
    {
      rotulo: `Prêmio de ${nomeDoMes(atual)}`,
      valor: premio || "Sem prêmio",
      detalhe: proximo ? `${maiuscula(nomeDoMes(seguinte))}: ${proximo}` : `${maiuscula(nomeDoMes(seguinte))} ainda sem prêmio`,
      tom: premio ? undefined : "text-fg-muted",
      icone: <Gift />,
      href: "/academia/admin?aba=premio",
    },
  ];
}

/**
 * A administração da Academia (10/11/2026, pedido do Kauan): textos, questões
 * (com imagens) e o prêmio do mês. Só Administrador, Super Admin e a
 * coordenação da Tech; os outros recebem 404, como em toda tela que não abrem.
 *
 * Ajustes Gerais 7B (MEL-971, 02/12/2026 — alternativa A "Painel de saúde"):
 * a faixa de totais no topo, e as listas com "Sorteado" e "Média".
 */
export default async function AdminDaAcademiaPage({ searchParams }: { searchParams: Promise<{ aba?: string }> }) {
  const [{ aba: pedida }, { ctx, podeAdministrar }] = await Promise.all([searchParams, abrirAcademia()]);
  if (!podeAdministrar) notFound();
  const aba: Aba = pedida === "questoes" || pedida === "premio" ? pedida : "textos";
  const atual = mesDoInstante();
  const seguinte = mesSeguinte(atual);
  // O prêmio se define para o mês de agora, o seguinte (para anunciar antes) e o anterior (para corrigir).
  const meses = [atual, seguinte, mesAnterior(atual)];
  const [ativos, premios, textos, questoes] = await Promise.all([
    ativosDoBanco(ctx.tenantId),
    premiosDosMeses(ctx.tenantId, meses),
    aba === "textos" ? listarTextos(ctx.tenantId) : null,
    aba === "questoes" ? listarQuestoes(ctx.tenantId) : null,
  ]);

  return (
    <PageContainer>
      <CabecalhoDaAcademia ativa="admin" podeAdministrar acao={<LugarDaAcao />} />
      <FaixaDeTotais itens={itensDaSaude(ativos, premios, atual, seguinte)} />
      <AbasDeLink aria-label="O que administrar" ativa={aba} abas={ABAS} />
      {textos && <TextosDaAcademia textos={textos} podeExcluir={podeExcluirDoBanco(ctx)} />}
      {questoes && <QuestoesDaAcademia questoes={questoes} podeExcluir={podeExcluirDoBanco(ctx)} />}
      {aba === "premio" && <PremioDoMes premios={premios} meses={meses} />}
    </PageContainer>
  );
}
