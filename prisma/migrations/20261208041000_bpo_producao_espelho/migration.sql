-- O espelho da Produção do cliente (08/12/2026, FUN-1227, módulo 7 do plano do
-- BPO, MEL-1150): as ordens de produção e as estruturas do produto lidas do
-- Omie e a fila de leitura por empresa. Só cria tabelas; nada é apagado.

-- CreateTable
CREATE TABLE `omie_production_orders` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieOrderId` VARCHAR(30) NOT NULL,
    `number` VARCHAR(30) NOT NULL,
    `omieProductId` VARCHAR(30) NOT NULL,
    `quantity` DECIMAL(18, 4) NULL,
    `stage` VARCHAR(4) NULL,
    `concluded` BOOLEAN NOT NULL DEFAULT false,
    `forecastDate` DATE NULL,
    `startDate` DATE NULL,
    `concludedDate` DATE NULL,
    `includedDate` DATE NULL,
    `omieLocationId` VARCHAR(30) NULL,
    `reserved` BOOLEAN NOT NULL DEFAULT false,
    `notes` VARCHAR(300) NULL,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_production_orders_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_production_orders_companyId_omieOrderId_key`(`companyId`, `omieOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_product_structure_items` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieProductId` VARCHAR(30) NOT NULL,
    `productCode` VARCHAR(60) NOT NULL,
    `productDescription` VARCHAR(120) NOT NULL,
    `productUnit` VARCHAR(10) NULL,
    `productFamily` VARCHAR(80) NULL,
    `omieItemId` VARCHAR(40) NOT NULL,
    `omieComponentId` VARCHAR(30) NOT NULL,
    `componentCode` VARCHAR(60) NOT NULL,
    `componentDescription` VARCHAR(120) NOT NULL,
    `componentUnit` VARCHAR(10) NULL,
    `quantity` DECIMAL(18, 6) NULL,
    `lossPercent` DECIMAL(9, 4) NULL,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_product_structure_items_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_product_structure_items_companyId_omieProductId_omieIte_key`(`companyId`, `omieProductId`, `omieItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_production_reads` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(12) NOT NULL,
    `trigger` VARCHAR(12) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `lastSuccessAt` DATETIME(3) NULL,
    `orderCount` INTEGER NOT NULL DEFAULT 0,
    `structureCount` INTEGER NOT NULL DEFAULT 0,
    `truncated` BOOLEAN NOT NULL DEFAULT false,
    `error` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `omie_production_reads_companyId_key`(`companyId`),
    INDEX `omie_production_reads_tenantId_status_idx`(`tenantId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `omie_production_orders` ADD CONSTRAINT `omie_production_orders_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_production_orders` ADD CONSTRAINT `omie_production_orders_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_product_structure_items` ADD CONSTRAINT `omie_product_structure_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_product_structure_items` ADD CONSTRAINT `omie_product_structure_items_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_production_reads` ADD CONSTRAINT `omie_production_reads_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_production_reads` ADD CONSTRAINT `omie_production_reads_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

