-- A "Data de modificação" dos Arquivos (17/12/2026, MEL-1418) e os anexos das
-- transferências (FUN-1421). O que já está guardado começa com a data do envio; a
-- data de verdade dos arquivos da rede vem depois, por scripts/datas-da-rede.mjs.
ALTER TABLE `drive_files` ADD COLUMN `modifiedAt` DATETIME(3) NULL;
UPDATE `drive_files` SET `modifiedAt` = `createdAt` WHERE `modifiedAt` IS NULL;

-- CreateTable
CREATE TABLE `handoff_attachments` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `handoffId` VARCHAR(191) NOT NULL,
    `uploadedByUserId` VARCHAR(191) NULL,
    `fileName` VARCHAR(255) NOT NULL,
    `fileUrl` VARCHAR(255) NOT NULL,
    `mimeType` VARCHAR(120) NOT NULL,
    `sizeBytes` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `handoff_attachments_handoffId_createdAt_idx`(`handoffId`, `createdAt`),
    INDEX `handoff_attachments_tenantId_idx`(`tenantId`),
    INDEX `handoff_attachments_uploadedByUserId_idx`(`uploadedByUserId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `handoff_attachments` ADD CONSTRAINT `handoff_attachments_handoffId_fkey` FOREIGN KEY (`handoffId`) REFERENCES `handoffs`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `handoff_attachments` ADD CONSTRAINT `handoff_attachments_uploadedByUserId_fkey` FOREIGN KEY (`uploadedByUserId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;


-- O item "anexou" da Atividade da transferência (acréscimo no fim do enum: não copia a tabela)
ALTER TABLE `handoff_events` MODIFY `type` ENUM('CREATED', 'STARTED', 'DONE', 'RETURNED', 'RESENT', 'COMMENT', 'ASSIGNEES_CHANGED', 'EDITED', 'REOPENED', 'ATTACHED') NOT NULL;
