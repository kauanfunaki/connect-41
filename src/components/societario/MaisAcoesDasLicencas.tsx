"use client";

import { useState } from "react";
import { Bot, FileSpreadsheet, Mail } from "lucide-react";
import { MenuDeMaisAcoes } from "@/components/ui/MenuDeMaisAcoes";
import { ItemDoMenu } from "@/components/ui/Popover";
import { AvisoPorEmail, type ConfiguracaoDoAvisoPorEmail } from "@/components/societario/AvisoPorEmail";
import { ImportarLicencas } from "@/components/societario/ImportarLicencas";

/**
 * O "⋯" de Licenças (17/12/2026, MEL-1416): a planilha, o e-mail diário e as
 * tarefas automáticas, que eram botões ao lado do "Nova licença". As janelas
 * moram fora do menu, que some ao fechar.
 */
export function MaisAcoesDasLicencas({ podeAgir, roboLigado, aviso }: { podeAgir: boolean; roboLigado: boolean; aviso: ConfiguracaoDoAvisoPorEmail }) {
  const [janela, setJanela] = useState<"planilha" | "email" | null>(null);
  if (!podeAgir && !roboLigado) return null;
  const n = aviso.emails.length;
  return (
    <>
      <MenuDeMaisAcoes rotulo="Mais ações das licenças" size="md" width={290} sempreMenu classeDoGatilho="h-9! w-9!">
        {({ close }) => (
          <>
            {podeAgir && (
              <>
                <ItemDoMenu
                  icone={<FileSpreadsheet />}
                  descricao="Várias licenças de uma vez, pelo modelo do Connect."
                  onClick={() => {
                    close();
                    setJanela("planilha");
                  }}
                >
                  Importar planilha
                </ItemDoMenu>
                <ItemDoMenu
                  icone={<Mail />}
                  descricao={aviso.ligado && n > 0 ? `Ligado, para ${n} ${n === 1 ? "e-mail" : "e-mails"}.` : "Desligado. O e-mail diário do que vence."}
                  onClick={() => {
                    close();
                    setJanela("email");
                  }}
                >
                  Avisos por e-mail
                </ItemDoMenu>
              </>
            )}
            {roboLigado && (
              <ItemDoMenu href="/robo" icone={<Bot />} descricao="A fila do robô que imprime alvarás e licenças.">
                Tarefas automáticas
              </ItemDoMenu>
            )}
          </>
        )}
      </MenuDeMaisAcoes>
      {podeAgir && (
        <>
          <ImportarLicencas aberta={janela === "planilha"} onFechar={() => setJanela(null)} />
          <AvisoPorEmail {...aviso} aberta={janela === "email"} onFechar={() => setJanela(null)} />
        </>
      )}
    </>
  );
}
