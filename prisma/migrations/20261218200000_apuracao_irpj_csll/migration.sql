-- A apuração trimestral de IRPJ e CSLL (18/12/2026, FUN-900): uma por empresa e
-- trimestre, com a entrada, o resultado e quem apurou. Só acrescenta.

-- CreateTable
CREATE TABLE `apuracoes_irpj_csll` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `ano` INTEGER NOT NULL,
    `trimestre` INTEGER NOT NULL,
    `regime` VARCHAR(12) NOT NULL,
    `entrada` JSON NOT NULL,
    `resultado` JSON NOT NULL,
    `irpjCentavos` BIGINT NOT NULL,
    `csllCentavos` BIGINT NOT NULL,
    `revisao` INTEGER NOT NULL DEFAULT 1,
    `apuradoPorId` VARCHAR(191) NULL,
    `apuradoPorNome` VARCHAR(180) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `apuracoes_irpj_csll_tenantId_ano_trimestre_idx`(`tenantId`, `ano`, `trimestre`),
    UNIQUE INDEX `apuracoes_irpj_csll_tenantId_companyId_ano_trimestre_key`(`tenantId`, `companyId`, `ano`, `trimestre`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `apuracoes_irpj_csll` ADD CONSTRAINT `apuracoes_irpj_csll_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

