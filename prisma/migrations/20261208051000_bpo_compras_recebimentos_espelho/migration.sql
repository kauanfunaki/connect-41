-- O espelho dos recebimentos de NF-e do Omie (08/12/2026, módulo 5 do plano do
-- BPO, MEL-1150 e FUN-1019, a parte de leitura): os recebimentos, os itens de
-- cada um (a base do relatório "Compras por categoria") e a fila de leitura por
-- empresa. Só cria tabelas; nada é apagado.

-- CreateTable
CREATE TABLE `omie_goods_receipts` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieReceiptId` VARCHAR(30) NOT NULL,
    `stage` VARCHAR(4) NULL,
    `status` VARCHAR(12) NOT NULL,
    `omieSupplierId` VARCHAR(30) NULL,
    `supplierName` VARCHAR(180) NOT NULL,
    `supplierDocument` VARCHAR(14) NULL,
    `accessKey` VARCHAR(44) NULL,
    `number` VARCHAR(20) NOT NULL,
    `series` VARCHAR(10) NULL,
    `model` VARCHAR(4) NULL,
    `issueDate` DATE NULL,
    `totalAmount` DECIMAL(15, 2) NULL,
    `productsAmount` DECIMAL(15, 2) NULL,
    `operationNature` VARCHAR(60) NULL,
    `categoryCode` VARCHAR(20) NULL,
    `registerDate` DATE NULL,
    `includedDate` DATE NULL,
    `receivedDate` DATE NULL,
    `installments` JSON NOT NULL,
    `itemsMissing` BOOLEAN NOT NULL DEFAULT false,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_goods_receipts_tenantId_companyId_idx`(`tenantId`, `companyId`),
    INDEX `omie_goods_receipts_companyId_issueDate_idx`(`companyId`, `issueDate`),
    INDEX `omie_goods_receipts_companyId_accessKey_idx`(`companyId`, `accessKey`),
    UNIQUE INDEX `omie_goods_receipts_companyId_omieReceiptId_key`(`companyId`, `omieReceiptId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_goods_receipt_items` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `receiptId` VARCHAR(191) NOT NULL,
    `omieItemId` VARCHAR(30) NOT NULL,
    `sequence` INTEGER NOT NULL,
    `omieProductId` VARCHAR(30) NULL,
    `productCode` VARCHAR(60) NOT NULL,
    `productDescription` VARCHAR(120) NOT NULL,
    `ncm` VARCHAR(13) NULL,
    `cfop` VARCHAR(10) NULL,
    `entryCfop` VARCHAR(10) NULL,
    `unit` VARCHAR(10) NULL,
    `quantity` DECIMAL(18, 4) NULL,
    `unitPrice` DECIMAL(18, 6) NULL,
    `totalAmount` DECIMAL(15, 2) NULL,
    `categoryCode` VARCHAR(20) NULL,
    `omiePurchaseOrderId` VARCHAR(30) NULL,
    `purchaseOrderNumber` VARCHAR(20) NULL,
    `ignored` BOOLEAN NOT NULL DEFAULT false,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_goods_receipt_items_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_goods_receipt_items_receiptId_omieItemId_key`(`receiptId`, `omieItemId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_goods_receipt_reads` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(12) NOT NULL,
    `trigger` VARCHAR(12) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `lastSuccessAt` DATETIME(3) NULL,
    `lastFullAt` DATETIME(3) NULL,
    `receiptCount` INTEGER NOT NULL DEFAULT 0,
    `itemCount` INTEGER NOT NULL DEFAULT 0,
    `truncated` BOOLEAN NOT NULL DEFAULT false,
    `error` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `omie_goods_receipt_reads_companyId_key`(`companyId`),
    INDEX `omie_goods_receipt_reads_tenantId_status_idx`(`tenantId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `omie_goods_receipts` ADD CONSTRAINT `omie_goods_receipts_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipts` ADD CONSTRAINT `omie_goods_receipts_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipt_items` ADD CONSTRAINT `omie_goods_receipt_items_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipt_items` ADD CONSTRAINT `omie_goods_receipt_items_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipt_items` ADD CONSTRAINT `omie_goods_receipt_items_receiptId_fkey` FOREIGN KEY (`receiptId`) REFERENCES `omie_goods_receipts`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipt_reads` ADD CONSTRAINT `omie_goods_receipt_reads_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_goods_receipt_reads` ADD CONSTRAINT `omie_goods_receipt_reads_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

