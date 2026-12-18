-- O balancete e o razão exportados da Domínio, por empresa e competência
-- (18/12/2026, FUN-1463). Só acrescenta tabelas.

-- CreateTable
CREATE TABLE `dominio_importacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `competencia` VARCHAR(7) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `arquivoNome` VARCHAR(255) NOT NULL,
    `formato` VARCHAR(10) NOT NULL,
    `periodo` VARCHAR(40) NULL,
    `linhasLidas` INTEGER NOT NULL,
    `ignoradas` JSON NULL,
    `avisos` JSON NULL,
    `importadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `dominio_importacoes_companyId_competencia_idx`(`companyId`, `competencia`),
    UNIQUE INDEX `dominio_importacoes_tenantId_companyId_competencia_tipo_key`(`tenantId`, `companyId`, `competencia`, `tipo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dominio_balancete_contas` (
    `id` VARCHAR(191) NOT NULL,
    `importacaoId` VARCHAR(191) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `codigo` VARCHAR(30) NULL,
    `classificacao` VARCHAR(60) NOT NULL,
    `descricao` VARCHAR(255) NOT NULL,
    `saldoAnterior` DECIMAL(15, 2) NOT NULL,
    `debito` DECIMAL(15, 2) NOT NULL,
    `credito` DECIMAL(15, 2) NOT NULL,
    `saldoAtual` DECIMAL(15, 2) NOT NULL,

    INDEX `dominio_balancete_contas_importacaoId_ordem_idx`(`importacaoId`, `ordem`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dominio_razao_contas` (
    `id` VARCHAR(191) NOT NULL,
    `importacaoId` VARCHAR(191) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `codigo` VARCHAR(30) NOT NULL,
    `classificacao` VARCHAR(60) NULL,
    `descricao` VARCHAR(255) NOT NULL,
    `saldoAnterior` DECIMAL(15, 2) NULL,
    `totalDebito` DECIMAL(15, 2) NOT NULL,
    `totalCredito` DECIMAL(15, 2) NOT NULL,

    UNIQUE INDEX `dominio_razao_contas_importacaoId_codigo_key`(`importacaoId`, `codigo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `dominio_razao_lancamentos` (
    `id` VARCHAR(191) NOT NULL,
    `importacaoId` VARCHAR(191) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `contaCodigo` VARCHAR(30) NOT NULL,
    `data` DATE NOT NULL,
    `lote` VARCHAR(30) NULL,
    `historico` VARCHAR(1000) NOT NULL,
    `contrapartida` VARCHAR(30) NULL,
    `debito` DECIMAL(15, 2) NOT NULL,
    `credito` DECIMAL(15, 2) NOT NULL,
    `saldo` DECIMAL(15, 2) NULL,

    INDEX `dominio_razao_lancamentos_importacaoId_contaCodigo_ordem_idx`(`importacaoId`, `contaCodigo`, `ordem`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `dominio_importacoes` ADD CONSTRAINT `dominio_importacoes_companyId_fkey` FOREIGN KEY (`companyId`) REFERENCES `companies`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dominio_balancete_contas` ADD CONSTRAINT `dominio_balancete_contas_importacaoId_fkey` FOREIGN KEY (`importacaoId`) REFERENCES `dominio_importacoes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dominio_razao_contas` ADD CONSTRAINT `dominio_razao_contas_importacaoId_fkey` FOREIGN KEY (`importacaoId`) REFERENCES `dominio_importacoes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `dominio_razao_lancamentos` ADD CONSTRAINT `dominio_razao_lancamentos_importacaoId_fkey` FOREIGN KEY (`importacaoId`) REFERENCES `dominio_importacoes`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

