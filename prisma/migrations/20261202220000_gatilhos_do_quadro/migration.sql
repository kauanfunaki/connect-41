-- Gatilhos dos quadros e o que cada um já abriu (02/12/2026, funcionalidade-955).
-- CreateTable
CREATE TABLE `gatilhos_do_quadro` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `sectorCode` VARCHAR(40) NOT NULL,
    `pipelineId` VARCHAR(191) NOT NULL,
    `evento` VARCHAR(60) NOT NULL,
    `ativo` BOOLEAN NOT NULL DEFAULT true,
    `stageId` VARCHAR(191) NULL,
    `responsavelId` VARCHAR(191) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    INDEX `gatilhos_do_quadro_tenantId_sectorCode_idx`(`tenantId`, `sectorCode`),
    INDEX `gatilhos_do_quadro_tenantId_evento_ativo_idx`(`tenantId`, `evento`, `ativo`),
    INDEX `gatilhos_do_quadro_pipelineId_idx`(`pipelineId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- CreateTable
CREATE TABLE `disparos_do_gatilho` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `gatilhoId` VARCHAR(191) NOT NULL,
    `origemTipo` VARCHAR(40) NOT NULL,
    `origemId` VARCHAR(191) NOT NULL,
    `pipelineItemId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    INDEX `disparos_do_gatilho_tenantId_idx`(`tenantId`),
    UNIQUE INDEX `disparos_do_gatilho_gatilhoId_origemTipo_origemId_key`(`gatilhoId`, `origemTipo`, `origemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- AddForeignKey
ALTER TABLE `gatilhos_do_quadro` ADD CONSTRAINT `gatilhos_do_quadro_pipelineId_fkey` FOREIGN KEY (`pipelineId`) REFERENCES `pipelines`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE `disparos_do_gatilho` ADD CONSTRAINT `disparos_do_gatilho_gatilhoId_fkey` FOREIGN KEY (`gatilhoId`) REFERENCES `gatilhos_do_quadro`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
