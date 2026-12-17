"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { normalizar } from "@/lib/buscaDeTelas";
import { empresasParaLigarNaRede, ligarPastaDeRedeEmLote } from "@/app/(app)/arquivos/modelo/actions";

type EmpresaParaLigar = { id: string; nome: string; cnpj: string | null };

/** As empresas da busca: pelo nome, sem acento, ou por parte do CNPJ. */
export function empresasDaBusca(empresas: readonly EmpresaParaLigar[], busca: string): EmpresaParaLigar[] {
  const termo = normalizar(busca);
  const digitos = busca.replace(/\D/g, "");
  if (!termo) return [...empresas];
  return empresas.filter((e) => normalizar(e.nome).includes(termo) || (digitos.length >= 3 && (e.cnpj ?? "").replace(/\D/g, "").includes(digitos)));
}

/**
 * "Ligar várias" (16/12/2026, MIG-1120): a carga da pasta de rede anda em lotes
 * de centenas de empresas, e o piloto ligava uma por vez. Marcar, ou "Todas as
 * ativas", e confirmar numa segunda tela, que diz quantas e o que acontece.
 */
export function LigarVariasNaRede({ haDesligadas }: { haDesligadas: boolean }) {
  const router = useRouter();
  const toast = useToast();
  // As centenas de empresas só vêm quando a janela abre (17/12/2026, BUG-1419).
  const [desligadas, setDesligadas] = useState<EmpresaParaLigar[] | null>(null);
  const [abrindo, startAbrindo] = useTransition();
  return (
    <>
      <Button onClick={() => startAbrindo(async () => setDesligadas(await empresasParaLigarNaRede()))} disabled={!haDesligadas} loading={abrindo} loadingLabel="Abrindo…">
        Ligar empresas
      </Button>
      <Modal open={desligadas !== null} onClose={() => setDesligadas(null)} title="Ligar empresas na pasta de rede" maxWidth="max-w-xl">
        {desligadas && (
          <Escolha
            desligadas={desligadas}
            aoLigar={(ids) => {
              setDesligadas(null);
              toast.success(`Pasta de rede ligada para ${ids.length} ${ids.length === 1 ? "empresa" : "empresas"}.`);
              router.refresh();
            }}
            aoFechar={() => setDesligadas(null)}
          />
        )}
      </Modal>
    </>
  );
}

function Escolha({ desligadas, aoLigar, aoFechar }: { desligadas: EmpresaParaLigar[]; aoLigar: (ids: string[]) => void; aoFechar: () => void }) {
  const [busca, setBusca] = useState("");
  const [marcadas, setMarcadas] = useState<ReadonlySet<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, startTransition] = useTransition();
  const visiveis = empresasDaBusca(desligadas, busca);
  const quantas = `${marcadas.size} ${marcadas.size === 1 ? "empresa" : "empresas"}`;

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        setErro(null);
        if (marcadas.size === 0) return setErro("Escolha ao menos uma empresa.");
        if (!confirmando) return setConfirmando(true);
        startTransition(async () => {
          const r = await ligarPastaDeRedeEmLote([...marcadas]);
          if ("erro" in r) return setErro(r.erro);
          aoLigar(r.ligadas);
        });
      }}
    >
      {confirmando ? (
        <div className="flex flex-col gap-2 text-body text-fg-secondary">
          <p className="font-medium text-fg">Ligar a pasta de rede de {quantas}?</p>
          <p>Na próxima volta do robô, o que houver nas pastas delas na rede, dentro do lote configurado, começa a entrar nos Arquivos. Nada muda na rede.</p>
          <p>Desligar depois é uma a uma, e para de trazer arquivos novos; o que já entrou fica.</p>
        </div>
      ) : (
        <>
          <CampoDeBusca compact enviarAoLimpar={false} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Nome ou CNPJ" aria-label="Buscar empresa" />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span aria-live="polite" className="text-helper text-fg-muted">
              {marcadas.size} de {desligadas.length} marcadas
            </span>
            <div className="flex items-center gap-1">
              <Button variant="ghost" size="xs" onClick={() => setMarcadas(new Set(desligadas.map((e) => e.id)))}>
                Todas as ativas
              </Button>
              {busca.trim() && (
                <Button variant="ghost" size="xs" onClick={() => setMarcadas((antes) => new Set([...antes, ...visiveis.map((e) => e.id)]))}>
                  As da busca
                </Button>
              )}
              <Button variant="ghost" size="xs" onClick={() => setMarcadas(new Set())}>
                Nenhuma
              </Button>
            </div>
          </div>
          <ul className="max-h-80 divide-y divide-border overflow-y-auto overscroll-contain rounded-md border border-border-strong">
            {visiveis.map((e) => (
              <li key={e.id} className="px-3 py-2">
                <Checkbox
                  label={
                    <span className="min-w-0 break-words">
                      {e.nome} <span className="text-fg-muted">{e.cnpj}</span>
                    </span>
                  }
                  checked={marcadas.has(e.id)}
                  onChange={(ev) =>
                    setMarcadas((antes) => {
                      const n = new Set(antes);
                      if (ev.target.checked) n.add(e.id);
                      else n.delete(e.id);
                      return n;
                    })
                  }
                />
              </li>
            ))}
            {visiveis.length === 0 && <li className="px-3 py-2 text-helper text-fg-muted">Nenhuma empresa com “{busca.trim()}”.</li>}
          </ul>
        </>
      )}
      <FormFooter
        pending={pendente}
        submitLabel={confirmando ? `Ligar ${quantas}` : "Continuar"}
        pendingLabel="Ligando…"
        cancelLabel={confirmando ? "Voltar" : undefined}
        onCancel={confirmando ? () => setConfirmando(false) : aoFechar}
        erro={erro}
      />
    </form>
  );
}
