"use client";
// Os históricos da Domínio (18/12/2026, MIG-1085): a relação de históricos
// padrões sobe pela tela, no lugar do script da TI, e dá a descrição do código
// na regra e no relatório. Cada envio substitui a relação inteira.
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useToast } from "@/components/ui/Toast";
import { formatInstantDateTime } from "@/lib/format";
import { contarItens } from "@/components/shared/CascoDaTabela";
import { TabelaContabil } from "./TabelaContabil";
import { carregarHistoricos } from "@/app/(app)/sped-contabil/actions";

export function HistoricosDaDominio({ empresaId, historicos, carregadosEm, podeAgir, daMatriz }: { empresaId: string; historicos: { codigo: string; descricao: string }[]; carregadosEm: Date | null; podeAgir: boolean; daMatriz: string | null }) {
  const router = useRouter();
  const toast = useToast();
  const [pendente, iniciar] = useTransition();
  const arquivo = useRef<HTMLInputElement>(null);
  function enviar(lista: FileList | null) {
    const f = lista?.[0];
    if (!f) return;
    const dados = new FormData();
    dados.set("empresa", empresaId);
    dados.set("arquivo", f);
    iniciar(async () => {
      const r = await carregarHistoricos(dados);
      if (r.ok) { toast.success(r.mensagem); router.refresh(); } else toast.error(r.erro);
      if (arquivo.current) arquivo.current.value = "";
    });
  }
  return <div className="space-y-4 min-w-0">
    <Card className="p-5 space-y-3">
      <div>
        <h3 className="text-card-title font-semibold text-fg">Relação de históricos da Domínio</h3>
        <p className="mt-1 text-label text-fg-secondary">
          {historicos.length
            ? `${contarItens(historicos.length, "histórico", "históricos")}${carregadosEm ? `, enviada em ${formatInstantDateTime(carregadosEm)}` : ""}${daMatriz ? `, da matriz (${daMatriz})` : ""}.`
            : "Ainda não enviada. Exporte a relação de históricos padrões na Domínio, abra no Excel e salve como .xlsx ou .csv."}
        </p>
      </div>
      {podeAgir && <>
        <input ref={arquivo} type="file" accept=".xlsx,.csv,.txt" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => enviar(e.target.files)} />
        <Button variant="secondary" size="sm" loading={pendente} onClick={() => arquivo.current?.click()}><Upload size={14} aria-hidden /> {historicos.length ? "Enviar a relação atualizada" : "Enviar a relação de históricos"}</Button>
      </>}
    </Card>
    <TabelaContabil local pesquisar vazio="Nenhum histórico enviado." colunas={["Código", "Descrição"]} linhas={historicos.map((h) => ({ id: h.codigo, celulas: [h.codigo, h.descricao] }))} />
  </div>;
}
