"use client";

import { useState, useTransition } from "react";
import { COLUNA_PELO_CONTEUDO, TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { Switch } from "@/components/ui/Switch";
import { useToast } from "@/components/ui/Toast";
import { definirPastaDeRedeDaEmpresa } from "@/app/(app)/arquivos/modelo/actions";
import { formatarNumero, formatCnpj, formatInstantDateTime } from "@/lib/format";
import type { EmpresaDaRede } from "@/lib/drive/pastaDeRedeServidor";

const CURTA = `${COLUNA_PELO_CONTEUDO} c41-a-esquerda text-fg-secondary`;

/**
 * As empresas da pasta de rede, com o interruptor de cada uma (21/10/2026; em
 * tela própria e por página desde 17/12/2026, BUG-1419). Ligada, o que o robô
 * acha na pasta dela na rede entra nos Arquivos.
 */
export function EmpresasDaPastaDeRede({ empresas, somenteLeitura }: { empresas: EmpresaDaRede[]; somenteLeitura: boolean }) {
  const toast = useToast();
  const [pendente, startTransition] = useTransition();
  const [trocadas, setTrocadas] = useState<Record<string, boolean>>({});
  const ligada = (e: EmpresaDaRede) => trocadas[e.id] ?? e.ligada;

  function trocar(e: EmpresaDaRede, nova: boolean) {
    setTrocadas((t) => ({ ...t, [e.id]: nova }));
    startTransition(async () => {
      const r = await definirPastaDeRedeDaEmpresa(e.id, nova).catch(() => ({ erro: "Não foi possível salvar agora. Tente de novo em instantes." }));
      if ("erro" in r) {
        setTrocadas((t) => ({ ...t, [e.id]: !nova }));
        toast.error(r.erro);
        return;
      }
      toast.success(nova ? `Pasta de rede ligada para ${e.nome}.` : `Pasta de rede desligada para ${e.nome}.`);
    });
  }

  return (
    <TabelaPadrao>
      <table className="w-full">
        <thead>
          <tr>
            <th className="c41-a-esquerda">Empresa</th>
            <th className={CURTA}>CNPJ</th>
            <th className={CURTA}>Arquivos recebidos</th>
            <th className={CURTA}>Último em</th>
            <th className={CURTA}>Pasta de rede</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {empresas.map((e) => (
            <tr key={e.id}>
              <td className="c41-a-esquerda font-medium text-fg">{e.nome}</td>
              <td className={CURTA}>{e.cnpj ? formatCnpj(e.cnpj) : "—"}</td>
              <td className={CURTA}>{e.recebidos === 0 ? "Nenhum" : formatarNumero(e.recebidos, 0)}</td>
              <td className={CURTA}>{e.ultimoEm ? formatInstantDateTime(new Date(e.ultimoEm), { dateStyle: "short", timeStyle: "short" }) : "—"}</td>
              <td className={CURTA}>
                <Switch
                  size="sm"
                  checked={ligada(e)}
                  onCheckedChange={(v) => trocar(e, v)}
                  disabled={somenteLeitura || pendente}
                  rotulo={ligada(e) ? "Ligada" : "Desligada"}
                  aria-label={`Pasta de rede nos Arquivos para ${e.nome}`}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </TabelaPadrao>
  );
}
