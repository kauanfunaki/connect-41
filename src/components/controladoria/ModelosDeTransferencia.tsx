"use client";

import { useRouter } from "next/navigation";
import { ListChecks, Pencil, Trash2 } from "lucide-react";
import { CascoDaTabela, contarItens } from "@/components/shared/CascoDaTabela";
import { CabecalhoDeAcoes, Cartao, CartoesNoCelular, COLUNA_PELO_CONTEUDO, InfoDoCartao, PeDoCartao, TabelaNoDesktop, TextoDaCelula, TopoDoCartao } from "@/components/shared/ListaResponsiva";
import { ListaComTitulo } from "@/components/shared/ListaComTitulo";
import { Button } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/EmptyState";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { excluirModelo, restaurarModelo } from "@/app/(app)/controladoria/modelos-actions";
import type { HandoffTemplate } from "@/lib/handoffTemplates";
import { JanelaDoModelo } from "./JanelaDoModelo";

export type SetorNaTela = { value: string; label: string; color: string };
/** O modelo com os setores já achados no escritório (o código de cada um). */
export type ModeloNaTela = Omit<HandoffTemplate, "setores"> & { setores: { setor: string; tarefas: string[] }[]; usos: number };

const TELA = "/controladoria/modelos";
const vazio = <span className="text-fg-muted">—</span>;

/** A lista dos modelos de transferência do escritório (17/12/2026, FUN-1439). */
export function ModelosDeTransferencia({
  modelos,
  excluidos,
  setores,
  podeAdministrar,
  aberto,
}: {
  modelos: ModeloNaTela[];
  excluidos: ModeloNaTela[];
  setores: SetorNaTela[];
  podeAdministrar: boolean;
  /** "novo", a chave do modelo em edição, ou nada. */
  aberto: string | null;
}) {
  const router = useRouter();
  const toast = useToast();
  const { dialog, requestConfirm } = useConfirm();
  const emEdicao = modelos.find((m) => m.key === aberto) ?? null;
  const fechar = () => router.replace(TELA, { scroll: false });

  const nomesDosSetores = (m: ModeloNaTela) => m.setores.map((s) => setores.find((o) => o.value === s.setor)?.label ?? s.setor).join(", ");
  const contrato = (m: ModeloNaTela) => (m.exigeContrato ? <Selo tom="marca">Obrigatório</Selo> : null);

  const excluir = (m: ModeloNaTela) =>
    requestConfirm(
      {
        title: `Excluir o modelo “${m.label}”?`,
        description: "Ele sai da nova transferência. As já enviadas não mudam, e dá para restaurar em “Modelos excluídos”.",
        confirmLabel: "Excluir",
        destructive: true,
      },
      async () => {
        const r = await excluirModelo(m.key);
        if (!r.ok) throw new Error(r.erro);
        toast.success("Modelo excluído.");
        router.refresh();
      }
    );

  async function restaurar(m: ModeloNaTela) {
    const r = await restaurarModelo(m.key);
    if (!r.ok) return toast.error(r.erro);
    toast.success("Modelo restaurado.");
    router.refresh();
  }

  const acoes = (m: ModeloNaTela) => (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <Button variant="secondary" size="xs" href={`${TELA}?modelo=${encodeURIComponent(m.key)}`} scroll={false} aria-label={`Editar o modelo ${m.label}`}>
        <Pencil size={11} aria-hidden /> Editar
      </Button>
      <MenuDeMaisAcoes fechaAoEscolher rotulo={`Mais ações do modelo ${m.label}`}>
        <ItemDoMenu icone={<Trash2 size={14} />} danger onClick={() => excluir(m)}>
          Excluir
        </ItemDoMenu>
      </MenuDeMaisAcoes>
    </span>
  );

  return (
    <>
      <CascoDaTabela contagem={contarItens(modelos.length, "modelo", "modelos")}>
        {modelos.length === 0 ? (
          <EmptyState icon={<ListChecks />} title="Nenhum modelo de transferência" description="Sem modelo, quem abre a transferência escreve o assunto em “Outro assunto” e escolhe os setores." />
        ) : (
          <>
            <CartoesNoCelular className="p-2">
              {modelos.map((m) => (
                <Cartao key={m.key}>
                  <TopoDoCartao nome={m.label} />
                  <InfoDoCartao>{nomesDosSetores(m) || "Quem pede escolhe os setores"}</InfoDoCartao>
                  <InfoDoCartao>{[contarItens(m.campos.length, "pergunta", "perguntas"), `${m.usos} ${m.usos === 1 ? "uso" : "usos"}`].join(" · ")}</InfoDoCartao>
                  <PeDoCartao>
                    {m.exigeContrato && <Selo tom="marca">Exige o contrato</Selo>}
                    {podeAdministrar && <span className="ml-auto">{acoes(m)}</span>}
                  </PeDoCartao>
                </Cartao>
              ))}
            </CartoesNoCelular>
            <TabelaNoDesktop padrao>
              <table className="w-full min-w-4xl">
                <thead>
                  <tr>
                    <th>Modelo</th>
                    <th>Setores que recebem</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Perguntas</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Prazo</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Contrato</th>
                    <th className={COLUNA_PELO_CONTEUDO}>Usos</th>
                    {podeAdministrar && <CabecalhoDeAcoes />}
                  </tr>
                </thead>
                <tbody>
                  {modelos.map((m) => (
                    <tr key={m.key}>
                      <td>
                        <TextoDaCelula linhas={2} title={m.label} className="font-medium text-fg">
                          {m.label}
                        </TextoDaCelula>
                      </td>
                      <td>
                        {m.setores.length > 0 ? (
                          <TextoDaCelula linhas={2} title={nomesDosSetores(m)}>
                            {nomesDosSetores(m)}
                          </TextoDaCelula>
                        ) : (
                          <span className="text-fg-muted">Quem pede escolhe</span>
                        )}
                      </td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.campos.length || vazio}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{m.prazo ? "Pede" : vazio}</td>
                      <td className={COLUNA_PELO_CONTEUDO}>{contrato(m) ?? vazio}</td>
                      <td className={`${COLUNA_PELO_CONTEUDO} tabular-nums`}>{m.usos}</td>
                      {podeAdministrar && <td className={COLUNA_PELO_CONTEUDO}>{acoes(m)}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            </TabelaNoDesktop>
          </>
        )}
      </CascoDaTabela>

      {podeAdministrar && excluidos.length > 0 && (
        <ListaComTitulo className="mt-5" titulo="Modelos excluídos" contagem={excluidos.length} rotuloDaContagem={contarItens(excluidos.length, "modelo excluído", "modelos excluídos")}>
          <ul className="divide-y divide-border">
            {excluidos.map((m) => (
              <li key={m.key} className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5">
                <span className="min-w-0 text-ui text-fg-secondary wrap-anywhere">{m.label}</span>
                <Button type="button" variant="secondary" size="xs" onClick={() => restaurar(m)} aria-label={`Restaurar o modelo ${m.label}`}>
                  Restaurar
                </Button>
              </li>
            ))}
          </ul>
        </ListaComTitulo>
      )}

      {podeAdministrar && (aberto === "novo" || emEdicao) && <JanelaDoModelo key={aberto} modelo={emEdicao} setores={setores} aoFechar={fechar} />}
      {dialog}
    </>
  );
}
