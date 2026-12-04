"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import type { LugarDaTela, TelaDoGeral } from "@/lib/menuGeral";
import type { ActionState } from "@/lib/actionState";

export type TelaDaConfiguracao = {
  chave: TelaDoGeral;
  rotulo: string;
  /** Vai para a dica do nome (02/12/2026, melhoria-944): era uma linha em cada tela. */
  descricao: string;
  visivel: boolean;
  /** Onde a tela aparece para o setor (04/12/2026, MEL-1062). */
  lugar: LugarDaTela;
  /** A tela pode descer para o bloco do setor (ver `TELAS_QUE_DESCEM_AO_SETOR`). */
  podeDescer: boolean;
  /** Um selo curto quando a tela depende de algo além desta escolha; o porquê vai na dica. */
  selo: { texto: string; dica: string } | null;
};

type Props = {
  /** O nome do setor: a opção do meio do seletor e o texto. */
  setor: string;
  telas: TelaDaConfiguracao[];
  /** O setor tem alguma escolha gravada (há o que restaurar). */
  personalizado: boolean;
  /** O banco respondeu — sem a tabela (deploy antes da migration), não dá para salvar. */
  disponivel: boolean;
  /** Fora da assinatura em somente leitura (ver `podeConfigurarMenuGeral`). */
  podeEditar: boolean;
  definirLugar: (tela: TelaDoGeral, lugar: LugarDaTela) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
};

/**
 * As telas do menu Geral de um setor (14/10/2026, pedido do Kauan para o
 * Recrutamento). Cada escolha grava na hora, como os módulos; enquanto uma
 * salva, as outras esperam — duas seguidas não podem se atropelar na mesma
 * linha do banco.
 *
 * 04/12/2026 (MEL-1062, escolha A do ponto 22): o interruptor Aparece/Escondida
 * virou "Onde aparece", com três posições — Geral, o próprio setor ou Fora. "No
 * setor" tira a tela do Geral e a põe no bloco do setor quando ele está
 * escolhido, como os Chamados na Tech (que agora aparecem marcados lá).
 * Cadastros, Transferências e Quadro de tarefas não descem: a opção do setor
 * fica desabilitada, com o porquê na dica.
 */
export function TelasDoMenuGeral({ setor, telas, personalizado, disponivel, podeEditar, definirLugar, restaurar }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [lugares, setLugares] = useState<Record<string, LugarDaTela>>(() => Object.fromEntries(telas.map((t) => [t.chave, t.lugar])));
  const lugarDe = (t: TelaDaConfiguracao) => lugares[t.chave] ?? t.lugar;
  const noGeral = telas.filter((t) => lugarDe(t) === "geral").length;
  const noSetor = telas.filter((t) => lugarDe(t) === "setor").length;
  const mudouAlgo = telas.some((t) => lugarDe(t) !== t.lugar);
  const editavel = disponivel && podeEditar;
  // Sem poder salvar, ou com uma escolha a caminho do banco: o seletor espera.
  const travado = !editavel || isPending;

  function trocar(tela: TelaDaConfiguracao, lugar: LugarDaTela) {
    const antes = lugarDe(tela);
    if (antes === lugar) return;
    setLugares((atual) => ({ ...atual, [tela.chave]: lugar }));
    startTransition(async () => {
      const r = await definirLugar(tela.chave, lugar);
      if (r?.error) {
        setLugares((atual) => ({ ...atual, [tela.chave]: antes }));
        toast.error(r.error);
        return;
      }
      toast.success(
        lugar === "fora"
          ? `${tela.rotulo} saiu do menu de ${setor}.`
          : lugar === "setor"
            ? `${tela.rotulo} aparece no bloco de ${setor}.`
            : `${tela.rotulo} aparece no Geral de ${setor}.`,
      );
    });
  }

  function voltarAoPadrao() {
    startTransition(async () => {
      const r = await restaurar();
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      // As escolhas da tela voltam às do servidor, já com os padrões.
      setLugares({});
      toast.success(`O menu de ${setor} voltou aos padrões.`);
    });
  }

  return (
    <section aria-label="Telas do menu Geral">
      <BlocoRecolhivel
        titulo={<span className="text-card-title">Telas do menu Geral</span>}
        resumo={noSetor > 0 ? `${noGeral} no Geral · ${noSetor} em ${setor}` : `${noGeral} de ${telas.length} no Geral`}
        className="bg-surface shadow-xs"
        classeDoConteudo="space-y-3 px-4 pb-4"
      >
        {!disponivel ? (
          <Aviso tom="atencao">Falta atualizar o banco (migration): por ora valem os padrões.</Aviso>
        ) : (
          !podeEditar && <Aviso tom="atencao">Assinatura em somente leitura: o menu não pode ser alterado.</Aviso>
        )}

        <div className="border border-border rounded-lg divide-y divide-border overflow-hidden">
          <div className="flex items-center justify-between gap-4 bg-surface-2 px-4 py-2 text-micro font-medium text-fg-muted">
            <span>Tela</span>
            <span>Onde aparece para {setor}</span>
          </div>
          {telas.map((t) => (
            <div key={t.chave} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 bg-surface">
              <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-fs-3 font-medium text-fg">
                <span data-dica={t.descricao}>{t.rotulo}</span>
                {t.selo && (
                  <span data-dica={t.selo.dica}>
                    <Selo tom="neutro">{t.selo.texto}</Selo>
                  </span>
                )}
              </p>
              <SegmentedControl
                label={`Onde ${t.rotulo} aparece para ${setor}`}
                active={lugarDe(t)}
                tone="brand"
                items={[
                  { key: "geral", label: "Geral", disabled: travado, title: "No menu Geral, como para os outros setores." },
                  {
                    key: "setor",
                    label: setor,
                    disabled: travado || !t.podeDescer,
                    title: t.podeDescer
                      ? `Sai do Geral e entra no bloco de ${setor} quando ele está escolhido no alto da tela.`
                      : "Esta tela não desce ao bloco do setor.",
                  },
                  { key: "fora", label: "Fora", disabled: travado, title: "Fora do menu deste setor. O endereço continua abrindo." },
                ]}
                onChange={(lugar) => trocar(t, lugar)}
              />
            </div>
          ))}
        </div>

        {editavel && (personalizado || mudouAlgo) && (
          <Button variant="ghost" size="sm" onClick={voltarAoPadrao} disabled={isPending}>
            Voltar aos padrões
          </Button>
        )}
      </BlocoRecolhivel>
    </section>
  );
}
