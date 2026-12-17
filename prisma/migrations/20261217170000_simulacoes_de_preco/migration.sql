-- Preço por item de 2027 a 2033 (17/12/2026, FUN-1434): as simulações que a
-- equipe guarda na Calculadora da reforma, com os impostos da empresa e a lista
-- de produtos e serviços em `dados` (JSON validado antes de gravar).
--
-- Só uma tabela nova, sem mexer em tabela existente. O cliente é opcional:
-- apagar a empresa só solta o vínculo (SET NULL). Rodar ANTES da publicação:
-- sem a tabela, a aba "Preço até 2033" da equipe falha ao abrir.

-- CreateTable
CREATE TABLE `simulacoes_de_preco` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NULL,
    `nome` VARCHAR(160) NOT NULL,
    `itens` INTEGER NOT NULL,
    `dados` JSON NOT NULL,
    `revisao` INTEGER NOT NULL DEFAULT 1,
    `criadoPorId` VARCHAR(191) NULL,
    `atualizadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `simulacoes_de_preco_tenantId_updatedAt_idx`(`tenantId`, `updatedAt`),
    INDEX `simulacoes_de_preco_tenantId_companyId_idx`(`tenantId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `simulacoes_de_preco` ADD CONSTRAINT `simulacoes_de_preco_tenantId_fkey` FOREIGN KEY (`tenantId`) REFERENCES `tenants`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulacoes_de_preco` ADD CONSTRAINT `simulacoes_de_preco_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulacoes_de_preco` ADD CONSTRAINT `simulacoes_de_preco_criadoPorId_fkey` FOREIGN KEY (`criadoPorId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `simulacoes_de_preco` ADD CONSTRAINT `simulacoes_de_preco_atualizadoPorId_fkey` FOREIGN KEY (`atualizadoPorId`) REFERENCES `users`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
