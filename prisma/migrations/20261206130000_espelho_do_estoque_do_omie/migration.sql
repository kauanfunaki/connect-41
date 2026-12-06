-- Espelho do estoque do Omie (06/12/2026, MEL-1145): locais, cadastro resumido,
-- posição por produto e local, e a fila de leitura por empresa. Só tabelas novas.
-- CreateTable
CREATE TABLE `omie_stock_locations` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieLocationId` VARCHAR(30) NOT NULL,
    `code` VARCHAR(30) NULL,
    `description` VARCHAR(120) NOT NULL,
    `kind` VARCHAR(40) NULL,
    `isDefault` BOOLEAN NOT NULL DEFAULT false,
    `inactive` BOOLEAN NOT NULL DEFAULT false,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_stock_locations_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_stock_locations_companyId_omieLocationId_key`(`companyId`, `omieLocationId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_stock_products` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieProductId` VARCHAR(30) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `description` VARCHAR(120) NOT NULL,
    `unit` VARCHAR(10) NULL,
    `family` VARCHAR(80) NULL,
    `ncm` VARCHAR(12) NULL,
    `inactive` BOOLEAN NOT NULL DEFAULT false,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_stock_products_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_stock_products_companyId_omieProductId_key`(`companyId`, `omieProductId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_stock_positions` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieLocationId` VARCHAR(30) NOT NULL,
    `omieProductId` VARCHAR(30) NOT NULL,
    `code` VARCHAR(60) NOT NULL,
    `description` VARCHAR(120) NOT NULL,
    `balance` DECIMAL(18, 4) NULL,
    `reserved` DECIMAL(18, 4) NULL,
    `physical` DECIMAL(18, 4) NULL,
    `minimum` DECIMAL(18, 4) NULL,
    `pending` DECIMAL(18, 4) NULL,
    `averageCost` DECIMAL(18, 6) NULL,
    `positionDate` DATE NOT NULL,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_stock_positions_tenantId_companyId_idx`(`tenantId`, `companyId`),
    INDEX `omie_stock_positions_companyId_omieProductId_idx`(`companyId`, `omieProductId`),
    UNIQUE INDEX `omie_stock_positions_companyId_omieLocationId_omieProductId_key`(`companyId`, `omieLocationId`, `omieProductId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_stock_reads` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(12) NOT NULL,
    `trigger` VARCHAR(12) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `lastSuccessAt` DATETIME(3) NULL,
    `positionDate` DATE NULL,
    `productCount` INTEGER NOT NULL DEFAULT 0,
    `locationCount` INTEGER NOT NULL DEFAULT 0,
    `truncated` BOOLEAN NOT NULL DEFAULT false,
    `productsFetchedAt` DATETIME(3) NULL,
    `error` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `omie_stock_reads_companyId_key`(`companyId`),
    INDEX `omie_stock_reads_tenantId_status_idx`(`tenantId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `omie_stock_locations` ADD CONSTRAINT `omie_stock_locations_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_locations` ADD CONSTRAINT `omie_stock_locations_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_products` ADD CONSTRAINT `omie_stock_products_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_products` ADD CONSTRAINT `omie_stock_products_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_positions` ADD CONSTRAINT `omie_stock_positions_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_positions` ADD CONSTRAINT `omie_stock_positions_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_reads` ADD CONSTRAINT `omie_stock_reads_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_stock_reads` ADD CONSTRAINT `omie_stock_reads_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

