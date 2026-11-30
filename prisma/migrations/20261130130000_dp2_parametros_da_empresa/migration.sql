-- Parâmetros da folha, centralizadora, perfis, funções e cargos com CBO (funcionalidade-758)
ALTER TABLE `dp2_empresas_config`
    ADD COLUMN `pagamentoForma` VARCHAR(12) NULL,
    ADD COLUMN `pagamentoDia` INTEGER NULL,
    ADD COLUMN `arredondamento` DECIMAL(8, 2) NULL,
    ADD COLUMN `sabadoDescanso` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `cprbAliquota` DECIMAL(5, 2) NULL,
    ADD COLUMN `centralizadoraId` VARCHAR(191) NULL;

ALTER TABLE `cargos` ADD COLUMN `cbo` VARCHAR(6) NULL;

ALTER TABLE `dp2_vinculos`
    ADD COLUMN `funcaoId` VARCHAR(191) NULL,
    ADD COLUMN `socioId` VARCHAR(191) NULL;

CREATE TABLE `dp2_perfis_de_empresa` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(80) NOT NULL,
    `dados` JSON NOT NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dp2_perfis_de_empresa_tenantId_nome_key`(`tenantId`, `nome`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE TABLE `dp2_funcoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(100) NOT NULL,
    `cbo` VARCHAR(6) NOT NULL,
    `descricao` TEXT NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `dp2_funcoes_companyId_nome_key`(`companyId`, `nome`),
    INDEX `dp2_funcoes_tenantId_companyId_idx`(`tenantId`, `companyId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
