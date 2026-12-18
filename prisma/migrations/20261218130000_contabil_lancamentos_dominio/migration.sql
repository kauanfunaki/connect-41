-- Lançamentos Domínio no jeito do SPED Generator (18/12/2026, MIG-1085).
-- O que a Domínio já tem (o SPED de ICMS/IPI dela e o relatório de entradas,
-- enviados pela tela), a relação de históricos dela, o motivo de uma regra
-- desconsiderada e a escolha de subir também o que ela já tem (ligada por
-- padrão, como no SPED Generator desde 02/10/2026: sobe tudo). Só tabelas e
-- colunas novas, com padrão: nada a carregar.
-- AlterTable
ALTER TABLE `contabil_regras` ADD COLUMN `motivoDesconsiderar` VARCHAR(500) NOT NULL DEFAULT '';

-- AlterTable
ALTER TABLE `contabil_modelos` ADD COLUMN `historicosCarregadosEm` DATETIME(3) NULL,
    ADD COLUMN `incluirOQueADominioTem` BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE `contabil_dominio_arquivos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL DEFAULT '',
    `nome` VARCHAR(255) NOT NULL,
    `documentos` INTEGER NOT NULL DEFAULT 0,
    `enviadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `contabil_dominio_arquivos_tenantId_companyId_tipo_idx`(`tenantId`, `companyId`, `tipo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_dominio_documentos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `arquivoId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `chave` VARCHAR(60) NOT NULL DEFAULT '',
    `numero` VARCHAR(20) NOT NULL,
    `serie` VARCHAR(10) NOT NULL DEFAULT '',
    `valor` DECIMAL(15, 2) NOT NULL,
    `fornecedor` VARCHAR(180) NOT NULL DEFAULT '',
    `cfop` VARCHAR(4) NOT NULL DEFAULT '',
    `data` VARCHAR(10) NOT NULL DEFAULT '',

    INDEX `contabil_dominio_documentos_companyId_tipo_competencia_idx`(`companyId`, `tipo`, `competencia`),
    INDEX `contabil_dominio_documentos_companyId_numero_idx`(`companyId`, `numero`),
    INDEX `contabil_dominio_documentos_arquivoId_idx`(`arquivoId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `contabil_historicos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `codigo` VARCHAR(10) NOT NULL,
    `descricao` VARCHAR(255) NOT NULL,

    INDEX `contabil_historicos_tenantId_companyId_idx`(`tenantId`, `companyId`),
    UNIQUE INDEX `contabil_historicos_companyId_codigo_key`(`companyId`, `codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `contabil_dominio_arquivos` ADD CONSTRAINT `contabil_dominio_arquivos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_dominio_documentos` ADD CONSTRAINT `contabil_dominio_documentos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_dominio_documentos` ADD CONSTRAINT `contabil_dominio_documentos_arquivoId_fkey` FOREIGN KEY (`arquivoId`) REFERENCES `contabil_dominio_arquivos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `contabil_historicos` ADD CONSTRAINT `contabil_historicos_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

