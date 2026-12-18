-- O razão próprio do Contábil (18/12/2026, MEL-894 e FUN-893): o plano de contas
-- único da empresa base, os históricos e lançamentos padrão e o razão (lotes e
-- partidas). Só tabelas novas, vazias: nada muda no que já existe. A Domínio segue
-- recebendo a exportação do período até o fim dos testes dos setores.

-- CreateTable
CREATE TABLE `contabil_planos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `mascara` VARCHAR(40) NOT NULL DEFAULT '9.9.9.99.9999',
    `importadoEm` DATETIME(3) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    UNIQUE INDEX `contabil_planos_companyId_key`(`companyId`),
    INDEX `contabil_planos_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_plano_contas` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `classificacao` VARCHAR(40) NOT NULL,
    `reduzido` VARCHAR(20) NULL,
    `descricao` VARCHAR(200) NOT NULL,
    `analitica` BOOLEAN NOT NULL DEFAULT true,
    `natureza` CHAR(1) NOT NULL DEFAULT 'D',
    `ativa` BOOLEAN NOT NULL DEFAULT true,
    `situacaoDesde` DATE NULL,
    `nivel` INTEGER NOT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `contabil_plano_contas_tenantId_companyId_reduzido_idx`(`tenantId`, `companyId`, `reduzido`),
    UNIQUE INDEX `contabil_plano_contas_companyId_classificacao_key`(`companyId`, `classificacao`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_historicos_padrao` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `codigo` INTEGER NOT NULL,
    `texto` VARCHAR(300) NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `contabil_historicos_padrao_tenantId_idx`(`tenantId`),
    UNIQUE INDEX `contabil_historicos_padrao_companyId_codigo_key`(`companyId`, `codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_lancamentos_padrao` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(120) NOT NULL,
    `partidas` JSON NOT NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `contabil_lancamentos_padrao_tenantId_idx`(`tenantId`),
    UNIQUE INDEX `contabil_lancamentos_padrao_companyId_nome_key`(`companyId`, `nome`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_lotes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `numero` INTEGER NOT NULL,
    `data` DATE NOT NULL,
    `origem` VARCHAR(20) NOT NULL DEFAULT 'manual',
    `createdById` VARCHAR(191) NULL,
    `updatedById` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `contabil_lotes_tenantId_companyId_data_idx`(`tenantId`, `companyId`, `data`),
    UNIQUE INDEX `contabil_lotes_companyId_numero_key`(`companyId`, `numero`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_partidas` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `loteId` VARCHAR(191) NOT NULL,
    `contaId` VARCHAR(191) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `natureza` CHAR(1) NOT NULL,
    `valor` DECIMAL(15, 2) NOT NULL,
    `data` DATE NOT NULL,
    `historicoCodigo` INTEGER NULL,
    `historico` VARCHAR(500) NOT NULL,
    `centroCusto` VARCHAR(40) NULL,
    `filial` VARCHAR(10) NULL,

    INDEX `contabil_partidas_contaId_data_idx`(`contaId`, `data`),
    INDEX `contabil_partidas_loteId_idx`(`loteId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `contabil_planos` ADD CONSTRAINT `contabil_planos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_plano_contas` ADD CONSTRAINT `contabil_plano_contas_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_historicos_padrao` ADD CONSTRAINT `contabil_historicos_padrao_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_lancamentos_padrao` ADD CONSTRAINT `contabil_lancamentos_padrao_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_lotes` ADD CONSTRAINT `contabil_lotes_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_partidas` ADD CONSTRAINT `contabil_partidas_loteId_fkey` FOREIGN KEY (`loteId`) REFERENCES `contabil_lotes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_partidas` ADD CONSTRAINT `contabil_partidas_contaId_fkey` FOREIGN KEY (`contaId`) REFERENCES `contabil_plano_contas`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

