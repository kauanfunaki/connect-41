"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { EyeOff, Pencil, Plus, Trash2 } from "lucide-react";
import { Aviso } from "@/components/ui/Aviso";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { Button } from "@/components/ui/Button";
import { FormFooter } from "@/components/ui/FormFooter";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { Modal } from "@/components/ui/Modal";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { NIVEIS, ROTULO_DO_NIVEL, type Nivel } from "@/lib/academia/regras";
import { ativosPorNivel, resumoDoNivel, type NomeDoBanco } from "@/lib/academia/saude";

// O banco da administração da Academia em blocos por nível (04/12/2026,
// Ajustes Gerais 2, ponto 15, alternativa A, MEL-1073): Fácil, Médio e Difícil,
// cada um num bloco que recolhe, com o resumo na linha ("24 ativas de 26",
// "faltam 6 para o mínimo de 20") e o "Nova no Fácil" que já abre o formulário
// no nível. Dentro, as ativas primeiro e a mais nova no alto (a ordem vem do
// servidor, `ordemDoBanco`). "Excluir…" fica no menu ⋯ da linha, com a janela
// que diz o que acontece com os resultados. Vale para os textos e as questões.

export type ItemDoBanco = { id: string; nivel: Nivel; ativo: boolean; doHub: boolean };

type Nome = NomeDoBanco;

export function BancoPorNivel<T extends ItemDoBanco>({
  itens,
  nome,
  minimo,
  cabecalho,
  linha,
  onNovo,
  onEditar,
  onLigar,
  podeExcluir,
  excluir,
  descrever,
}: {
  itens: readonly T[];
  nome: Nome;
  minimo: number;
  /** As colunas da tabela de cada nível (sem a de ações, que vem daqui). */
  cabecalho: React.ReactNode;
  /** As células de uma linha (sem a de ações). */
  linha: (item: T) => React.ReactNode;
  onNovo: (nivel: Nivel) => void;
  onEditar: (item: T) => void;
  /** Liga ou desliga pelo menu ⋯ (o mesmo do interruptor da linha). */
  onLigar: (item: T, ligado: boolean) => Promise<{ ok: true } | { erro: string }>;
  /** Só o Administrador e o Super Admin excluem (regra de 13/10/2026). */
  podeExcluir: boolean;
  excluir: (id: string) => Promise<{ ok: true } | { erro: string }>;
  /** O começo do texto ou o enunciado, na janela de excluir. */
  descrever: (item: T) => string;
}) {
  const [aExcluir, setAExcluir] = useState<T | null>(null);
  const [, iniciarTroca] = useTransition();
  const router = useRouter();
  const toast = useToast();
  // Ligar e desligar pelo menu: o mesmo aviso do interruptor da linha.
  const alternar = (item: T) =>
    iniciarTroca(async () => {
      const r = await onLigar(item, !item.ativo);
      if ("erro" in r) {
        toast.error(r.erro);
        return;
      }
      toast.success(item.ativo ? "Desligado: sai do sorteio das rodadas." : "Ligado: volta ao sorteio das rodadas.");
      router.refresh();
    });
  const ativos = ativosPorNivel(itens);
  const o = nome.feminino ? "a" : "o";

  return (
    <div className="c41-casco-lista flex flex-col gap-2 p-2 md:p-3">
      {NIVEIS.map((n) => {
        const doNivel = itens.filter((i) => i.nivel === n);
        const resumo = resumoDoNivel(doNivel.length, ativos[n], minimo, nome);
        return (
          <BlocoRecolhivel
            key={n}
            titulo={ROTULO_DO_NIVEL[n]}
            resumo={<span className={resumo.abaixo ? "font-medium text-warning-fg" : undefined}>{resumo.texto}</span>}
            espacoDaAcao="pr-40"
            acao={
              <Button variant="ghost" size="xs" onClick={() => onNovo(n)}>
                <Plus size={13} aria-hidden /> {nome.feminino ? "Nova" : "Novo"} no {ROTULO_DO_NIVEL[n]}
              </Button>
            }
            classeDoConteudo="px-2 pb-2"
          >
            {doNivel.length === 0 ? (
              <p className="px-2 py-3 text-ui text-fg-muted">
                {nome.feminino ? "Nenhuma" : "Nenhum"} {nome.um} no {ROTULO_DO_NIVEL[n]}.
              </p>
            ) : (
              <TabelaPadrao>
                <table className="w-full">
                  <thead>
                    <tr>
                      {cabecalho}
                      <th scope="col">
                        <span className="sr-only">Ações</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {doNivel.map((item) => (
                      <tr key={item.id} className={`border-b border-border-soft ${item.ativo ? "" : "text-fg-muted"}`}>
                        {linha(item)}
                        <td>
                          <span className="inline-flex items-center gap-1">
                            <Button variant="secondary" size="xs" onClick={() => onEditar(item)} aria-label={`Editar ${o} ${nome.um}: ${descrever(item)}`}>
                              <Pencil size={11} aria-hidden /> Editar
                            </Button>
                            <MenuDeMaisAcoes rotulo={`Mais ações d${o} ${nome.um}`} align="right" width={200} size="sm" sempreMenu>
                              {({ close }) => (
                                <>
                                  <ItemDoMenu icone={<EyeOff />} onClick={() => { close(); alternar(item); }}>
                                    {item.ativo ? "Desligar" : "Ligar"}
                                  </ItemDoMenu>
                                  {podeExcluir && (
                                    <ItemDoMenu icone={<Trash2 />} danger onClick={() => { close(); setAExcluir(item); }}>
                                      Excluir…
                                    </ItemDoMenu>
                                  )}
                                </>
                              )}
                            </MenuDeMaisAcoes>
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </TabelaPadrao>
            )}
          </BlocoRecolhivel>
        );
      })}
      {aExcluir && (
        <JanelaDeExcluir
          item={aExcluir}
          nome={nome}
          descricao={descrever(aExcluir)}
          onFechar={() => setAExcluir(null)}
          excluir={excluir}
          desligar={() => onLigar(aExcluir, false)}
        />
      )}
    </div>
  );
}

/**
 * "Excluir esta questão?" (MEL-1073): o que sai do banco, o que fica (os
 * resultados de quem já fez) e que não dá para desfazer. "Desligar" ao lado,
 * para quem só queria tirar do sorteio; o aviso do 41 Hub quando ela veio de lá.
 */
function JanelaDeExcluir<T extends ItemDoBanco>({
  item,
  nome,
  descricao,
  onFechar,
  excluir,
  desligar,
}: {
  item: T;
  nome: Nome;
  descricao: string;
  onFechar: () => void;
  excluir: (id: string) => Promise<{ ok: true } | { erro: string }>;
  desligar: () => Promise<{ ok: true } | { erro: string }>;
}) {
  const [erro, setErro] = useState("");
  const [enviando, iniciar] = useTransition();
  const router = useRouter();
  const toast = useToast();
  const esta = nome.feminino ? "esta" : "este";
  const Ela = nome.feminino ? "Ela" : "Ele";

  function confirmar(acao: () => Promise<{ ok: true } | { erro: string }>, aviso: string) {
    setErro("");
    iniciar(async () => {
      const r = await acao();
      if ("erro" in r) {
        setErro(r.erro);
        return;
      }
      toast.success(aviso);
      onFechar();
      router.refresh();
    });
  }

  return (
    <Modal open onClose={onFechar} title={`Excluir ${esta} ${nome.um}?`} maxWidth="max-w-lg">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          confirmar(() => excluir(item.id), `${nome.feminino ? "Questão excluída" : "Texto excluído"}.`);
        }}
        className="flex flex-col gap-3"
      >
        <p className="text-body text-fg">“{descricao}” sai do banco de vez.</p>
        <ul className="list-disc space-y-1 pl-5 text-ui text-fg-secondary">
          <li>Quem já fez continua com o resultado no ranking, no Hall e no histórico: cada rodada guardou a própria cópia.</li>
          <li>{Ela} some da lista e da contagem do “Sorteado”.</li>
          <li>Não dá para desfazer. Para só tirar do sorteio, desligue.</li>
        </ul>
        {item.doHub && <Aviso tom="atencao">{Ela} veio do 41 Hub. Se a importação rodar de novo, {nome.feminino ? "ela volta" : "ele volta"} para o banco.</Aviso>}
        <FormFooter
          pending={enviando}
          submitLabel="Excluir"
          pendingLabel="Excluindo…"
          submitVariant="danger"
          onCancel={onFechar}
          erro={erro || undefined}
          secundaria={item.ativo ? { rotulo: "Desligar", onClick: () => confirmar(desligar, "Desligado: sai do sorteio das rodadas.") } : undefined}
        />
      </form>
    </Modal>
  );
}
