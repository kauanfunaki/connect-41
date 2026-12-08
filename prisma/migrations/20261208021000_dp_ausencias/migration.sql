-- Atestados e faltas do colaborador no DP (08/12/2026, decisão do Kauan, MIG-1173):
-- o registro por dia que o DP 2 não tinha (o `absences` do DP atual cai na
-- 20261208013000). Lançado em DP › Colaboradores › Atestados e faltas; a
-- Academia e o "Minha equipe hoje" do Meu dia leem daqui. Só cria a tabela,
-- vazia; nada é apagado.

-- CreateTable
CREATE TABLE `dp2_ausencias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `inicio` DATE NOT NULL,
    `fim` DATE NOT NULL,
    `abonada` BOOLEAN NOT NULL DEFAULT false,
    `cid` VARCHAR(8) NULL,
    `motivo` VARCHAR(300) NULL,
    `documentoId` VARCHAR(36) NULL,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_ausencias_tenantId_companyId_inicio_idx`(`tenantId`, `companyId`, `inicio`),
    INDEX `dp2_ausencias_personId_inicio_idx`(`personId`, `inicio`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `dp2_ausencias` ADD CONSTRAINT `dp2_ausencias_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

