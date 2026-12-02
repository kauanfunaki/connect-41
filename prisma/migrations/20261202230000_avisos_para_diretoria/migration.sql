-- "Avisar a diretoria" nos comentários do cartão do processo e quem recebe o resumo (02/12/2026, funcionalidade-989).
-- AlterTable
ALTER TABLE `tenant_societario_configs` ADD COLUMN `diretoriaIds` JSON NULL;
-- CreateTable
CREATE TABLE `avisos_para_diretoria` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `activityId` VARCHAR(191) NOT NULL,
    `pipelineItemId` VARCHAR(191) NOT NULL,
    `processId` VARCHAR(191) NULL,
    `autorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `resumidoEm` DATETIME(3) NULL,
    UNIQUE INDEX `avisos_para_diretoria_activityId_key`(`activityId`),
    INDEX `avisos_para_diretoria_tenantId_createdAt_idx`(`tenantId`, `createdAt`),
    INDEX `avisos_para_diretoria_tenantId_resumidoEm_idx`(`tenantId`, `resumidoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
