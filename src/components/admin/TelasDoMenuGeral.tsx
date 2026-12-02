"use client";

import { useState, useTransition } from "react";
import { Switch } from "@/components/ui/Switch";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Selo } from "@/components/ui/Selo";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useToast } from "@/components/ui/Toast";
import type { TelaDoGeral } from "@/lib/menuGeral";
import type { ActionState } from "@/lib/actionState";

export type TelaDaConfiguracao = {
  chave: TelaDoGeral;
  rotulo: string;
  /** Vai para a dica do nome (02/12/2026, melhoria-944): era uma linha em cada tela. */
  descricao: string;
  visivel: boolean;
  /** Um selo curto quando a tela depende de algo além desta escolha; o porquê vai na dica. */
  selo: { texto: string; dica: string } | null;
};

type Props = {
  /** O nome do setor, para o texto. */
  setor: string;
  telas: TelaDaConfiguracao[];
  /** O setor tem alguma tela escondida (há o que restaurar). */
  personalizado: boolean;
  /** O banco respondeu — sem a tabela (deploy antes da migration), não dá para salvar. */
  disponivel: boolean;
  /** Fora da assinatura em somente leitura (ver `podeConfigurarMenuGeral`). */
  podeEditar: boolean;
  alternar: (tela: TelaDoGeral, visivel: boolean) => Promise<ActionState>;
  restaurar: () => Promise<ActionState>;
};

/**
 * As telas do menu Geral de um setor, com um interruptor cada (14/10/2026,
 * pedido do Kauan para o Recrutamento). Cada clique grava na hora, como os
 * módulos; enquanto um salva, os outros esperam — dois cliques seguidos não
 * podem se atropelar na mesma linha do banco.
 *
 * 02/12/2026 (melhoria-944): recolhida ao abrir o setor — o foco da tela são
 * os Módulos —, com "X de Y aparecem" na linha. Sem a frase das telas que
 * aparecem sempre (foi para o "?"), e cada tela numa linha só.
 */
export function TelasDoMenuGeral({ setor, telas, personalizado, disponivel, podeEditar, alternar, restaurar }: Props) {
  const toast = useToast();
  const [isPending, startTransition] = useTransition();
  const [visiveis, setVisiveis] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(telas.map((t) => [t.chave, t.visivel])),
  );
  const algumaEscondida = Object.values(visiveis).some((v) => !v);
  const quantasAparecem = telas.filter((t) => visiveis[t.chave] ?? true).length;
  const editavel = disponivel && podeEditar;

  function trocar(tela: TelaDaConfiguracao, visivel: boolean) {
    setVisiveis((atual) => ({ ...atual, [tela.chave]: visivel }));
    startTransition(async () => {
      const r = await alternar(tela.chave, visivel);
      if (r?.error) {
        setVisiveis((atual) => ({ ...atual, [tela.chave]: !visivel }));
        toast.error(r.error);
        return;
      }
      toast.success(visivel ? `${tela.rotulo} volta ao menu de ${setor}.` : `${tela.rotulo} saiu do menu de ${setor}.`);
    });
  }

  function voltarAoPadrao() {
    startTransition(async () => {
      const r = await restaurar();
      if (r?.error) {
        toast.error(r.error);
        return;
      }
      setVisiveis(Object.fromEntries(telas.map((t) => [t.chave, t.visivel])));
      toast.success(`O menu de ${setor} voltou aos padrões.`);
    });
  }

  return (
    <section aria-label="Telas do menu Geral">
      <BlocoRecolhivel
        titulo={<span className="text-card-title">Telas do menu Geral</span>}
        resumo={`${quantasAparecem} de ${telas.length} aparecem`}
        className="bg-surface shadow-xs"
        classeDoConteudo="space-y-3 px-4 pb-4"
      >
        {!disponivel ? (
          <Aviso tom="atencao">Falta atualizar o banco (migration): por ora valem os padrões.</Aviso>
        ) : (
          !podeEditar && <Aviso tom="atencao">Assinatura em somente leitura: o menu não pode ser alterado.</Aviso>
        )}

        <div className="border border-border rounded-lg divide-y divide-border overflow-hidden">
          {telas.map((t) => {
            const visivel = visiveis[t.chave] ?? true;
            return (
              <div key={t.chave} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-2.5 bg-surface">
                <p className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-fs-3 font-medium text-fg">
                  <span data-dica={t.descricao}>{t.rotulo}</span>
                  {t.selo && (
                    <span data-dica={t.selo.dica}>
                      <Selo tom="neutro">{t.selo.texto}</Selo>
                    </span>
                  )}
                </p>
                {/* Largura fixa: "Aparece" e "Escondida" têm tamanhos diferentes. */}
                <Switch
                  checked={visivel}
                  onCheckedChange={(ligado) => trocar(t, ligado)}
                  disabled={!editavel || isPending}
                  rotulo={visivel ? "Aparece" : "Escondida"}
                  aria-label={`${t.rotulo} aparece no menu de ${setor}`}
                  className="w-28 shrink-0"
                />
              </div>
            );
          })}
        </div>

        {editavel && (personalizado || algumaEscondida) && (
          <Button variant="ghost" size="sm" onClick={voltarAoPadrao} disabled={isPending}>
            Voltar aos padrões
          </Button>
        )}
      </BlocoRecolhivel>
    </section>
  );
}
