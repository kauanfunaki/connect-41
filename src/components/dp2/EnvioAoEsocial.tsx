"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { Select } from "@/components/ui/Select";
import { CampoForm } from "@/components/ui/CampoForm";
import { TD, TH, TR } from "@/components/dp2/Secao";
import { TabelaPadrao } from "@/components/shared/ListaResponsiva";
import { formatCnpj, formatInstantDateTime } from "@/lib/format";
import { certificadoDaEmpresa, consultarLote, enviarLote, statusDoAssinador, type CertificadoNoWindows } from "@/lib/dp2/esocial/assinador";
import { aplicarRetornoEsocialAction, prepararEnvioEsocialAction, registrarEnvioEsocialAction } from "@/app/(app)/dp2/acoes/envioEsocial";

type Grupo = "1" | "2" | "3";
const GRUPOS: { grupo: Grupo; nome: string }[] = [
  { grupo: "1", nome: "Tabelas" },
  { grupo: "2", nome: "Não periódicos" },
  { grupo: "3", nome: "Periódicos" },
];

export type LoteEsperando = { protocolo: string; enviadoEm: string | null; eventos: number; tipos: string[] };

const dataHora = (iso: string | null) => (iso ? formatInstantDateTime(new Date(iso)) : "");

/**
 * Enviar os eventos prontos ao eSocial pelo Assinador do Connect e consultar o
 * retorno (07/12/2026, funcionalidade-668). MEDIDA TEMPORÁRIA, como o
 * Assinador, e só para a produção restrita: o Assinador recusa outro ambiente.
 */
export function EnvioAoEsocial({
  companyId,
  cnpj,
  prontos,
  s1000Aceito,
  lotes,
}: {
  companyId: string;
  cnpj: string | null;
  prontos: Record<Grupo, number>;
  s1000Aceito: boolean;
  lotes: LoteEsperando[];
}) {
  const router = useRouter();
  const [certs, setCerts] = useState<CertificadoNoWindows[] | null>(null);
  const [semAssinador, setSemAssinador] = useState<string | null>(null);
  const [thumbprint, setThumbprint] = useState("");
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [resultado, setResultado] = useState<{ ok: boolean; texto: string } | null>(null);

  const procurar = useCallback(async () => {
    const s = await statusDoAssinador();
    if (!s.ok) {
      setSemAssinador(s.erro);
      setCerts(null);
      return;
    }
    setSemAssinador(null);
    const ligados = s.certificados.filter((c) => c.chaveAcessivel);
    setCerts(ligados);
    setThumbprint((t) => t || certificadoDaEmpresa(ligados, cnpj)?.thumbprint || "");
  }, [cnpj]);

  useEffect(() => {
    let vivo = true;
    void statusDoAssinador().then((s) => {
      if (!vivo) return;
      if (!s.ok) {
        setSemAssinador(s.erro);
        return;
      }
      const ligados = s.certificados.filter((c) => c.chaveAcessivel);
      setCerts(ligados);
      setThumbprint((t) => t || certificadoDaEmpresa(ligados, cnpj)?.thumbprint || "");
    });
    return () => {
      vivo = false;
    };
  }, [cnpj]);

  const enviar = async (grupo: Grupo) => {
    setResultado(null);
    setOcupado(`enviar-${grupo}`);
    try {
      const lote = await prepararEnvioEsocialAction(companyId, grupo);
      if (!lote.ok) return setResultado({ ok: false, texto: lote.erro });
      const r = await enviarLote({ cnpj: lote.cnpj, grupo, eventos: lote.eventos.map((e) => ({ id: e.id, xml: e.xml })), thumbprint });
      if (!r.ok) return setResultado({ ok: false, texto: r.erro });
      const reg = await registrarEnvioEsocialAction(
        companyId,
        lote.eventos.map((e) => e.id),
        { cdResposta: r.cdResposta, descResposta: r.descResposta, protocolo: r.protocolo, ocorrencias: r.ocorrencias, certificado: r.certificado }
      );
      setResultado(reg.ok ? { ok: true, texto: reg.texto } : { ok: false, texto: reg.erro });
      router.refresh();
    } finally {
      setOcupado(null);
    }
  };

  const consultar = async (protocolo: string) => {
    if (!cnpj) return;
    setResultado(null);
    setOcupado(protocolo);
    try {
      const r = await consultarLote({ cnpj, protocolo, thumbprint });
      if (!r.ok) return setResultado({ ok: false, texto: r.erro });
      const reg = await aplicarRetornoEsocialAction(companyId, protocolo, { cdResposta: r.cdResposta, descResposta: r.descResposta, ocorrencias: r.ocorrencias, eventos: r.eventos });
      setResultado(reg.ok ? { ok: true, texto: reg.texto } : { ok: false, texto: reg.erro });
      router.refresh();
    } finally {
      setOcupado(null);
    }
  };

  const semCertificado = !thumbprint;

  return (
    <div className="flex flex-col gap-3">
      <Aviso tom="teste">Envio em teste: só para a produção restrita do eSocial (tpAmb 2), que não vale como entrega.</Aviso>

      {semAssinador ? (
        <Aviso tom="atencao">
          {semAssinador}{" "}
          <Button variant="link" onClick={() => void procurar()}>
            Procurar de novo
          </Button>
        </Aviso>
      ) : certs === null ? (
        <p className="text-helper text-fg-muted" role="status">
          Procurando o Assinador do Connect…
        </p>
      ) : certs.length === 0 ? (
        <Aviso tom="atencao">
          Nenhum certificado ligado. Ligue no CertDigital o da empresa (ou o do escritório, com procuração) e{" "}
          <Button variant="link" onClick={() => void procurar()}>
            procure de novo
          </Button>
          .
        </Aviso>
      ) : (
        <>
          {/* Certificados ligados, mas não o da empresa (FUN-668): diz qual ligar. */}
          {cnpj && !certs.some((c) => certificadoDaEmpresa([c], cnpj)) && (
            <Aviso tom="atencao">
              O certificado da empresa (CNPJ {formatCnpj(cnpj)}) não está ligado. Ligue o e-CNPJ dela no CertDigital e{" "}
              <Button variant="link" onClick={() => void procurar()}>
                procure de novo
              </Button>
              , ou escolha abaixo o do escritório, se ele tiver procuração eletrônica da empresa no eSocial.
            </Aviso>
          )}
          <CampoForm label="Certificado" htmlFor="certificadoDoEnvio" dica="O da empresa, ou o do escritório com procuração eletrônica no eSocial.">
          <Select id="certificadoDoEnvio" value={thumbprint} onChange={(e) => setThumbprint(e.target.value)}>
            <option value="">Escolha…</option>
            {certs.map((c) => (
              <option key={c.thumbprint} value={c.thumbprint}>
                {c.nome}
                {c.documento ? ` · ${c.documento}` : ""}
                {certificadoDaEmpresa([c], cnpj) ? " (da empresa)" : ""}
              </option>
            ))}
          </Select>
        </CampoForm>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {GRUPOS.map(({ grupo, nome }) => (
          <Button
            key={grupo}
            variant={grupo === "1" ? "primary" : "secondary"}
            size="sm"
            onClick={() => void enviar(grupo)}
            loading={ocupado === `enviar-${grupo}`}
            loadingLabel="Enviando…"
            disabled={Boolean(ocupado) || semCertificado || !cnpj || prontos[grupo] === 0 || (grupo !== "1" && !s1000Aceito)}
          >
            Enviar {nome.toLowerCase()} ({prontos[grupo]})
          </Button>
        ))}
      </div>
      {!s1000Aceito && <p className="text-helper text-fg-muted">O primeiro envio leva só o S-1000; os outros eventos saem depois que o eSocial aceitar o empregador.</p>}

      {lotes.length > 0 && (
        <TabelaPadrao>
          <table className="w-full min-w-140">
            <thead>
              <tr>
                <th className={TH}>Lote esperando retorno</th>
                <th className={TH}>Enviado em</th>
                <th className={TH}>Eventos</th>
                <th className={TH}>
                  <span className="sr-only">Ações</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lotes.map((l) => (
                <tr key={l.protocolo} className={TR}>
                  <td className={`${TD} tabular-nums`}>{l.protocolo}</td>
                  <td className={`${TD} whitespace-nowrap text-fg-muted`}>{dataHora(l.enviadoEm)}</td>
                  <td className={TD}>
                    {l.eventos} · {l.tipos.join(", ")}
                  </td>
                  <td className={TD}>
                    <Button variant="ghost" size="xs" onClick={() => void consultar(l.protocolo)} loading={ocupado === l.protocolo} loadingLabel="Consultando…" disabled={Boolean(ocupado) || semCertificado}>
                      Consultar o retorno
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </TabelaPadrao>
      )}

      {!cnpj && <Aviso tom="atencao">A empresa está sem CNPJ (ou CPF, se pessoa física) no cadastro.</Aviso>}
      {resultado && (
        <div role="status">
          <Aviso tom={resultado.ok ? "sucesso" : "atencao"}>{resultado.texto}</Aviso>
        </div>
      )}
    </div>
  );
}
