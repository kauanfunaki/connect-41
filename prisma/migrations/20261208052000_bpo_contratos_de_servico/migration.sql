-- Os Contratos de Serviço do BPO (08/12/2026, FUN-1262, módulo 8 do plano do
-- BPO, MEL-1150): o espelho dos contratos lidos do Omie, a fila de leitura por
-- empresa e o contrato de cada título nas contas. Só cria duas tabelas, duas
-- colunas nulas e um índice; nada é apagado.

-- AlterTable
ALTER TABLE `finance_entries` ADD COLUMN `omieContractId` VARCHAR(20) NULL,
    ADD COLUMN `omieContractNumber` VARCHAR(60) NULL;

-- CreateTable
CREATE TABLE `omie_service_contracts` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `omieContractId` VARCHAR(20) NOT NULL,
    `integrationCode` VARCHAR(20) NULL,
    `number` VARCHAR(60) NULL,
    `omieCustomerId` VARCHAR(20) NULL,
    `customerName` VARCHAR(180) NOT NULL,
    `customerDocument` VARCHAR(14) NULL,
    `status` VARCHAR(2) NOT NULL,
    `startDate` DATE NULL,
    `endDate` DATE NULL,
    `billingDay` INTEGER NULL,
    `frequency` VARCHAR(2) NULL,
    `frequencyLabel` VARCHAR(40) NULL,
    `monthlyAmount` DECIMAL(15, 2) NULL,
    `categoryCode` VARCHAR(20) NULL,
    `omieProjectId` VARCHAR(20) NULL,
    `omieAccountId` VARCHAR(20) NULL,
    `dueType` VARCHAR(3) NULL,
    `dueDays` INTEGER NULL,
    `dueFixedDay` INTEGER NULL,
    `departments` JSON NULL,
    `items` JSON NULL,
    `sendBoleto` BOOLEAN NOT NULL DEFAULT false,
    `sendPix` BOOLEAN NOT NULL DEFAULT false,
    `sendNfseLink` BOOLEAN NOT NULL DEFAULT false,
    `sendReceipt` BOOLEAN NOT NULL DEFAULT false,
    `emails` VARCHAR(500) NULL,
    `notes` VARCHAR(1000) NULL,
    `lastBilledMonth` VARCHAR(7) NULL,
    `fetchedAt` DATETIME(3) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_service_contracts_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `omie_service_contracts_companyId_omieContractId_key`(`companyId`, `omieContractId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `omie_service_contract_reads` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `status` VARCHAR(12) NOT NULL,
    `trigger` VARCHAR(12) NOT NULL,
    `startedAt` DATETIME(3) NULL,
    `finishedAt` DATETIME(3) NULL,
    `lastSuccessAt` DATETIME(3) NULL,
    `contractCount` INTEGER NOT NULL DEFAULT 0,
    `truncated` BOOLEAN NOT NULL DEFAULT false,
    `error` VARCHAR(500) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `omie_service_contract_reads_companyId_key`(`companyId`),
    INDEX `omie_service_contract_reads_tenantId_status_idx`(`tenantId`, `status`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateIndex
CREATE INDEX `finance_entries_companyId_omieContractId_idx` ON `finance_entries`(`companyId`, `omieContractId`);

-- AddForeignKey
ALTER TABLE `omie_service_contracts` ADD CONSTRAINT `omie_service_contracts_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_service_contracts` ADD CONSTRAINT `omie_service_contracts_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_service_contract_reads` ADD CONSTRAINT `omie_service_contract_reads_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_service_contract_reads` ADD CONSTRAINT `omie_service_contract_reads_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

