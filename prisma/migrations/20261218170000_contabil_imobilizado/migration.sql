-- O imobilizado do Contábil (18/12/2026, FUN-1469). Só acrescenta.
-- CreateTable
CREATE TABLE `imobilizado_bens` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `descricao` VARCHAR(180) NOT NULL,
    `categoria` VARCHAR(40) NOT NULL,
    `contaBem` VARCHAR(20) NOT NULL,
    `contaDepreciacao` VARCHAR(20) NOT NULL,
    `contaDespesa` VARCHAR(20) NOT NULL,
    `dataAquisicao` DATE NOT NULL,
    `valor` DECIMAL(14, 2) NOT NULL,
    `taxaAnual` DECIMAL(5, 2) NOT NULL,
    `dataBaixa` DATE NULL,
    `motivoBaixa` VARCHAR(180) NULL,
    `observacao` VARCHAR(500) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `imobilizado_bens_tenantId_companyId_idx`(`tenantId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `imobilizado_bens` ADD CONSTRAINT `imobilizado_bens_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

