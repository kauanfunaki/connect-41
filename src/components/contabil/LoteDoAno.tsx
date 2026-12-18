"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { Selo } from "@/components/ui/Selo";
import { CampoForm } from "@/components/ui/CampoForm";
import { RadioGroup } from "@/components/ui/RadioGroup";
import { TabelaContabil, hrefContabil } from "./TabelaContabil";
import { situacaoDoMes, type MesDoAno } from "@/lib/contabil/lote";

const mesBr = (aaaamm: string) => aaaamm.split("-").reverse().join("/");
const numero = (n: number | null) => (n === null ? "—" : String(n));

/**
 * O passo 7, "Geração em lote" (03/11/2026), com "O ano" na frente (18/12/2026,
 * MIG-1085, desenho B): os doze meses numa tabela — o que entrou, o que a
 * Domínio já tem, o que sobe, os pagamentos sem nota e as saídas — e se o mês
 * pode duplicar. "Baixar o ano" deixa de fora as entradas do mês que pode
 * duplicar; o mês baixado sozinho, pela linha dele, as leva. Cada mês vira uma
 * pasta no ZIP, e o _RESUMO.csv diz o que saiu e o que ficou de fora.
 */
export function LoteDoAno({ empresaId, ano, meses }: { empresaId: string; ano: number; meses: MesDoAno[] }) {
  const router = useRouter();
  const params = useSearchParams();
  const [formato, setFormato] = useState("xlsx");
  const atual = new Date().getFullYear();
  const anos = Array.from({ length: 6 }, (_, i) => String(atual - i));
  const zip = (q: Record<string, string>) => "/api/contabil/lote?" + new URLSearchParams({ empresa: empresaId, formato, ...q });
  const situacoes = meses.map((m) => ({ m, s: situacaoDoMes(m) }));
  const foraDoZip = situacoes.filter(({ s }) => s.foraDoZip).map(({ m }) => mesBr(m.competencia));
  return <div className="space-y-4 min-w-0">
    <div className="flex flex-wrap items-end gap-4">
      <CampoForm label="Ano" htmlFor="lote-do-ano" className="w-32">
        <Select id="lote-do-ano" value={String(ano)} onChange={(e) => router.push(hrefContabil(new URLSearchParams(params.toString()), { mes: e.target.value + "-01" }))}>{anos.map((a) => <option key={a} value={a}>{a}</option>)}</Select>
      </CampoForm>
      <RadioGroup variante="linha" legenda="Formato" valor={formato} onChange={setFormato} opcoes={[{ valor: "xlsx", rotulo: "Planilha (.xlsx)" }, { valor: "txt", rotulo: "Texto (.txt)" }]} />
      <span className="ml-auto flex flex-wrap items-center gap-2">
        {foraDoZip.map((m) => <Selo key={m} tom="atencao" dica="Sem o SPED nem o relatório de entradas da Domínio: as entradas deste mês ficam fora do ZIP do ano.">{m} fica fora</Selo>)}
        <Button href={zip({ ano: String(ano) })} download><Download size={14} aria-hidden />Baixar o ano</Button>
      </span>
    </div>
    <TabelaContabil local colunas={["Competência", "Entradas", "Já na Domínio", "Vão subir", "Sem nota", "Saídas (dias)", "Situação", ""]} linhas={situacoes.map(({ m, s }) => ({
      id: m.competencia,
      celulas: [
        mesBr(m.competencia),
        m.estado === "futuro" ? "—" : String(m.entradas),
        m.estado === "futuro" ? "—" : String(m.jaNaDominio),
        m.estado === "futuro" ? "—" : String(m.vaoSubir),
        m.estado === "futuro" ? "—" : numero(m.semNota),
        m.estado === "futuro" ? "—" : numero(m.diasDeSaida),
        <Selo key="s" tom={s.tom}>{s.frase}</Selo>,
        m.estado !== "futuro" && !m.erro && <Button key="b" size="xs" variant="secondary" href={zip({ mes: m.competencia })} download>Baixar</Button>,
      ],
    }))} />
  </div>;
}
