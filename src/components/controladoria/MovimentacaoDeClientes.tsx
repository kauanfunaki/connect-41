"use client";

import { useState, type ReactNode } from "react";
import { Users } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, Cartao, CartoesNoCelular, COLUNA_PELO_CONTEUDO, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { EmpresaNaCelula } from "@/components/shared/EmpresaNaCelula";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { Selo } from "@/components/ui/Selo";
import { rotuloDoMotivo, tempoComoCliente } from "@/lib/controladoria/clientes";
import type { LinhaDaMovimentacao } from "@/lib/controladoria/clientesServidor";
import { diaBR } from "@/lib/controladoria/datas";
import { moeda } from "@/lib/honorarios/rotulos";
import { JanelaDaSaida } from "./JanelaDaSaida";

const Tipo = ({ l }: { l: LinhaDaMovimentacao }) => <Selo tom={l.tipo === "entrada" ? "sucesso" : "perigo"}>{l.tipo === "entrada" ? "Entrou" : "Saiu"}</Selo>;
const ficou = (l: LinhaDaMovimentacao) => (l.tipo === "saida" && l.desde && l.data ? tempoComoCliente(l.desde, l.data) : null);
const vazio = <span className="text-fg-muted">—</span>;

/** As entradas e saídas do período, da mais nova para a mais antiga (17/12/2026, FUN-1429). */
export function MovimentacaoDeClientes({ linhas, podeAgir, verHonorarios, filtros }: { linhas: LinhaDaMovimentacao[]; podeAgir: boolean; verHonorarios: boolean; filtros: ReactNode }) {
  const [aberta, setAberta] = useState<LinhaDaMovimentacao | null>(null);
  const editar = (l: LinhaDaMovimentacao) =>
    podeAgir && l.tipo === "saida" ? (
      <Button type="button" variant="secondary" size="xs" onClick={() => setAberta(l)} aria-label={`Editar a saída de ${l.nome}`}>
        Editar
      </Button>
    ) : null;
  const motivo = (l: LinhaDaMovimentacao) => [rotuloDoMotivo(l.motivo) ?? (l.tipo === "saida" ? "Falta informar" : null), l.observacao].filter(Boolean).join(". ");
  return (
    <>
      <CascoDaTabela contagem={contarItens(linhas.length, "movimento", "movimentos")} filtros={filtros}>
        {linhas.length === 0 ? (
          <EmptyState icon={<Users />} title="Nenhuma entrada ou saída no período" description="O registro começa quando a situação da empresa muda no cadastro. Aumente o período ou complete as saídas antigas." />
        ) : (
          <>
            <CartoesNoCelular className="p-2">
              {linhas.map((l) => (
                <Cartao key={l.movimentoId}>
                  <TopoDoCartao nome={l.nome} valor={verHonorarios && l.honorario !== null ? moeda(l.honorario) : undefined} />
                  <InfoDoCartao>{[l.data && diaBR(l.data), ficou(l) && `ficou ${ficou(l)}`].filter(Boolean).join(" · ")}</InfoDoCartao>
                  {motivo(l) && <InfoDoCartao>{motivo(l)}</InfoDoCartao>}
                  <PeDoCartao>
                    <Tipo l={l} />
                    <span className="ml-auto">{editar(l)}</span>
                  </PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-4xl">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Movimento</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Data</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Ficou</th>
                    {verHonorarios && <th className={COLUNA_PELO_CONTEUDO}>Honorário</th>}
                    <th>Motivo</th>
                    <CabecalhoDeAcoes />
                  </tr>
                </thead>
                <tbody>
                  {linhas.map((l) => (
                    <tr key={l.movimentoId}>
                      <td>
                        <EmpresaNaCelula nome={l.nome} logoUrl={l.logoUrl} href={`/empresas/${l.companyId}`} className="max-w-72" />
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>
                        <Tipo l={l} />
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{l.data ? diaBR(l.data) : vazio}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{ficou(l) ?? vazio}</td>
                      {verHonorarios && <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{l.honorario === null ? vazio : moeda(l.honorario)}</td>}
                      <td>
                        {motivo(l) ? (
                          <TextoDaCelula linhas={2} title={motivo(l)}>
                            {motivo(l)}
                          </TextoDaCelula>
                        ) : (
                          vazio
                        )}
                      </td>
                      <td className={COLUNA_PELO_CONTEUDO}>{editar(l) ?? vazio}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>
      {aberta && <JanelaDaSaida linha={aberta} aoFechar={() => setAberta(null)} />}
    </>
  );
}
