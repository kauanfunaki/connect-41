-- Rascunhos da Nova NFS-e (09/12/2026, MEL-1292): o formulário da emissão
-- pelo Omie salvo para retomar e emitir depois, por empresa. Só cria uma
-- tabela; nada é alterado nem apagado.

-- CreateTable
CREATE TABLE `omie_nfse_rascunhos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `tomadorNome` VARCHAR(180) NULL,
    `servicoDescricao` VARCHAR(180) NULL,
    `valor` DECIMAL(12, 2) NULL,
    `conteudo` JSON NOT NULL,
    `criadoPorId` VARCHAR(191) NOT NULL,
    `atualizadoPorId` VARCHAR(191) NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `omie_nfse_rascunhos_tenantId_companyId_updatedAt_idx`(`tenantId`, `companyId`, `updatedAt`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `omie_nfse_rascunhos` ADD CONSTRAINT `omie_nfse_rascunhos_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `omie_nfse_rascunhos` ADD CONSTRAINT `omie_nfse_rascunhos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;
