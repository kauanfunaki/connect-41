"use client";

import { useState, useTransition } from "react";
import { CheckCircle2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { CampoData } from "@/components/ui/CampoData";
import { Checkbox } from "@/components/ui/Checkbox";
import { Selo } from "@/components/ui/Selo";
import { useToast } from "@/components/ui/Toast";
import { useConfirm } from "@/components/ui/useConfirm";
import { ROTULO_DA_SERIE, type SerieDaReinf } from "@/lib/fiscal/reinf/apuracao";
import { desfazerFechamentoDaReinfAction, registrarFechamentoDaReinfAction } from "@/app/(app)/documentos-fiscais/reinf/actions";

export type FechamentoNaLinha = {
  id: string;
  recibo: string;
  enviadoEm: string;
  semMovimento: boolean;
  registrado: string;
  /** A apuração de agora é diferente da que estava no registro. */
  mudou: boolean;
};

type Props = {
  companyId: string;
  competencia: string;
  serie: SerieDaReinf;
  /** "15/11/2026". */
  prazo: string;
  /** Quantos eventos a série tem na competência, pela apuração de agora. */
  eventos: number;
  fechamento: FechamentoNaLinha | null;
  hoje: string;
  /** Sem ele (a Diretoria, 02/12/2026), o fechamento aparece sem registrar, corrigir nem desfazer. */
  podeAgir?: boolean;
};

function Formulario({ companyId, competencia, serie, eventos, fechamento, hoje, aoFechar }: Omit<Props, "prazo"> & { aoFechar: () => void }) {
  const toast = useToast();
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  function salvar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await registrarFechamentoDaReinfAction(form).catch(() => ({ ok: false as const, erro: "Não deu para registrar agora. Tente de novo." }));
      if (!r.ok) return setErro(r.erro);
      toast.success(`${ROTULO_DA_SERIE[serie].fechamento} registrado.`);
      aoFechar();
    });
  }
  return (
    <form action={salvar} className="flex flex-col gap-4">
      <input type="hidden" name="companyId" value={companyId} />
      <input type="hidden" name="competencia" value={competencia} />
      <input type="hidden" name="serie" value={serie} />
      <p className="text-fs-2 text-fg-secondary">
        Depois de transmitir os eventos ({ROTULO_DA_SERIE[serie].eventos}) e o {ROTULO_DA_SERIE[serie].fechamento} no programa da Reinf, registre aqui o recibo
        que a Receita devolveu. O Connect guarda a apuração deste momento e avisa se as notas mudarem depois.
      </p>
      <FieldGrid>
        <CampoForm label="Recibo do fechamento" htmlFor="reinf-recibo" required>
          <Input id="reinf-recibo" name="recibo" defaultValue={fechamento?.recibo ?? ""} maxLength={60} required className="tabular-nums" />
        </CampoForm>
        <CampoForm label="Enviado em" htmlFor="reinf-enviado" required>
          <CampoData id="reinf-enviado" name="enviadoEm" defaultValue={fechamento?.enviadoEm ?? hoje} max={hoje} required />
        </CampoForm>
      </FieldGrid>
      <Checkbox
        id="reinf-sem-movimento"
        name="semMovimento"
        value="1"
        defaultChecked={fechamento?.semMovimento ?? eventos === 0}
        label="Fechado sem movimento (nenhum evento da série no mês)"
      />
      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>
          Cancelar
        </Button>
        <Button type="submit" loading={salvando} loadingLabel="Registrando…">
          Registrar
        </Button>
      </div>
    </form>
  );
}

/** O fechamento de uma série da Reinf na competência (30/11/2026, funcionalidade-902). */
export function FechamentoDaSerie({ podeAgir = true, ...props }: Props) {
  const { serie, prazo, fechamento, hoje } = props;
  const [aberto, setAberto] = useState(false);
  const { dialog, requestConfirm } = useConfirm();
  const rotulo = ROTULO_DA_SERIE[serie];
  const venceu = !fechamento && prazo.split("/").reverse().join("-") < hoje;

  function desfazer() {
    if (!fechamento) return;
    requestConfirm(
      {
        title: `Desfazer o registro do ${rotulo.fechamento}?`,
        description: "Use quando a série foi reaberta na Receita ou o registro foi feito por engano. O recibo sai do Connect; o envio na Receita não muda.",
        confirmLabel: "Desfazer",
        destructive: true,
      },
      async () => {
        const r = await desfazerFechamentoDaReinfAction(fechamento.id);
        return r.ok ? null : { error: r.erro };
      }
    );
  }

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-fg font-medium">
            {rotulo.fechamento} · {rotulo.serie}
          </p>
          <p className="text-micro text-fg-muted">
            {rotulo.eventos} · prazo {prazo}
          </p>
        </div>
        {fechamento ? (
          <Selo tom="sucesso">
            <CheckCircle2 size={12} aria-hidden /> Fechado
          </Selo>
        ) : (
          <Selo tom={venceu ? "perigo" : "atencao"}>{venceu ? "Fora do prazo" : "Em aberto"}</Selo>
        )}
      </div>
      {fechamento && (
        <p className="text-fs-2 text-fg-secondary">
          Recibo <strong className="text-fg tabular-nums">{fechamento.recibo}</strong>, enviado em {fechamento.enviadoEm.split("-").reverse().join("/")}
          {fechamento.semMovimento ? ", sem movimento" : ""}. Registrado {fechamento.registrado}.
        </p>
      )}
      {fechamento?.mudou && (
        <Aviso tom="atencao">As notas da competência mudaram depois do registro: confira se é preciso retificar os eventos e reabrir a série.</Aviso>
      )}
      {podeAgir && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant={fechamento ? "secondary" : "primary"} onClick={() => setAberto(true)}>
            {fechamento ? "Corrigir o registro" : "Registrar o fechamento"}
          </Button>
          {fechamento && (
            <Button size="sm" variant="ghost" onClick={desfazer}>
              <Undo2 size={13} aria-hidden /> Desfazer
            </Button>
          )}
        </div>
      )}
      <Modal open={aberto} onClose={() => setAberto(false)} title={`Fechamento ${rotulo.fechamento}`} maxWidth="max-w-xl">
        {aberto && <Formulario {...props} aoFechar={() => setAberto(false)} />}
      </Modal>
      {dialog}
    </div>
  );
}
