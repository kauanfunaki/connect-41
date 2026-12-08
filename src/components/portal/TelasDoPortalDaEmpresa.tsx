"use client";

import { useState, useTransition } from "react";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Aviso } from "@/components/ui/Aviso";
import { useToast } from "@/components/ui/Toast";
import { resumoDasTelasDaEmpresa, type EscolhaDaTela, type TelaDaEmpresa } from "@/lib/portal/telasPorEmpresa";

type Resultado = { ok: true } | { erro: string };

type Props = {
  companyId: string;
  telas: TelaDaEmpresa[];
  /** `definirTelaDaEmpresa`, que confere de novo o papel, o escritório e a empresa. */
  definirAction: (companyId: string, href: string, escolha: EscolhaDaTela) => Promise<Resultado>;
  /** A gravação não está disponível (sem a tabela, ou somente leitura): a lista só mostra. */
  somenteLeitura?: boolean;
  /** O aviso do topo do bloco (falta a atualização do banco, somente leitura). */
  aviso?: string | null;
  /** O título do bloco. Padrão: "Telas do portal". */
  titulo?: string;
  /**
   * Abre já aberto: na configuração das telas, quem chega pelo botão da ficha
   * da empresa veio justamente para esta lista.
   */
  abertoInicial?: boolean;
};

const ROTULO_DA_ESCOLHA: Record<EscolhaDaTela, string> = {
  escritorio: "Como o escritório",
  liberada: "Liberada",
  bloqueada: "Bloqueada",
};

/**
 * As telas do portal só para esta empresa (02/12/2026, FUN-968). A regra
 * geral é a do escritório (Administração › Portal do cliente › Telas
 * liberadas); aqui, a exceção: a tela liberada ou bloqueada só para esta
 * empresa, ou de volta ao escritório. Morava na ficha da empresa, aba "Acesso
 * ao portal"; desde 07/12/2026 (Notion, ponto 6) a ficha tem só o botão, e a
 * lista fica na aba "Telas liberadas", com `?empresa=`.
 *
 * Recolhível, com o resumo na linha: "Como o escritório" ou quantas exceções.
 * A troca vale na hora, como os interruptores das telas do escritório; um
 * erro volta a escolha.
 */
export function TelasDoPortalDaEmpresa({
  companyId,
  telas,
  definirAction,
  somenteLeitura = false,
  aviso = null,
  titulo = "Telas do portal",
  abertoInicial = false,
}: Props) {
  const toast = useToast();
  const [pendente, startTransition] = useTransition();
  const [trocadas, setTrocadas] = useState<Record<string, EscolhaDaTela>>({});
  const escolhaAgora = (t: TelaDaEmpresa) => trocadas[t.href] ?? t.escolha;
  const agora = telas.map((t) => ({ ...t, escolha: escolhaAgora(t) }));

  function trocar(t: TelaDaEmpresa, escolha: EscolhaDaTela) {
    const antes = escolhaAgora(t);
    if (antes === escolha) return;
    setTrocadas((atual) => ({ ...atual, [t.href]: escolha }));
    startTransition(async () => {
      const r = await definirAction(companyId, t.href, escolha).catch(() => ({ erro: "Não foi possível salvar agora. Tente de novo em instantes." }));
      if ("erro" in r) {
        setTrocadas((atual) => ({ ...atual, [t.href]: antes }));
        toast.error(r.erro);
        return;
      }
      toast.success(
        escolha === "escritorio"
          ? `${t.rotulo} volta a seguir o escritório.`
          : `${t.rotulo} ${escolha === "liberada" ? "liberada" : "bloqueada"} só para esta empresa.`
      );
    });
  }

  if (telas.length === 0) return null;

  return (
    <BlocoRecolhivel titulo={titulo} resumo={resumoDasTelasDaEmpresa(agora)} abertoInicial={abertoInicial} className="bg-surface" classeDoConteudo="px-0 pb-0">
      {aviso && (
        <Aviso tom="atencao" className="mx-4 mb-3">
          {aviso}
        </Aviso>
      )}
      <ul className="divide-y divide-border border-t border-border">
        {agora.map((t) => {
          const id = `tela-da-empresa-${t.href.replaceAll("/", "-")}`;
          return (
            <li key={t.href} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
              <div className="min-w-0 flex-1 basis-48" id={id}>
                <p className="text-fs-3 text-fg">{t.rotulo}</p>
                <p className="text-fs-1 text-fg-muted">No escritório: {t.liberadaNoEscritorio ? "liberada" : "bloqueada"}</p>
              </div>
              <SegmentedControl<EscolhaDaTela>
                label={`${t.rotulo} para esta empresa`}
                active={t.escolha}
                tone="brand"
                onChange={(k) => !somenteLeitura && !pendente && trocar(t, k)}
                items={(["escritorio", "liberada", "bloqueada"] as const).map((k) => ({
                  key: k,
                  label: ROTULO_DA_ESCOLHA[k],
                  disabled: somenteLeitura || pendente,
                }))}
              />
            </li>
          );
        })}
      </ul>
    </BlocoRecolhivel>
  );
}
