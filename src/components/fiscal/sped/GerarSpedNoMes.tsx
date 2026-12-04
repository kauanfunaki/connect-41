"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Zap } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { FormFooter } from "@/components/ui/FormFooter";
import { Modal } from "@/components/ui/Modal";
import { Select } from "@/components/ui/Select";
import { formatarCompetencia } from "@/lib/format";
import { hrefDoExecutar } from "@/lib/fiscal/sped/progresso";
import { ROTULO_DA_OBRIGACAO } from "./AcompanhamentoDaGeracao";

type Obrigacao = keyof typeof ROTULO_DA_OBRIGACAO;

/**
 * "Gerar SPED" como botão (04/12/2026, MIG-1056, desenho B do Executar): ao
 * clicar, a janela pede a obrigação e se é original ou retificadora. A
 * competência é a do filtro do alto; o pedido vai para a fila do Connect
 * (`gerar_sped`), o mesmo do Gerar SPED, e o agente do motor vem buscar. Quem
 * pede é quem está logado. O que falta no cadastro para o ICMS/IPI volta na
 * recusa do servidor, com a lista do que completar.
 */
export function GerarSpedNoMes({ empresa, competencia, revisao, obrigacoes, bloqueio }: {
  empresa: string;
  competencia: string;
  revisao: number;
  obrigacoes: { icms: boolean; contribuicoes: boolean };
  /** Por que não dá para pedir agora (perfil, Orquestrador desligado). */
  bloqueio: string | null;
}) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [obrigacao, setObrigacao] = useState<Obrigacao>(obrigacoes.icms ? "icms_ipi" : "contribuicoes");
  const [tipo, setTipo] = useState<"0" | "1">("0");
  const [chave, setChave] = useState(() => crypto.randomUUID());
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const nenhuma = !obrigacoes.icms && !obrigacoes.contribuicoes;

  async function pedir(e: FormEvent) {
    e.preventDefault();
    setEnviando(true);
    setErro(null);
    try {
      const r = await fetch("/api/fiscal/sped/local/acao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa, competencia, revisao, aba: "gerar", acao: "gerar", dados: { obrigacao, tipo, chave } }) });
      const corpo = await r.json().catch(() => null) as { error?: string } | null;
      if (!r.ok) { setErro(corpo?.error ?? "Não foi possível pedir a geração."); if (r.status < 500) setChave(crypto.randomUUID()); return; }
      setChave(crypto.randomUUID());
      setAberto(false);
      router.push(hrefDoExecutar({ empresa, competencia }));
      router.refresh();
    } catch {
      setErro("Sem resposta do Connect agora. Tente de novo.");
    } finally {
      setEnviando(false);
    }
  }

  return <>
    <Button onClick={() => { setErro(null); setAberto(true); }} disabled={!!bloqueio || nenhuma} title={bloqueio ?? (nenhuma ? "Seu perfil não abre nenhuma das obrigações." : undefined)}><Zap size={14} aria-hidden /> Gerar SPED</Button>
    <Modal open={aberto} onClose={() => setAberto(false)} title={`Gerar SPED de ${formatarCompetencia(competencia)}`}>
      <form onSubmit={pedir} className="space-y-4">
        <CampoForm label="Obrigação" htmlFor="gerar-obrigacao" required>
          <Select id="gerar-obrigacao" value={obrigacao} onChange={(e) => setObrigacao(e.target.value as Obrigacao)}>
            {obrigacoes.icms && <option value="icms_ipi">{ROTULO_DA_OBRIGACAO.icms_ipi}</option>}
            {obrigacoes.contribuicoes && <option value="contribuicoes">{ROTULO_DA_OBRIGACAO.contribuicoes}</option>}
          </Select>
        </CampoForm>
        <CampoForm label="Tipo do arquivo" htmlFor="gerar-tipo" required>
          <Select id="gerar-tipo" value={tipo} onChange={(e) => setTipo(e.target.value === "1" ? "1" : "0")}>
            <option value="0">Original</option>
            <option value="1">Retificadora</option>
          </Select>
        </CampoForm>
        {obrigacao === "contribuicoes" && <p className="text-helper text-fg-secondary">O EFD Contribuições é da raiz do CNPJ, em nome da matriz.</p>}
        <FormFooter pending={enviando} submitLabel="Gerar SPED" pendingLabel="Pondo na fila…" onCancel={() => setAberto(false)} erro={erro} />
      </form>
    </Modal>
  </>;
}
