"use client";

import { useState, useTransition } from "react";
import { ExternalLink, FilePlus2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { Aviso } from "@/components/ui/Aviso";
import { CampoForm } from "@/components/ui/CampoForm";
import { FieldGrid } from "@/components/ui/FieldGrid";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { CampoMes } from "@/components/ui/CampoMes";
import { CampoData } from "@/components/ui/CampoData";
import { useToast } from "@/components/ui/Toast";
import { UFS } from "@/lib/obrigacoes/formulario";
import { ESFERA_DO_TIPO, ROTULO_DO_TIPO_DO_PORTAL, TIPOS_DO_PORTAL, ehTipoDoPortal, nomeDoDocumento, ondeGerar, type TipoDoPortal } from "@/lib/guias/doPortal";
import { lerGuiaDoPdfAction, registrarGuiaDoPortalAction, type LeituraParaOFormulario } from "@/app/(app)/documentos-fiscais/guias/actions";

type Empresa = { id: string; uf: string | null; cidade: string | null };

const VAZIA: LeituraParaOFormulario = { achouLinha: false, linhaDigitavel: "", valor: "", vencimento: "", competencia: "", semTexto: false };

function Formulario({ empresa, aoFechar }: { empresa: Empresa; aoFechar: () => void }) {
  const toast = useToast();
  const [tipo, setTipo] = useState<TipoDoPortal>("ICMS");
  const [leitura, setLeitura] = useState<LeituraParaOFormulario | null>(null);
  // A cada leitura do PDF, os campos voltam com o que veio dele (a key remonta).
  const [rodada, setRodada] = useState(0);
  const [erro, setErro] = useState<string | null>(null);
  const [lendo, iniciarLeitura] = useTransition();
  const [salvando, iniciar] = useTransition();
  const onde = ondeGerar(tipo, empresa.uf, empresa.cidade);
  const municipal = ESFERA_DO_TIPO[tipo] === "MUNICIPAL";
  const valores = leitura ?? VAZIA;

  function lerPdf(arquivo: File | undefined) {
    setErro(null);
    if (!arquivo) return setLeitura(null);
    const form = new FormData();
    form.set("arquivo", arquivo);
    iniciarLeitura(async () => {
      const r = await lerGuiaDoPdfAction(form).catch(() => ({ ok: false as const, erro: "Não deu para ler o PDF agora. Preencha à mão." }));
      if (!r.ok) {
        setLeitura(VAZIA);
        setErro(r.erro);
      } else setLeitura(r.leitura);
      setRodada((n) => n + 1);
    });
  }

  function salvar(form: FormData) {
    setErro(null);
    iniciar(async () => {
      const r = await registrarGuiaDoPortalAction(form).catch(() => ({ ok: false as const, erro: "Não deu para registrar agora. Tente de novo." }));
      if (!r.ok) return setErro(r.erro);
      toast.success(`Guia registrada: ${r.descricao}. Está em Arquivos › Guias e em Guias do mês.`);
      aoFechar();
    });
  }

  return (
    <form action={salvar} className="flex flex-col gap-4">
      <input type="hidden" name="companyId" value={empresa.id} />
      <FieldGrid>
        <CampoForm label="Guia" htmlFor="guia-tipo" required>
          <Select id="guia-tipo" name="tipo" value={tipo} onChange={(e) => ehTipoDoPortal(e.target.value) && setTipo(e.target.value)}>
            {TIPOS_DO_PORTAL.map((t) => (
              <option key={t} value={t}>
                {ROTULO_DO_TIPO_DO_PORTAL[t]}
              </option>
            ))}
          </Select>
        </CampoForm>
        {tipo === "GNRE" && (
          <CampoForm label="UF favorecida" htmlFor="guia-uf" required dica="A UF a quem o ICMS é devido.">
            <Select id="guia-uf" name="ufFavorecida" defaultValue="" required>
              <option value="">Escolher</option>
              {UFS.map((uf) => (
                <option key={uf} value={uf}>
                  {uf}
                </option>
              ))}
            </Select>
          </CampoForm>
        )}
        {municipal && (
          <CampoForm label="Município" htmlFor="guia-municipio">
            <Input id="guia-municipio" name="municipio" defaultValue={empresa.cidade ?? ""} maxLength={80} />
          </CampoForm>
        )}
      </FieldGrid>

      <p className="text-fs-2 text-fg-secondary">
        Gere a {nomeDoDocumento(tipo, empresa.uf)} em{" "}
        {onde.url ? (
          <a href={onde.url} target="_blank" rel="noreferrer" className="text-brand underline inline-flex items-center gap-1">
            {onde.texto} <ExternalLink size={12} aria-hidden />
          </a>
        ) : (
          onde.texto
        )}{" "}
        e anexe aqui o PDF: o Connect lê a linha digitável, confere os dígitos e preenche o valor.
      </p>

      <CampoForm label="PDF da guia" htmlFor="guia-arquivo" required>
        <input
          id="guia-arquivo"
          name="arquivo"
          type="file"
          accept="application/pdf,.pdf"
          required
          className="text-fs-3"
          onChange={(e) => lerPdf(e.target.files?.[0])}
        />
      </CampoForm>
      {lendo && <p className="text-fs-2 text-fg-muted">Lendo o PDF…</p>}
      {!lendo && leitura && (
        <Aviso tom={leitura.achouLinha ? "sucesso" : "atencao"}>
          {leitura.achouLinha
            ? "Linha digitável encontrada e conferida. Confira o vencimento e a competência."
            : leitura.semTexto
              ? "O PDF não tem texto (parece escaneado): preencha os campos à mão."
              : "Não achamos uma linha digitável que confira: preencha ou copie do PDF."}
        </Aviso>
      )}

      <div key={rodada} className="flex flex-col gap-4">
        <FieldGrid>
          <CampoForm label="Competência" htmlFor="guia-competencia" required>
            <CampoMes id="guia-competencia" name="competencia" defaultValue={valores.competencia} required />
          </CampoForm>
          <CampoForm label="Vencimento" htmlFor="guia-vencimento" required>
            <CampoData id="guia-vencimento" name="vencimento" defaultValue={valores.vencimento} required />
          </CampoForm>
          <CampoForm label="Valor" htmlFor="guia-valor" required>
            <Input id="guia-valor" name="valor" defaultValue={valores.valor} inputMode="decimal" prefix="R$" placeholder="0,00" required />
          </CampoForm>
        </FieldGrid>
        <CampoForm label="Linha digitável" htmlFor="guia-linha" dica="Com ela, o valor é conferido e a mesma guia não entra duas vezes.">
          <Input id="guia-linha" name="linhaDigitavel" defaultValue={valores.linhaDigitavel} inputMode="numeric" maxLength={70} className="tabular-nums" />
        </CampoForm>
      </div>

      {erro && <Aviso>{erro}</Aviso>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="secondary" onClick={aoFechar} disabled={salvando}>
          Cancelar
        </Button>
        <Button type="submit" loading={salvando} loadingLabel="Registrando…" disabled={lendo}>
          Registrar a guia
        </Button>
      </div>
    </form>
  );
}

/**
 * "Registrar guia" (30/11/2026, funcionalidade-901): a guia de ICMS ou ISS
 * gerada no portal do estado ou da prefeitura entra no Connect pelo PDF.
 */
export function RegistrarGuiaDoPortal({ empresa, variante = "primary" }: { empresa: Empresa; variante?: "primary" | "secondary" }) {
  const [aberto, setAberto] = useState(false);
  return (
    <>
      <Button variant={variante} onClick={() => setAberto(true)}>
        <FilePlus2 size={14} aria-hidden /> Registrar guia
      </Button>
      <Modal open={aberto} onClose={() => setAberto(false)} title="Registrar guia estadual ou municipal" maxWidth="max-w-2xl">
        {aberto && <Formulario empresa={empresa} aoFechar={() => setAberto(false)} />}
      </Modal>
    </>
  );
}
