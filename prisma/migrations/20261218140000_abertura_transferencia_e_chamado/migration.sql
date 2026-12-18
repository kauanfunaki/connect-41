-- Transferência e chamado viram tarefa do Quadro (18/12/2026, FUN-1472), por
-- escolha do setor na Abertura automática. Duas origens novas no enum da
-- configuração (sem linha = desligada) e as duas colunas que ligam a tarefa à
-- origem. Só colunas novas, nulas, sem carga. A unique de cada coluna é o que
-- segura a mesma parte (ou o mesmo chamado) de virar duas tarefas; no MySQL as
-- linhas nulas não colidem entre si.

-- AlterTable
ALTER TABLE `aberturas_automaticas` MODIFY `origem` ENUM('PROCESSO_SOCIETARIO', 'TRANSFERENCIA_RECEBIDA', 'CHAMADO_RECEBIDO') NOT NULL;

-- AlterTable
ALTER TABLE `pipeline_items` ADD COLUMN `handoffSectorId` VARCHAR(191) NULL,
    ADD COLUMN `helpdeskTicketId` VARCHAR(191) NULL;

-- CreateIndex
CREATE UNIQUE INDEX `pipeline_items_handoffSectorId_key` ON `pipeline_items`(`handoffSectorId`);

-- CreateIndex
CREATE UNIQUE INDEX `pipeline_items_helpdeskTicketId_key` ON `pipeline_items`(`helpdeskTicketId`);

-- AddForeignKey
ALTER TABLE `pipeline_items` ADD CONSTRAINT `pipeline_items_handoffSectorId_fkey` FOREIGN KEY (`handoffSectorId`) REFERENCES `handoff_sectors`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `pipeline_items` ADD CONSTRAINT `pipeline_items_helpdeskTicketId_fkey` FOREIGN KEY (`helpdeskTicketId`) REFERENCES `helpdesk_tickets`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

