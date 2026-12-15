"use client";

import { useState } from "react";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { CampoForm } from "@/components/ui/CampoForm";
import { Select } from "@/components/ui/Select";
import { EscolhaComBusca } from "@/components/shared/EscolhaComBusca";
import { baixarPelaApi } from "@/components/dp2/FormularioDeDownload";
import { CampoComMascara } from "@/components/dp2/CampoComMascara";

type Documento = {
  chave: string;
  rotulo: string;
  /** O ano que o documento pede, e o de partida: o ano passado (quitação, informe) ou o de agora (ficha financeira). */
  ano?: "passado" | "atual";
  excel?: boolean;
  url: (q: { pessoa: string; empresa: string; ano: string; formato: string }) => string;
};

const q = (base: string, p: Record<string, string>) => `${base}?${new URLSearchParams(p)}`;

/** Os documentos do colaborador, cada um na rota que já existia (Documentos do contrato, Quitação, Ficha financeira, Informe, Relatórios cadastrais, Estágio, EPI). */
const DOCUMENTOS: Documento[] = [
  { chave: "FICHA", rotulo: "Ficha de registro de empregado", url: ({ pessoa }) => q("/api/dp2/documentos", { pessoa, tipo: "FICHA" }) },
  { chave: "EXPERIENCIA", rotulo: "Contrato de experiência", url: ({ pessoa }) => q("/api/dp2/documentos", { pessoa, tipo: "EXPERIENCIA" }) },
  { chave: "CTPS", rotulo: "Ficha de atualização da CTPS", url: ({ pessoa }) => q("/api/dp2/documentos", { pessoa, tipo: "CTPS" }) },
  { chave: "PPP", rotulo: "Histórico PPP (S-2240 e ASO)", url: ({ pessoa }) => q("/api/dp2/documentos", { pessoa, tipo: "PPP" }) },
  { chave: "CADASTRAL", rotulo: "Ficha cadastral do colaborador", url: ({ pessoa, empresa }) => q("/api/dp2/cadastrais", { empresa, relatorio: "ficha", pessoa }) },
  { chave: "QUITACAO", rotulo: "Termo de quitação anual", ano: "passado", url: ({ pessoa, ano }) => q("/api/dp2/quitacao", { pessoa, ano }) },
  { chave: "FICHA_FINANCEIRA", rotulo: "Ficha financeira anual", ano: "atual", excel: true, url: ({ pessoa, ano, formato }) => q("/api/dp2/ficha-financeira", { pessoa, ano, formato }) },
  { chave: "INFORME", rotulo: "Informe de rendimentos", ano: "passado", url: ({ pessoa, ano }) => q("/api/dp2/informe-rendimentos", { pessoa, ano }) },
  { chave: "ESTAGIO", rotulo: "Termo de compromisso de estágio", url: ({ pessoa }) => q("/api/dp2/estagio", { pessoa }) },
  { chave: "EPI", rotulo: "Ficha de controle de EPI", url: ({ pessoa }) => `/api/dp2/epi/${encodeURIComponent(pessoa)}` },
];

/**
 * O formulário único de download do colaborador (09/12/2026, MEL-1280,
 * escolhas R1 e X17 da página de opções do DP): Colaborador · Documento · Ano
 * quando pede · PDF ou Excel. Eram cinco formulários — três abrindo em outra
 * aba, que mostrava o JSON do erro quando a rota recusava. Agora o arquivo vem
 * na mesma tela, e a recusa aparece ao lado dos botões. O "⋯ › Documentos" da
 * linha do colaborador chega aqui com ele escolhido (X14).
 */
export function DownloadDeDocumentos({ pessoas, empresaId, anoAtual, personIdInicial = "" }: { pessoas: { id: string; nome: string }[]; empresaId: string; anoAtual: number; personIdInicial?: string }) {
  const [pessoa, setPessoa] = useState(personIdInicial);
  const [chave, setChave] = useState(DOCUMENTOS[0].chave);
  const doc = DOCUMENTOS.find((d) => d.chave === chave) ?? DOCUMENTOS[0];
  const [ano, setAno] = useState("");
  const anoDoDoc = ano || String(doc.ano === "passado" ? anoAtual - 1 : anoAtual);
  const [erro, setErro] = useState<string | null>(null);
  const [baixando, setBaixando] = useState(false);

  async function baixar(formato: "pdf" | "xlsx") {
    if (!pessoa) {
      setErro("Escolha o colaborador.");
      return;
    }
    setErro(null);
    setBaixando(true);
    try {
      setErro(await baixarPelaApi(doc.url({ pessoa, empresa: empresaId, ano: anoDoDoc, formato })));
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div className="flex flex-wrap items-end gap-4" aria-busy={baixando}>
      <CampoForm label="Colaborador" htmlFor="doc-pessoa" className="min-w-64 flex-1">
        <EscolhaComBusca id="doc-pessoa" value={pessoa} onChange={(v) => setPessoa(v)} placeholder="Digite o nome…" opcoes={pessoas.map((p) => ({ value: p.id, label: p.nome }))} />
      </CampoForm>
      <CampoForm label="Documento" htmlFor="doc-tipo" className="min-w-64">
        <Select
          id="doc-tipo"
          value={chave}
          onChange={(e) => {
            setChave(e.target.value);
            setAno("");
          }}
        >
          {DOCUMENTOS.map((d) => (
            <option key={d.chave} value={d.chave}>
              {d.rotulo}
            </option>
          ))}
        </Select>
      </CampoForm>
      {doc.ano && (
        <CampoForm label={chave === "INFORME" ? "Ano-calendário" : "Ano"} htmlFor="doc-ano" className="w-28">
          <CampoComMascara id="doc-ano" mascara="inteiro" maxDigitos={4} value={anoDoDoc} onChange={setAno} />
        </CampoForm>
      )}
      <Button type="button" variant="secondary" onClick={() => baixar("pdf")} disabled={baixando}>
        <Download size={14} aria-hidden="true" />
        {doc.excel ? "Baixar PDF" : "Baixar (PDF)"}
      </Button>
      {doc.excel && (
        <Button type="button" variant="ghost" onClick={() => baixar("xlsx")} disabled={baixando}>
          Baixar Excel
        </Button>
      )}
      {(baixando || erro) && (
        <span role="status" className={`text-helper ${erro ? "text-danger" : "text-fg-muted"}`}>
          {erro ?? "Gerando…"}
        </span>
      )}
    </div>
  );
}
