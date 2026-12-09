"use client";

import { useState, useTransition } from "react";
import { KeyRound } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { Aviso } from "@/components/ui/Aviso";
import { CodigoParaCopiar } from "@/components/shared/CodigoParaCopiar";
import { useToast } from "@/components/ui/Toast";
import { gerarChaveDoServicoDeBackup, revogarChaveDoServicoDeBackup } from "@/app/(app)/admin/backup/actions";

type Props = {
  existe: boolean;
  version: number;
  /** O que vai na linha: a pista, quem criou e o último contato, já em texto. */
  resumo: React.ReactNode;
};

/**
 * A chave do serviço de backup (09/12/2026, FUN-1296, escolha 3 · A): criada e
 * trocada aqui pelo Super Admin, mostrada uma vez só, guardada só pelo resumo.
 * Ela vai na variável CONNECT_TOKEN do serviço; trocar ou revogar para a
 * anterior na hora.
 */
export function ChaveDoServico({ existe, version, resumo }: Props) {
  const [confirmar, setConfirmar] = useState<"trocar" | "revogar" | null>(null);
  const [nova, setNova] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();

  function gerar() {
    setErro(null);
    iniciar(async () => {
      const r = await gerarChaveDoServicoDeBackup(version);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setConfirmar(null);
      setNova(r.chave);
    });
  }

  function revogar() {
    setErro(null);
    iniciar(async () => {
      const r = await revogarChaveDoServicoDeBackup(version);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setConfirmar(null);
      toast.success("Chave revogada. O serviço para de falar com o Connect até receber uma nova.");
    });
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0 flex-1 text-ui text-fg-secondary">{resumo}</div>
        <div className="flex items-center gap-2">
          <Button type="button" size="sm" variant={existe ? "secondary" : "primary"} disabled={pendente} onClick={() => (existe ? setConfirmar("trocar") : gerar())}>
            <KeyRound size={14} />
            {existe ? "Trocar chave" : pendente ? "Criando…" : "Criar chave"}
          </Button>
          {existe && (
            <MenuDeMaisAcoes size="md">
              <ItemDoMenu danger onClick={() => setConfirmar("revogar")}>
                Revogar chave
              </ItemDoMenu>
            </MenuDeMaisAcoes>
          )}
        </div>
      </div>
      {erro && !confirmar && <Aviso>{erro}</Aviso>}
      {nova && (
        <div className="flex flex-col gap-2 rounded-md border border-border bg-surface-2 p-3">
          <CodigoParaCopiar rotulo="A chave nova, para a variável CONNECT_TOKEN do serviço de backup" codigo={nova} />
          <Aviso tom="atencao">Copie agora: ela não aparece de novo. Cole no EasyPanel e reinicie o serviço de backup.</Aviso>
          <div>
            <Button type="button" size="xs" variant="ghost" onClick={() => setNova(null)}>
              Já copiei
            </Button>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmar === "trocar"}
        title="Trocar a chave do serviço?"
        description="A chave atual para na hora: o serviço só volta a mandar relatório e a pegar pedido depois que você colar a nova em CONNECT_TOKEN e reiniciá-lo."
        confirmLabel="Trocar chave"
        pendingLabel="Trocando…"
        pending={pendente}
        error={erro}
        onCancel={() => setConfirmar(null)}
        onConfirm={gerar}
      />
      <ConfirmDialog
        open={confirmar === "revogar"}
        title="Revogar a chave do serviço?"
        description="O serviço de backup continua copiando às 03:15 e avisando pelo Healthchecks, mas o Connect deixa de receber os relatórios e os pedidos param."
        confirmLabel="Revogar"
        pendingLabel="Revogando…"
        destructive
        pending={pendente}
        error={erro}
        onCancel={() => setConfirmar(null)}
        onConfirm={revogar}
      />
    </div>
  );
}
