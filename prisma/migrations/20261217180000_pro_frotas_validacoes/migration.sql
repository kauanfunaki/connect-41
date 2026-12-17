-- As validações da cobrança da Pro Frotas (17/12/2026, FUN-1437). Só acrescenta.

-- CreateTable
CREATE TABLE `pro_frotas_validacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `periodEnd` DATE NOT NULL,
    `planilhas` VARCHAR(500) NOT NULL,
    `resumo` JSON NOT NULL,
    `resultado` JSON NOT NULL,
    `chaves` JSON NOT NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `pro_frotas_validacoes_tenantId_companyId_periodEnd_idx`(`tenantId`, `companyId`, `periodEnd`),
    UNIQUE INDEX `pro_frotas_validacoes_companyId_periodEnd_key`(`companyId`, `periodEnd`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `pro_frotas_validacoes` ADD CONSTRAINT `pro_frotas_validacoes_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
