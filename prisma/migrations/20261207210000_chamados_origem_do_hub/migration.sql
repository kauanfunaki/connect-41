-- A origem do chamado (07/12/2026, MIG-1189, Notion 07/12 ponto 9): os chamados
-- do Hub passam a ser chamados do Connect, trazidos por
-- scripts/chamados/migrar-do-hub.ts. Só colunas novas, nulas, sem carga: o
-- chamado aberto no Connect fica com origem nula. A unique (tenantId, origin,
-- originId) segura a repetição do script (no MySQL, as linhas com origem nula
-- não colidem entre si). Plano em docs/CHAMADOS-MIGRACAO-DO-HUB.md.

-- AlterTable
ALTER TABLE `helpdesk_tickets` ADD COLUMN `origin` VARCHAR(20) NULL,
    ADD COLUMN `originId` VARCHAR(64) NULL,
    ADD COLUMN `originPeople` JSON NULL;

-- CreateIndex
CREATE UNIQUE INDEX `helpdesk_tickets_tenantId_origin_originId_key` ON `helpdesk_tickets`(`tenantId`, `origin`, `originId`);
