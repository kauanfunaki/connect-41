"use client";

import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { IconeDoArquivo } from "@/components/arquivos/IconeDoArquivo";
import { Button } from "@/components/ui/Button";
import { CampoDeBusca } from "@/components/ui/CampoDeBusca";
import { Checkbox } from "@/components/ui/Checkbox";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";
import { buscarArquivosParaATransferencia } from "@/app/(app)/transferencias/anexosActions";
import type { ArquivoEscolhido } from "@/lib/transferencias/anexosNaTela";

/**
 * Escolher documentos que já estão nos Arquivos da empresa, sem baixar e subir
 * de novo (17/12/2026, FUN-1421). Busca pelo nome, marca um ou vários; vai uma
 * cópia, e o original fica onde está.
 */
export function EscolherDosArquivos({
  companyId,
  jaEscolhidos = [],
  onClose,
  onEscolher,
}: {
  companyId: string;
  jaEscolhidos?: readonly string[];
  onClose: () => void;
  /** Devolve a frase do erro, ou nada quando deu certo. */
  onEscolher: (arquivos: ArquivoEscolhido[]) => Promise<string | void> | string | void;
}) {
  const [termo, setTermo] = useState("");
  const [achados, setAchados] = useState<ArquivoEscolhido[] | null>(null);
  const [marcados, setMarcados] = useState<ArquivoEscolhido[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [buscando, buscar] = useTransition();
  const [salvando, salvar] = useTransition();
  const marcado = (id: string) => marcados.some((m) => m.id === id);
  // Os marcados de uma busca anterior continuam à vista na seguinte.
  const lista = [...marcados.filter((m) => !achados?.some((a) => a.id === m.id)), ...(achados ?? []).filter((a) => !jaEscolhidos.includes(a.id))];

  return (
    <Modal open onClose={onClose} title="Escolher dos Arquivos" maxWidth="max-w-xl">
      <div className="flex flex-col gap-4">
        <form
          role="search"
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            // A janela mora dentro do formulário da nova transferência: sem isto, o envio
            // daqui sobe até ele (pela árvore do React) e manda a transferência.
            e.stopPropagation();
            const t = String(new FormData(e.currentTarget).get("arquivo") ?? "").trim();
            if (t.length < 2) return setAchados(null);
            buscar(async () => setAchados(await buscarArquivosParaATransferencia(companyId, t)));
          }}
        >
          <div className="min-w-0 flex-1">
            <CampoDeBusca
              id="transferencia-buscar-arquivo"
              name="arquivo"
              value={termo}
              onChange={(e) => setTermo(e.target.value)}
              enviarAoLimpar={false}
              placeholder="Nome do arquivo"
              aria-label="Buscar arquivo da empresa pelo nome"
              autoFocus
            />
          </div>
          <Button type="submit" variant="secondary" loading={buscando} disabled={termo.trim().length < 2}>
            <Search size={14} aria-hidden /> Buscar
          </Button>
        </form>

        {achados && lista.length === 0 && <VazioDeSecao>Nenhum arquivo com esse nome nas pastas desta empresa.</VazioDeSecao>}
        {lista.length > 0 && (
          <ul className="max-h-80 divide-y divide-border overflow-y-auto overscroll-contain rounded-md border border-border" aria-label="Arquivos da empresa">
            {lista.map((a) => (
              <li key={a.id} className="px-3 py-2">
                <Checkbox
                  checked={marcado(a.id)}
                  onChange={() => setMarcados((m) => (marcado(a.id) ? m.filter((x) => x.id !== a.id) : [...m, a]))}
                  label={
                    <span className="flex min-w-0 items-center gap-2">
                      <IconeDoArquivo nome={a.nome} size={16} />
                      <span className="min-w-0 wrap-anywhere">
                        {a.nome} <span className="text-fg-muted">· {a.pasta}</span>
                      </span>
                    </span>
                  }
                />
              </li>
            ))}
          </ul>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setErro(null);
            salvar(async () => {
              const r = await onEscolher(marcados);
              if (r) setErro(r);
            });
          }}
        >
          <FormFooter
            pending={salvando}
            submitLabel={marcados.length > 1 ? `Anexar ${marcados.length} arquivos` : "Anexar"}
            pendingLabel="Anexando…"
            submitDisabled={marcados.length === 0}
            onCancel={onClose}
            erro={erro}
          />
        </form>
      </div>
    </Modal>
  );
}
