// A aba "Atestados e faltas" de DP › Colaboradores (08/12/2026, decisão do
// Kauan no DP único, MIG-1173: "é feito dentro do DP, precisa ter uma forma de
// verificar isso por lá"). Desde 09/12/2026 (MEL-1280, escolhas A1, A2, X9, X10
// e X12 da página de opções do DP) a lista do período é o casco da lista: o
// período, o Filtros por colaborador e tipo, e o "+ Lançar", que abre a janela
// do atestado ou da falta (o mesmo do "⋯ › Lançar atestado" da lista de
// colaboradores). A linha leva o arquivo do atestado e o Excluir no "⋯". As
// regras estão em src/lib/dp2/ausencias.ts.

import { CalendarX2 } from "lucide-react";
import { AcaoNoAlto } from "@/components/shared/AcaoNoAlto";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { FiltrosDaTela } from "@/components/shared/FiltrosDaTela";
import { TabelaPadrao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { PilulaDePeriodo } from "@/components/shared/PilulasDeData";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { JanelaDeAtestadoOuFalta } from "@/components/dp2/JanelaDeAtestadoOuFalta";
import { MenuDeAcoesDaLinha, type ItemDaLinha } from "@/components/dp2/MenuDeAcoesDaLinha";
import { getPrisma } from "@/lib/prisma";
import { periodoPadraoDaLista, periodoPorExtensoDaAusencia, rotuloDaAusencia, TETO_DO_ARQUIVO_DO_ATESTADO_MB } from "@/lib/dp2/ausencias";
import { excluirAusenciaAction, registrarAusenciaAction } from "@/app/(app)/dp/acoes/ausencias";

const ehData = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function AtestadosEFaltas({
  tenantId,
  companyId,
  podeAgir,
  semFolha = null,
  verCid,
  pessoas,
  hoje,
  de: dePedido,
  ate: atePedido,
  colaborador,
  tipo,
}: {
  tenantId: string;
  companyId: string;
  podeAgir: boolean;
  /** Só pelo "Também em…" (08/12/2026, BUG-1273): o lançamento aparece desabilitado, com este motivo. */
  semFolha?: string | null;
  /** O CID é dado de saúde: só com a permissão de dados médicos. */
  verCid: boolean;
  /** Os colaboradores ativos com contrato no DP, para o lançamento. */
  pessoas: { id: string; nome: string }[];
  hoje: string;
  de?: string;
  ate?: string;
  /** O filtro por colaborador; é também quem já vem escolhido na janela (X14). */
  colaborador?: string;
  /** O filtro por tipo: ATESTADO, FALTA, FALTA_ABONADA. */
  tipo?: string;
}) {
  const padrao = periodoPadraoDaLista(hoje);
  const de = ehData(dePedido) ? dePedido : padrao.de;
  const ate = ehData(atePedido) && atePedido >= de ? atePedido : ehData(dePedido) ? de : padrao.ate;
  let lancamentos: { id: string; tipo: string; inicio: Date; fim: Date; abonada: boolean; cid: string | null; motivo: string | null; documentoId: string | null; personId: string; person: { name: string } }[] = [];
  let disponivel = true;
  try {
    lancamentos = await getPrisma().dp2Ausencia.findMany({
      where: { tenantId, companyId, inicio: { lte: new Date(`${ate}T00:00:00Z`) }, fim: { gte: new Date(`${de}T00:00:00Z`) } },
      select: { id: true, tipo: true, inicio: true, fim: true, abonada: true, cid: true, motivo: true, documentoId: true, personId: true, person: { select: { name: true } } },
      orderBy: [{ inicio: "desc" }, { createdAt: "desc" }],
      take: 300,
    });
  } catch (err) {
    // Sem a tabela (deploy antes da migration): a aba diz e o resto da tela abre.
    console.error("[dp2] atestados e faltas", err);
    disponivel = false;
  }
  const tipoDe = (l: { tipo: string; abonada: boolean }) => (l.tipo === "ATESTADO" ? "ATESTADO" : l.abonada ? "FALTA_ABONADA" : "FALTA");
  const doColaborador = lancamentos.filter((l) => !colaborador || l.personId === colaborador);
  const visiveis = doColaborador.filter((l) => !tipo || tipoDe(l) === tipo);
  const contar = (t: string) => doColaborador.filter((l) => tipoDe(l) === t).length;
  const nomes = new Map(lancamentos.map((l) => [l.personId, l.person.name]));
  for (const p of pessoas) nomes.set(p.id, p.nome);

  const lancar =
    (podeAgir || semFolha) && disponivel && pessoas.length > 0 ? (
      <JanelaDeAtestadoOuFalta acao={registrarAusenciaAction} companyId={companyId} pessoas={pessoas} tetoDoArquivoMb={TETO_DO_ARQUIVO_DO_ATESTADO_MB} personIdInicial={colaborador} bloqueado={podeAgir ? null : semFolha} comBotao />
    ) : null;

  return (
    <CascoDaTabela
      contagem={disponivel ? contarItens(visiveis.length, "lançamento", "lançamentos") : undefined}
      filtros={
        <FiltrosDaTela
          naBarra
          campos={[
            { chave: "colaborador", rotulo: "Colaborador", vazioLabel: "Todos", opcoes: [...nomes].map(([id, nome]) => ({ value: id, label: nome })).sort((a, b) => a.label.localeCompare(b.label)) },
            {
              chave: "tipo",
              rotulo: "Tipo",
              vazioLabel: "Todos",
              opcoes: [
                { value: "ATESTADO", label: "Atestado", n: contar("ATESTADO") },
                { value: "FALTA", label: "Falta injustificada", n: contar("FALTA") },
                { value: "FALTA_ABONADA", label: "Falta abonada", n: contar("FALTA_ABONADA") },
              ],
            },
          ]}
        />
      }
      acoes={
        <>
          <PilulaDePeriodo de={de} ate={ate} nomeDe="ausDe" nomeAte="ausAte" />
          {lancar && <AcaoNoAlto>{lancar}</AcaoNoAlto>}
        </>
      }
    >
      {!disponivel ? (
        <EmptyState icon={<CalendarX2 />} title="Ainda não dá para lançar" description="Falta atualizar o banco (migration)." />
      ) : visiveis.length === 0 ? (
        <EmptyState
          icon={<CalendarX2 />}
          title={`Nenhum atestado ou falta em ${periodoPorExtensoDaAusencia(de, ate)}`}
          description="O atestado e a falta abonada não descontam e contam como ausência na Academia e no Meu dia. A falta injustificada desconta 1 dia na competência do mês."
        />
      ) : (
        <TabelaPadrao>
          <table className="w-full min-w-3xl">
            <thead>
              <tr>
                <th>Colaborador</th>
                <th className={COLUNA_PELO_CONTEUDO}>Tipo</th>
                <th className={COLUNA_PELO_CONTEUDO}>Período</th>
                <th className={COLUNA_PELO_CONTEUDO}>CID</th>
                <th>Motivo</th>
                <CabecalhoDeAcoes />
              </tr>
            </thead>
            <tbody>
              {visiveis.map((l) => {
                const inicio = iso(l.inicio);
                const fim = iso(l.fim);
                const injustificada = l.tipo === "FALTA" && !l.abonada;
                const itens: ItemDaLinha[] = [];
                if (l.documentoId) itens.push({ tipo: "link", rotulo: "Baixar o atestado", href: `/api/documents/${l.documentoId}` });
                if (podeAgir)
                  itens.push({
                    tipo: "acao",
                    rotulo: "Excluir",
                    perigo: true,
                    acao: excluirAusenciaAction,
                    campos: { ausenciaId: l.id },
                    confirmar: {
                      titulo: "Excluir o lançamento?",
                      texto: injustificada
                        ? "A falta sai da ficha e o dia sai da rubrica de faltas da competência (se ela não estiver fechada). Calcule a folha de novo."
                        : "Sai da ficha do colaborador e deixa de contar como ausência. O arquivo do atestado continua nos documentos da pessoa.",
                      rotulo: "Excluir",
                    },
                  });
                return (
                  <tr key={l.id}>
                    <td>{l.person.name}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={injustificada ? "perigo" : l.tipo === "ATESTADO" ? "marca" : "neutro"}>{rotuloDaAusencia({ tipo: l.tipo, abonada: l.abonada, inicio, fim })}</Selo>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{periodoPorExtensoDaAusencia(inicio, fim)}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{!l.cid ? <span className="text-fg-muted">—</span> : verCid ? l.cid : <span className="text-fg-muted">Restrito</span>}</td>
                    <td>
                      <TextoDaCelula largura="max-w-72" title={l.motivo ?? undefined}>
                        {l.motivo ?? <span className="text-fg-muted">—</span>}
                      </TextoDaCelula>
                    </td>
                    <td className={`${COLUNA_PELO_CONTEUDO} text-right`}>
                      <MenuDeAcoesDaLinha itens={itens} rotulo={`Mais ações do lançamento de ${l.person.name}`} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </TabelaPadrao>
      )}
    </CascoDaTabela>
  );
}
