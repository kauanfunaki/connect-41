"use client";
// "Não vai para a contabilidade" (18/12/2026, MIG-1085): a pendência sai com
// motivo, só deste fornecedor ou do CFOP inteiro, como o "Desconsiderar" do
// passo 2 do SPED Generator. Quem tira é quem está logado.
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { CampoForm } from "@/components/ui/CampoForm";
import { Aviso } from "@/components/ui/Aviso";
import { RodapeDaJanela } from "@/components/ui/RodapeDaJanela";
import { useToast } from "@/components/ui/Toast";
import { escoposParaTirar } from "@/lib/contabil/pendencias";
import { deixarDeFora } from "@/app/(app)/sped-contabil/actions";

export type PendenciaParaTirar = { cnpjFornecedor: string; nomeFornecedor: string; cfop: string };

export function TirarDaContabilidade({ empresaId, pendencia: p, fechar, depois }: { empresaId: string; pendencia: PendenciaParaTirar; fechar: () => void; depois?: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const [motivo, setMotivo] = useState("");
  const [erro, setErro] = useState("");
  const [pendente, iniciar] = useTransition();
  const pode = escoposParaTirar(p);
  const tirar = (escopo: "fornecedor" | "cfop") => iniciar(async () => {
    setErro("");
    const r = await deixarDeFora({ empresa: empresaId, cnpjFornecedor: p.cnpjFornecedor, cfop: p.cfop, nomeFornecedor: p.nomeFornecedor, escopo, motivo });
    if (!r.ok) { setErro(r.erro); return; }
    toast.success(r.mensagem);
    router.refresh();
    (depois ?? fechar)();
  });
  return <Modal open onClose={() => { if (!pendente) fechar(); }} title="Não vai para a contabilidade" maxWidth="max-w-lg">
    <div className="space-y-4">
      <p className="text-label text-fg-secondary">As notas saem contadas em “Fora do relatório”, sem lançamento. Dá para reativar em De-para contábil › Regras.</p>
      <CampoForm label="Motivo" htmlFor="tirar-motivo">
        <Input id="tirar-motivo" value={motivo} maxLength={500} placeholder="Ex.: reembolso de despesa, lançado à mão" onChange={(e) => setMotivo(e.target.value)} />
      </CampoForm>
      {erro && <Aviso tom="perigo">{erro}</Aviso>}
      <RodapeDaJanela>
        <Button variant="ghost" disabled={pendente} onClick={fechar}>Cancelar</Button>
        {pode.fornecedor && <Button variant="secondary" loading={pendente} onClick={() => tirar("fornecedor")}>Só {p.nomeFornecedor || "este fornecedor"}{p.cfop ? ` no CFOP ${p.cfop}` : ""}</Button>}
        {pode.cfop && <Button loading={pendente} onClick={() => tirar("cfop")}>Todo o CFOP {p.cfop}</Button>}
      </RodapeDaJanela>
    </div>
  </Modal>;
}
