-- Pedidos de compra do Omie no fluxo de caixa (03/12/2026, FUN-1001): a tabela
-- espelho de `sales_orders` e o interruptor em cash_flow_settings (desligado por
-- padrão). Aditiva: nada existente muda.

-- AlterTable
ALTER TABLE `cash_flow_settings` ADD COLUMN `purchaseOrdersEnabled` BOOLEAN NOT NULL DEFAULT false;

-- CreateTable
CREATE TABLE `purchase_orders` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieOrderId` VARCHAR(30) NOT NULL,
    `number` VARCHAR(20) NOT NULL,
    `stageCode` VARCHAR(4) NOT NULL,
    `supplierName` VARCHAR(180) NOT NULL,
    `forecastDate` DATETIME(3) NULL,
    `totalAmount` DECIMAL(15, 2) NOT NULL,
    `installments` JSON NOT NULL,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `purchase_orders_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `purchase_orders_companyId_omieOrderId_key`(`companyId`, `omieOrderId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `purchase_orders` ADD CONSTRAINT `purchase_orders_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
