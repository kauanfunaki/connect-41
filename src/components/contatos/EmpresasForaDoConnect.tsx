"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Checkbox";
import { BlocoRecolhivel } from "@/components/ui/BlocoRecolhivel";
import { useConfirm } from "@/components/ui/useConfirm";
import { formatCnpj } from "@/lib/format";
import type { EmpresaForaDoConnect } from "@/lib/contatos/empresasDoAcessorias";

/**
 * As empresas ativas no Acessórias que não estão no Connect (16/12/2026,
 * FUN-1388): marcar e cadastrar. Começa sem nenhuma marcada; a que já tem ficha
 * parada não tem caixa, só o link.
 */
export function EmpresasForaDoConnect({ empresas, cadastrar }: { empresas: EmpresaForaDoConnect[]; cadastrar: (cnpjs: string[]) => Promise<{ error: string } | null> }) {
  const { dialog, requestConfirm } = useConfirm();
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const livres = empresas.filter((e) => !e.existente);
  const contatos = empresas.reduce((t, e) => t + e.contatos, 0);
  const todas = livres.length > 0 && marcadas.size === livres.length;
  const n = (q: number, um: string, varios: string) => `${q} ${q === 1 ? um : varios}`;
  const marcar = (cnpj: string, sim: boolean) =>
    setMarcadas((antes) => {
      const depois = new Set(antes);
      if (sim) depois.add(cnpj);
      else depois.delete(cnpj);
      return depois;
    });

  return (
    <>
      <BlocoRecolhivel titulo="Empresas que não estão no Connect" resumo={`${empresas.length} · ${n(contatos, "contato", "contatos")}`}>
        <div className="flex flex-col gap-3">
          <p className="text-helper text-fg-muted">
            Estão ativas no Acessórias. O cadastro usa os dados de lá e, no que faltar, os da Receita. Cliente pessoa física (CPF) não entra aqui: cadastre em Nova empresa.
          </p>
          {livres.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Checkbox
                label={`Marcar todas (${livres.length})`}
                checked={todas}
                ref={(el) => {
                  if (el) el.indeterminate = marcadas.size > 0 && !todas;
                }}
                onChange={(e) => setMarcadas(e.target.checked ? new Set(livres.map((l) => l.cnpj)) : new Set())}
              />
              <Button
                variant="secondary"
                disabled={marcadas.size === 0}
                onClick={() =>
                  requestConfirm(
                    {
                      title: `Cadastrar ${n(marcadas.size, "empresa", "empresas")} no Connect?`,
                      description: "Elas entram como ativas, com a filial ligada à matriz quando a matriz estiver no Connect. Leva alguns segundos por empresa, e a prévia volta no fim.",
                      confirmLabel: "Cadastrar",
                    },
                    () => cadastrar([...marcadas])
                  )
                }
              >
                {marcadas.size > 0 ? `Cadastrar no Connect (${marcadas.size})` : "Cadastrar no Connect"}
              </Button>
            </div>
          )}
          <ul className="flex flex-col divide-y divide-border">
            {empresas.map((e) => {
              const detalhe = [formatCnpj(e.cnpj), e.filial ? "filial" : null, e.contatos === 0 ? "sem contato" : n(e.contatos, "contato", "contatos")].filter(Boolean).join(" · ");
              return (
                <li key={e.cnpj} className="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
                  {e.existente ? (
                    <span className="min-w-0 break-words text-body text-fg">{e.nome}</span>
                  ) : (
                    <Checkbox label={e.nome} helper={e.erro ? `Não entrou: ${e.erro}` : undefined} checked={marcadas.has(e.cnpj)} onChange={(ev) => marcar(e.cnpj, ev.target.checked)} />
                  )}
                  <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 text-helper text-fg-muted sm:justify-end sm:text-right">
                    {detalhe}
                    {e.existente && (
                      <Button variant="link" href={e.existente.href}>
                        Já existe, {e.existente.situacao}: abrir a ficha
                      </Button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </BlocoRecolhivel>
      {dialog}
    </>
  );
}
