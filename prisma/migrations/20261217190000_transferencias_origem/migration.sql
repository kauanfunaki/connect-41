-- A origem da transferência (17/12/2026, MIG-1440): as solicitações finalizadas
-- do Acessórias entram nas Transferências como histórico, trazidas por
-- scripts/acessorias/importar-solicitacoes.ts. Só colunas novas, nulas, sem
-- carga: a transferência aberta no Connect fica com origem nula. A unique
-- (tenantId, origin, originId) segura a repetição do script (no MySQL, as
-- linhas com origem nula não colidem entre si).

-- AlterTable
ALTER TABLE `handoffs` ADD COLUMN `origin` VARCHAR(20) NULL,
    ADD COLUMN `originId` VARCHAR(64) NULL,
    ADD COLUMN `originRequester` VARCHAR(160) NULL;

-- AlterTable
ALTER TABLE `handoff_events` ADD COLUMN `originAuthor` VARCHAR(160) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `handoffs_tenantId_origin_originId_key` ON `handoffs`(`tenantId`, `origin`, `originId`);

