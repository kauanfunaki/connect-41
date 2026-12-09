"use client";

import { useState, useTransition } from "react";
import { FlaskConical, Play } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { CampoForm } from "@/components/ui/CampoForm";
import { Input } from "@/components/ui/Input";
import { Aviso } from "@/components/ui/Aviso";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { useToast } from "@/components/ui/Toast";
import { INTERVALO_DOS_PEDIDOS_MIN, type TipoDePedido } from "@/lib/backup/regras";
import { pedirAoServicoDeBackup } from "@/app/(app)/admin/backup/actions";

type Aberto = { situacao: string; desde: string } | null;

const TEXTO: Record<TipoDePedido, { titulo: string; descricao: string; botao: string; feito: string; tempo: string }> = {
  backup: {
    titulo: "Fazer uma cópia agora?",
    descricao: "O serviço de backup pega o pedido em até 5 minutos e faz uma cópia do banco e das pastas, como a das 03:15.",
    botao: "Pedir a cópia",
    feito: "Cópia pedida. O serviço pega o pedido em até 5 minutos.",
    tempo: "A cópia leva uns 11 minutos e deixa o banco um pouco mais lento nesse tempo.",
  },
  teste: {
    titulo: "Testar a restauração agora?",
    descricao: "O serviço abre a cópia mais nova num MySQL de mentira, dentro dele mesmo, e confere as contagens com o manifesto. A produção não é tocada.",
    botao: "Pedir o teste",
    feito: "Teste pedido. O serviço pega o pedido em até 5 minutos.",
    tempo: "O teste leva uns 18 minutos e usa a memória e o disco do serviço; se vier logo depois de uma cópia, o banco já está mais lento.",
  },
};

/**
 * As ações do cabeçalho da tela de backup (09/12/2026, FUN-1296, escolhas 2.1
 * e 2.2): "Fazer cópia agora" à vista e "Teste de restauração agora" no "⋯".
 * Os dois deixam um pedido que o serviço busca; a confirmação avisa da
 * lentidão e do migrate deploy. Com um pedido do mesmo tipo aberto, o botão
 * diz desde quando e fica travado.
 */
export function AcoesDoBackup({ abertos }: { abertos: Record<TipoDePedido, Aberto> }) {
  const [pedindo, setPedindo] = useState<TipoDePedido | null>(null);
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const toast = useToast();

  function abrir(tipo: TipoDePedido) {
    setMotivo("");
    setErro(null);
    setPedindo(tipo);
  }

  function confirmar() {
    if (!pedindo) return;
    const tipo = pedindo;
    iniciar(async () => {
      const r = await pedirAoServicoDeBackup(tipo, motivo);
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      setPedindo(null);
      toast.success(TEXTO[tipo].feito);
    });
  }

  const copia = abertos.backup;
  const teste = abertos.teste;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" onClick={() => abrir("backup")} disabled={!!copia} title={copia ? `Pedida às ${copia.desde}` : undefined}>
          <Play size={14} />
          {copia ? (copia.situacao === "EM_ANDAMENTO" ? `Copiando… desde ${copia.desde}` : `Cópia pedida às ${copia.desde}`) : "Fazer cópia agora"}
        </Button>
        <MenuDeMaisAcoes size="md" sempreMenu width={240}>
          <ItemDoMenu
            icone={<FlaskConical size={14} />}
            onClick={() => abrir("teste")}
            disabled={!!teste}
            descricao={teste ? `Pedido às ${teste.desde}` : "Restaura a cópia mais nova num MySQL de mentira"}
          >
            Teste de restauração agora
          </ItemDoMenu>
        </MenuDeMaisAcoes>
      </div>
      <ConfirmDialog
        open={pedindo !== null}
        title={pedindo ? TEXTO[pedindo].titulo : ""}
        description={pedindo ? TEXTO[pedindo].descricao : undefined}
        confirmLabel={pedindo ? TEXTO[pedindo].botao : "Pedir"}
        pendingLabel="Pedindo…"
        pending={pendente}
        error={erro}
        largura="max-w-md"
        onCancel={() => setPedindo(null)}
        onConfirm={confirmar}
      >
        {pedindo && (
          <div className="flex flex-col gap-3">
            <Aviso tom="atencao">
              {TEXTO[pedindo].tempo} Não rode um migrate deploy enquanto ele estiver em andamento: a foto do banco sai quebrada.
            </Aviso>
            <CampoForm label="Motivo (vai na Auditoria)" htmlFor="motivo-do-pedido" helper={`O serviço pergunta a cada ${INTERVALO_DOS_PEDIDOS_MIN} minutos se há pedido.`}>
              <Input id="motivo-do-pedido" value={motivo} maxLength={300} onChange={(e) => setMotivo(e.target.value)} placeholder="Antes do migrate deploy de hoje" />
            </CampoForm>
          </div>
        )}
      </ConfirmDialog>
    </>
  );
}
