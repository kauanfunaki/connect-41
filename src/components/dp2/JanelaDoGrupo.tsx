"use client";

import { startTransition, useActionState, useEffect } from "react";
import { unstable_rethrow } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { FormFooter } from "@/components/ui/FormFooter";
import { useToastSeHouver } from "@/components/ui/Toast";
import { useNavegarSemRecarregar } from "@/components/shared/NavegacaoSemRecarregar";
import type { AcaoDoDp2, EstadoDoDp2 } from "@/components/dp2/Formulario";
import { chamarComSessao } from "@/lib/auth/sessaoNaAcao";

/**
 * A janela de gravar vários de uma vez: férias coletivas e em grupo, rescisão
 * em grupo (17/12/2026, FUN-1276 e FUN-1277). Os campos comuns em cima; "Ver a
 * prévia" leva-os para o endereço e o servidor devolve a tabela com cada
 * colaborador, os valores e quem fica de fora, com o motivo. Só então o botão
 * vira o de gravar. Mudou um campo depois da prévia, o botão refaz a prévia:
 * nunca grava o que não foi conferido.
 */
export function JanelaDoGrupo({
  titulo,
  acao,
  companyId,
  endereco,
  fecharHref,
  gravadaHref,
  parametros,
  previaDe,
  rotulo,
  podeGravar,
  previa,
  children,
}: {
  titulo: string;
  acao: AcaoDoDp2;
  companyId: string;
  /** O endereço da janela aberta, sem os campos. */
  endereco: string;
  fecharHref: string;
  gravadaHref: string;
  /** Os campos que a prévia usa: vão para o endereço com o mesmo nome. */
  parametros: readonly string[];
  /** Os valores da prévia que está na tela, na ordem de `parametros`; nulo sem prévia. */
  previaDe: readonly string[] | null;
  rotulo: string;
  podeGravar: boolean;
  previa: React.ReactNode;
  children: React.ReactNode;
}) {
  const { ir, pendente } = useNavegarSemRecarregar();
  const avisos = useToastSeHouver();
  const [estado, enviar, enviando] = useActionState<EstadoDoDp2, FormData>(
    (anterior, dados) =>
      chamarComSessao(() => acao(anterior, dados), {
        renovar: () => fetch("/api/auth/refresh", { method: "POST" }).then((r) => r.ok),
        falha: (texto) => ({ ok: false, texto }),
        repassar: unstable_rethrow,
      }),
    null,
  );
  useEffect(() => {
    if (!estado?.ok) return;
    avisos?.success(estado.texto);
    ir(gravadaHref);
    // Só quando a gravação termina.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [estado]);

  return (
    <Modal open onClose={() => ir(fecharHref)} title={titulo} maxWidth="max-w-5xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const dados = new FormData(e.currentTarget);
          const valores = parametros.map((p) => String(dados.get(p) ?? "").trim());
          if (!previaDe || valores.some((v, i) => v !== previaDe[i])) {
            const q = new URLSearchParams(endereco.split("?")[1] ?? "");
            parametros.forEach((p, i) => q.set(p, valores[i]));
            if (previaDe) avisos?.success("Os campos mudaram: confira a prévia de novo antes de gravar.");
            ir(`${endereco.split("?")[0]}?${q.toString()}`, undefined, { substituir: true });
            return;
          }
          if (!podeGravar) {
            avisos?.error("Ninguém desta prévia pode ser gravado. Mude os campos e veja a prévia de novo.");
            return;
          }
          startTransition(() => enviar(dados));
        }}
      >
        <input type="hidden" name="companyId" value={companyId} />
        {children}
        <div className={`mt-6 transition-opacity ${pendente ? "opacity-60" : ""}`} aria-busy={pendente}>
          {previa}
        </div>
        <FormFooter
          fixo="modal"
          pending={enviando || pendente}
          submitLabel={previaDe ? rotulo : "Ver a prévia"}
          pendingLabel={enviando ? "Gravando…" : "Calculando…"}
          onCancel={() => ir(fecharHref)}
          erro={estado && !estado.ok ? estado.texto : undefined}
        />
      </form>
    </Modal>
  );
}
