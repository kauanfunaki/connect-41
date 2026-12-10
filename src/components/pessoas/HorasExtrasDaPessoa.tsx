"use client";

import { useTransition, type ReactNode } from "react";
import { Check, Clock, RotateCcw, Trash2, X } from "lucide-react";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo, type TomDoSelo } from "@/components/ui/Selo";
import { ItemDoMenu } from "@/components/ui/Popover";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CartoesNoCelular, TabelaNoDesktop, Cartao, TopoDoCartao, InfoDoCartao, PeDoCartao, CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import type { AtualizacaoDaHoraExtra, OvertimeState } from "@/app/(app)/pessoas/[id]/horas-extras/actions";
import type { OvertimeStatus } from "@/generated/prisma/enums";
import { SITUACAO_DA_HORA_EXTRA } from "./rotulosDoDP";

/** O tom do selo de cada situação: âmbar no que pede ação, verde no aprovado, marca no que está na folha. */
const TOM_DA_HORA_EXTRA: Record<OvertimeStatus, TomDoSelo> = {
  LANCADO: "neutro",
  PENDENTE_APROVACAO: "atencao",
  APROVADO: "sucesso",
  // Reprovada é indeferida: neutro (2A, 08/10/2026).
  REPROVADO: "neutro",
  ENVIADO_FOLHA: "marca",
};

export type HoraExtraDaPessoa = {
  id: string;
  data: string;
  tipoDoDia: string;
  horas: string;
  justificativa: string | null;
  status: OvertimeStatus;
};

type Acoes = {
  atualizar: (personId: string, entryId: string, anterior: AtualizacaoDaHoraExtra, form: FormData) => Promise<AtualizacaoDaHoraExtra>;
  /** Só para o administrador (13/10/2026): sem ela, o Excluir não aparece. */
  excluir?: (personId: string, entryId: string) => Promise<OvertimeState>;
};

/**
 * As horas extras da pessoa, na ficha (09/12/2026, MEL-1280, escolha H3): a
 * linha mostra o selo da situação, e Aprovar, Reprovar e Excluir vão no "⋯" de
 * quem pode. Saiu o seletor de situação com "Atualizar" em cada linha, e
 * "Enviado para folha" deixou de ser escolha: é a marca do lançamento na
 * competência, gravada pela aprovação. Para tirar da folha, "Voltar para
 * pendente" (só com a competência aberta, como antes).
 */
export function HorasExtrasDaPessoa({
  personId,
  linhas,
  podeGerir,
  semFolha,
  acoes,
  barra,
}: {
  personId: string;
  linhas: HoraExtraDaPessoa[];
  podeGerir: boolean;
  semFolha: string | null;
  acoes: Acoes;
  /** O "+ Lançar horas extras" da barra. */
  barra?: ReactNode;
}) {
  return (
    <CascoDaTabela contagem={contarItens(linhas.length, "lançamento", "lançamentos")} acoes={barra}>
      {linhas.length === 0 ? (
        <EmptyState icon={<Clock />} title="Nenhuma hora extra lançada" description="As horas extras lançadas aqui ou em DP › Horas extras aparecem nesta lista, com a situação da aprovação." />
      ) : (
        <>
          <CartoesNoCelular>
            {linhas.map((l) => (
              <Cartao key={l.id}>
                <TopoDoCartao nome={l.data} valor={l.horas} />
                <InfoDoCartao>{l.tipoDoDia}</InfoDoCartao>
                {l.justificativa && <InfoDoCartao>{l.justificativa}</InfoDoCartao>}
                <PeDoCartao>
                  <Selo tom={TOM_DA_HORA_EXTRA[l.status]}>{SITUACAO_DA_HORA_EXTRA[l.status]}</Selo>
                  {podeGerir && <MenuDaHoraExtra personId={personId} linha={l} semFolha={semFolha} acoes={acoes} />}
                </PeDoCartao>
              </Cartao>
            ))}
          </CartoesNoCelular>
          <TabelaNoDesktop padrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Tipo do dia</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Horas extras</th>
                  <th>Justificativa</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Situação</th>
                  {podeGerir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {linhas.map((l) => (
                  <tr key={l.id}>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.data}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>{l.tipoDoDia}</td>
                    <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.horas}</td>
                    <td>{l.justificativa ? <TextoDaCelula>{l.justificativa}</TextoDaCelula> : <span className="text-fg-muted">—</span>}</td>
                    <td className={COLUNA_PELO_CONTEUDO}>
                      <Selo tom={TOM_DA_HORA_EXTRA[l.status]}>{SITUACAO_DA_HORA_EXTRA[l.status]}</Selo>
                    </td>
                    {podeGerir && (
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <MenuDaHoraExtra personId={personId} linha={l} semFolha={semFolha} acoes={acoes} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </TabelaNoDesktop>
        </>
      )}
    </CascoDaTabela>
  );
}

function MenuDaHoraExtra({ personId, linha, semFolha, acoes }: { personId: string; linha: HoraExtraDaPessoa; semFolha: string | null; acoes: Acoes }) {
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const [, iniciar] = useTransition();
  const s = linha.status;

  const trocar = (status: OvertimeStatus, feito: string) =>
    iniciar(async () => {
      const form = new FormData();
      form.set("status", status);
      const r = await acoes.atualizar(personId, linha.id, null, form);
      if (r && "error" in r) toast.error(r.error);
      // Aprovada, mas fora da folha (08/12/2026, MIG-1173): o percentual vem da convenção da empresa.
      else if (r && "aviso" in r) toast.success(`Aprovada, fora da folha. ${r.aviso}`);
      else toast.success(feito);
    });

  const bloqueio = semFolha ?? undefined;
  return (
    <>
      <MenuDeMaisAcoes align="right" width={240} sempreMenu>
        {({ close }) => (
          <>
            {(s === "LANCADO" || s === "PENDENTE_APROVACAO" || s === "REPROVADO") && (
              <ItemDoMenu icone={<Check />} disabled={!!semFolha} descricao={bloqueio} onClick={() => { close(); trocar("APROVADO", "Hora extra aprovada."); }}>
                Aprovar
              </ItemDoMenu>
            )}
            {s !== "REPROVADO" && (
              <ItemDoMenu
                icone={<X />}
                disabled={!!semFolha}
                descricao={bloqueio ?? (s === "ENVIADO_FOLHA" || s === "APROVADO" ? "Tira o lançamento da competência, se ela estiver aberta." : undefined)}
                onClick={() => { close(); trocar("REPROVADO", "Hora extra reprovada."); }}
              >
                Reprovar
              </ItemDoMenu>
            )}
            {(s === "APROVADO" || s === "ENVIADO_FOLHA" || s === "REPROVADO") && (
              <ItemDoMenu
                icone={<RotateCcw />}
                disabled={!!semFolha}
                descricao={bloqueio ?? (s === "REPROVADO" ? undefined : "Tira o lançamento da competência, se ela estiver aberta.")}
                onClick={() => { close(); trocar("PENDENTE_APROVACAO", "A hora extra voltou para pendente."); }}
              >
                Voltar para pendente
              </ItemDoMenu>
            )}
            {acoes.excluir && (
              <ItemDoMenu
                icone={<Trash2 />}
                danger
                disabled={!!semFolha}
                descricao={bloqueio}
                onClick={() => {
                  close();
                  const excluir = acoes.excluir!;
                  requestConfirm(
                    { title: "Excluir este lançamento?", description: s === "ENVIADO_FOLHA" ? "O lançamento sai também da competência do mês (se ela estiver aberta)." : undefined, destructive: true, confirmLabel: "Excluir" },
                    () => excluir(personId, linha.id),
                  );
                }}
              >
                Excluir
              </ItemDoMenu>
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {dialog}
    </>
  );
}
