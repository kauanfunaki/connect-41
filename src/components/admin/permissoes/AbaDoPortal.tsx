import { ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Aviso } from "@/components/ui/Aviso";
import { getPrisma } from "@/lib/prisma";
import { lerTelasBloqueadas } from "@/lib/portal/telasBloqueadas";
import { TELAS_DO_PORTAL } from "@/lib/portal/telas";
import { formatarNumero } from "@/lib/format";
import { VazioDeSecao } from "@/components/ui/VazioDeSecao";

/**
 * As telas do portal bloqueadas para os clientes e o atalho para os acessos
 * (6C-2, 02/12/2026). Só leitura: quem muda é Portal do cliente.
 */
export async function AbaDoPortal({ tenantId }: { tenantId: string }) {
  const [leitura, acessos] = await Promise.all([
    lerTelasBloqueadas(tenantId),
    getPrisma().portalUser.count({ where: { tenantId, active: true } }),
  ]);
  const bloqueadas = TELAS_DO_PORTAL.filter((t) => leitura.bloqueadas.has(t.href));

  return (
    <div className="space-y-6">
      <section aria-labelledby="telas-bloqueadas" className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="telas-bloqueadas" className="text-section font-semibold text-fg">
            Telas bloqueadas <span className="font-normal tabular-nums text-fg-muted">· {formatarNumero(bloqueadas.length, 0)}</span>
          </h2>
          <Button href="/admin/portal?aba=telas" variant="secondary" size="sm">
            Mudar em Telas liberadas <ArrowRight size={14} aria-hidden />
          </Button>
        </div>
        {leitura.situacao === "erro" && <Aviso tom="perigo">Não foi possível ler as telas bloqueadas agora.</Aviso>}
        <Card className="divide-y divide-border">
          {bloqueadas.length === 0 ? (
            <VazioDeSecao className="px-4">Nenhuma tela bloqueada.</VazioDeSecao>
          ) : (
            bloqueadas.map((t) => (
              <div key={t.href} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
                <p className="text-fs-3 font-medium text-fg">{t.rotulo}</p>
                <span className="text-fs-2 text-fg-muted">{t.secao ?? "Telas gerais"}</span>
              </div>
            ))
          )}
        </Card>
      </section>

      <section aria-labelledby="acessos-ao-portal" className="space-y-2">
        <h2 id="acessos-ao-portal" className="text-section font-semibold text-fg">
          Acessos ao portal
        </h2>
        <Card className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
          <p className="text-fs-3 tabular-nums text-fg">
            {formatarNumero(acessos, 0)} {acessos === 1 ? "acesso ativo" : "acessos ativos"}
          </p>
          <Button href="/admin/portal" variant="ghost" size="sm">
            Abrir <ArrowRight size={14} aria-hidden />
          </Button>
        </Card>
      </section>
    </div>
  );
}
