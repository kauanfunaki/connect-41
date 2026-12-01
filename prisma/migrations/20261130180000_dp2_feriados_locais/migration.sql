-- Feriados estaduais e municipais do DP 2 (funcionalidade-863): os cadastrados pelo
-- escritório, além da base pronta das 27 UFs e das capitais (src/lib/dp2/feriadosDoBrasil.ts).
CREATE TABLE `dp2_feriados` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `nome` VARCHAR(120) NOT NULL,
    `uf` VARCHAR(2) NOT NULL,
    `codMunicipioIbge` VARCHAR(7) NULL,
    `municipio` VARCHAR(80) NULL,
    `data` DATE NULL,
    `fixo` BOOLEAN NOT NULL DEFAULT true,
    `regra` VARCHAR(20) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_feriados_tenantId_uf_idx`(`tenantId`, `uf`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
