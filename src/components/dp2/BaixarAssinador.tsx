"use client";

import { Download } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Aviso } from "@/components/ui/Aviso";
import { assinadorDesatualizado, ENDERECO_DO_DOWNLOAD_DO_ASSINADOR, VERSAO_DO_ASSINADOR } from "@/lib/dp2/esocial/versaoDoAssinador";

/** O botão que baixa o Assinador deste deploy (FUN-1353). */
export function BotaoBaixarAssinador({ variante = "secondary" }: { variante?: "secondary" | "link" }) {
  return (
    <Button href={ENDERECO_DO_DOWNLOAD_DO_ASSINADOR} download="AssinadorDoConnect.exe" variant={variante} size="sm">
      <Download size={14} /> Baixar o Assinador
    </Button>
  );
}

/**
 * O Assinador não respondeu neste computador (15/12/2026, FUN-1353): em vez de
 * "peça ao TI", baixar e ativar. Ao abrir, o Assinador se instala na pasta do
 * usuário e passa a abrir com o Windows, sem pedir administrador.
 */
export function AvisoSemAssinador({ aoProcurar }: { aoProcurar: () => void }) {
  return (
    <Aviso tom="atencao">
      <div className="flex flex-col gap-2">
        <p>O Assinador do Connect não respondeu neste computador. Ele assina com o certificado ligado no CertDigital.</p>
        <ol className="list-decimal pl-5 text-helper">
          <li>Baixe o Assinador.</li>
          <li>Abra o arquivo baixado. Se o Windows avisar, clique em &quot;Mais informações&quot; e em &quot;Executar assim mesmo&quot;. Ele se instala e passa a abrir com o Windows.</li>
          <li>Volte aqui e procure de novo.</li>
        </ol>
        <div className="flex flex-wrap items-center gap-2">
          <BotaoBaixarAssinador />
          <Button variant="ghost" size="sm" onClick={aoProcurar}>
            Procurar de novo
          </Button>
        </div>
      </div>
    </Aviso>
  );
}

/** O Assinador da máquina é mais antigo que o deste deploy: avisa e oferece o novo. */
export function AvisoAssinadorDesatualizado({ versao }: { versao: string | null | undefined }) {
  if (!assinadorDesatualizado(versao)) return null;
  return (
    <Aviso tom="atencao">
      O Assinador deste computador é a versão {versao || "antiga"}; a atual é a {VERSAO_DO_ASSINADOR}. Baixe e abra o novo: ele troca o antigo sozinho.{" "}
      <BotaoBaixarAssinador variante="link" />
    </Aviso>
  );
}
