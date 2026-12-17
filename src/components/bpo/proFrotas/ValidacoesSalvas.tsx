"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Archive, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { EmptyState } from "@/components/ui/EmptyState";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, COLUNA_PELO_CONTEUDO, TabelaPadrao, TextoDaCelula } from "@/components/shared/ListaResponsiva";
import { formatDateBR, formatMoney } from "@/lib/contabil-core/extratoSispag/money";
import { formatarNumero } from "@/lib/format";
import type { ValidacaoNaLista } from "@/lib/bpo/proFrotas/servidor";

export type ValidacaoDaTela = Omit<ValidacaoNaLista, "salvaEm"> & { salvaEm: string };

const n0 = (n: number) => formatarNumero(n, 0);

/** As validações salvas da empresa: abrir para consultar ou excluir. */
export function ValidacoesSalvas({ validacoes, hrefBase, podeExcluir }: { validacoes: ValidacaoDaTela[]; hrefBase: string; podeExcluir: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [excluir, setExcluir] = useState<ValidacaoDaTela | null>(null);
  const [pendente, setPendente] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  async function confirmar() {
    if (!excluir) return;
    setPendente(true);
    setErro(null);
    const resp = await fetch(`/api/pro-frotas/validacoes/${excluir.id}`, { method: "DELETE" }).catch(() => null);
    const corpo = (await resp?.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    setPendente(false);
    if (!corpo?.ok) return setErro(corpo?.error ?? "Não deu para excluir. Tente de novo.");
    setExcluir(null);
    toast.success("Validação excluída.");
    router.refresh();
  }

  return (
    <>
      <CascoDaTabela contagem={contarItens(validacoes.length, "validação", "validações")}>
        {validacoes.length === 0 ? (
          <EmptyState icon={<Archive />} title="Nenhuma validação salva" description="Ao salvar uma validação, as notas cobradas nela deixam de aparecer como pendentes nas próximas." />
        ) : (
          <TabelaPadrao>
            <table className="w-full">
              <thead>
                <tr>
                  <th className={COLUNA_PELO_CONTEUDO}>Período até</th>
                  <th>Planilha</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Cobrado</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Idênticas</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Para conferir</th>
                  <th className={`${COLUNA_PELO_CONTEUDO} text-right`}>Sem nota</th>
                  <th className={COLUNA_PELO_CONTEUDO}>Salva em</th>
                  {podeExcluir && <CabecalhoDeAcoes />}
                </tr>
              </thead>
              <tbody>
                {validacoes.map((v) => {
                  const s = v.resumo;
                  return (
                    <tr key={v.id}>
                      <td className="whitespace-nowrap">
                        <Button href={`${hrefBase}&validacao=${v.id}`} variant="link" size="sm">
                          {formatDateBR(v.periodEnd)}
                        </Button>
                      </td>
                      <td>
                        <TextoDaCelula>{v.planilhas}</TextoDaCelula>
                      </td>
                      <td className="whitespace-nowrap text-right tabular-nums">{formatMoney(s.total)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{n0(s.identical.notas)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{n0(s.divergent.notas + s.divergentGroup.notas + s.cancelled.notas + s.disregarded.notas)}</td>
                      <td className="whitespace-nowrap text-right tabular-nums">{n0(s.notFound.notas)}</td>
                      <td className="whitespace-nowrap">
                        {v.salvaEm}
                        {v.por && <span className="block text-micro text-fg-muted">{v.por}</span>}
                      </td>
                      {podeExcluir && (
                        <td className="text-right">
                          <MenuDeMaisAcoes fechaAoEscolher rotulo={`Ações da validação até ${formatDateBR(v.periodEnd)}`}>
                            <ItemDoMenu
                              danger
                              icone={<Trash2 size={14} />}
                              onClick={() => {
                                setErro(null);
                                setExcluir(v);
                              }}
                            >
                              Excluir
                            </ItemDoMenu>
                          </MenuDeMaisAcoes>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </TabelaPadrao>
        )}
      </CascoDaTabela>
      <ConfirmDialog
        open={excluir !== null}
        title="Excluir a validação?"
        description={excluir ? `A validação até ${formatDateBR(excluir.periodEnd)} sai da lista, e as notas cobradas nela voltam a aparecer como não cobradas nos próximos períodos.` : undefined}
        confirmLabel="Excluir"
        destructive
        pending={pendente}
        error={erro}
        onConfirm={confirmar}
        onCancel={() => setExcluir(null)}
      />
    </>
  );
}
