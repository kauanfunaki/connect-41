"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Timer } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Switch } from "@/components/ui/Switch";
import { Aviso } from "@/components/ui/Aviso";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { CampoDeEmpresa } from "@/components/shared/CampoDeEmpresa";
import type { Opcao } from "@/components/shared/SearchableSelect";
import { definirEnvioAutomaticoAction } from "@/app/(app)/autorizacoes/guias/actions";

export type EmpresaNaJanela = { id: string; nome: string; desde: string; contatos: number };

/**
 * O envio automático, empresa a empresa (16/12/2026, FUN-1373). Nasce desligado
 * em todas: no primeiro mês uma pessoa confere cada guia. Ligar vale só para a
 * guia criada dali em diante.
 */
export function EnvioAutomatico({ ligadas, opcoes }: { ligadas: EmpresaNaJanela[]; opcoes: Opcao[] }) {
  const router = useRouter();
  const [aberta, setAberta] = useState(false);
  const [escolhida, setEscolhida] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();

  function definir(companyId: string, ligar: boolean) {
    setErro(null);
    startTransition(async () => {
      const r = await definirEnvioAutomaticoAction(companyId, ligar).catch(() => ({ ok: false as const, erro: "Não foi possível salvar agora. Tente de novo." }));
      if (!r.ok) {
        setErro(r.erro);
        return;
      }
      if (ligar) setEscolhida("");
      router.refresh();
    });
  }

  return (
    <>
      <Button variant="secondary" onClick={() => setAberta(true)}>
        <Timer size={14} aria-hidden /> Envio automático{ligadas.length > 0 ? ` (${ligadas.length})` : ""}
      </Button>
      <Modal open={aberta} onClose={() => setAberta(false)} title="Envio automático das guias" maxWidth="max-w-xl">
        <div className="space-y-4">
          <p className="text-helper text-fg-secondary">
            Nas empresas ligadas, a guia nova vai sozinha aos contatos “Recebe guias” 15 minutos depois de entrar no Connect. Até lá, dá para cancelar
            em “A enviar”. As guias que já existem continuam esperando uma pessoa.
          </p>
          <div className="flex flex-wrap items-end gap-2">
            <div className="min-w-0 flex-1 basis-64">
              <CampoDeEmpresa
                key={ligadas.length}
                name="empresa-do-automatico"
                opcoes={opcoes}
                placeholder="Escolha a empresa…"
                aria-label="Empresa para ligar o envio automático"
                onChange={setEscolhida}
              />
            </div>
            <Button onClick={() => definir(escolhida, true)} disabled={!escolhida} loading={pendente}>
              Ligar
            </Button>
          </div>
          {erro && <Aviso>{erro}</Aviso>}
          {ligadas.length === 0 ? (
            <VazioDeSecao>Nenhuma empresa ligada: toda guia espera alguém clicar em “Enviar”.</VazioDeSecao>
          ) : (
            <ul className="divide-y divide-border-soft rounded-lg border border-border">
              {ligadas.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
                  <div className="min-w-0 flex-1 basis-56">
                    <p className="text-ui text-fg">{e.nome}</p>
                    <p className="text-fs-1 text-fg-muted">
                      desde {e.desde} · {e.contatos === 0 ? "sem contato que receba: nada sai" : e.contatos === 1 ? "1 contato recebe" : `${e.contatos} contatos recebem`}
                    </p>
                  </div>
                  <Switch checked onCheckedChange={() => definir(e.id, false)} disabled={pendente} rotulo="Ligada" aria-label={`Envio automático das guias de ${e.nome}`} />
                </li>
              ))}
            </ul>
          )}
        </div>
      </Modal>
    </>
  );
}
