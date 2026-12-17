-- Transferências (17/12/2026): o contrato de prestação de serviço obrigatório
-- (MEL-1438) e os modelos administrados pela Controladoria (FUN-1439). Só
-- acrescenta: as transferências que já existem ficam sem a exigência.

-- AlterTable
ALTER TABLE `handoffs` ADD COLUMN `contratoExigido` BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE `handoff_attachments` ADD COLUMN `contrato` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `handoff_templates` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `key` VARCHAR(60) NOT NULL,
    `label` VARCHAR(160) NOT NULL,
    `fields` JSON NOT NULL,
    `sectors` JSON NOT NULL,
    `deadlineLabel` VARCHAR(80) NULL,
    `descriptionHint` VARCHAR(300) NULL,
    `registrationNote` VARCHAR(500) NULL,
    `requiresContract` BOOLEAN NOT NULL DEFAULT false,
    `deletedAt` DATETIME(3) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `handoff_templates_tenantId_key_key`(`tenantId`, `key`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
