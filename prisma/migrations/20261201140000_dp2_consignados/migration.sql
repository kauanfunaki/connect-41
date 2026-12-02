-- Empréstimo consignado na folha (01/12/2026, funcionalidade-750).
CREATE TABLE `dp2_consignados` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `instituicao` VARCHAR(3) NOT NULL,
    `nomeDaInstituicao` VARCHAR(80) NOT NULL,
    `contrato` VARCHAR(40) NOT NULL,
    `valorParcela` DECIMAL(12, 2) NOT NULL,
    `parcelas` INTEGER NOT NULL,
    `primeira` VARCHAR(7) NOT NULL,
    `encerrado` BOOLEAN NOT NULL DEFAULT false,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `dp2_consignados_tenantId_personId_contrato_key`(`tenantId`, `personId`, `contrato`),
    INDEX `dp2_consignados_tenantId_companyId_idx`(`tenantId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_consignados` ADD CONSTRAINT `dp2_consignados_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
