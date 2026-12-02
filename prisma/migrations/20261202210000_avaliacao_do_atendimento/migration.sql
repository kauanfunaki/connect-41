-- A avaliação dos atendentes passa a ler o Atendimento próprio (02/12/2026,
-- Ajustes Gerais 6H, MIG-967): tabela nova, uma nota por trecho do atendimento.
-- Só acrescenta: as tabelas do Chatwoot (conversation_evaluations inclusive)
-- ficam no banco com os dados; o DROP é o MIG-991, depois do backup.
-- CreateTable
CREATE TABLE `atendimento_avaliacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `cicloId` VARCHAR(191) NOT NULL,
    `segmento` ENUM('TRIAGEM', 'TRATATIVA') NOT NULL,
    `atendenteUserId` VARCHAR(191) NOT NULL,
    `score` INTEGER NOT NULL,
    `writingScore` INTEGER NOT NULL,
    `slaScore` INTEGER NOT NULL,
    `reasoning` TEXT NOT NULL,
    `foraDaAvaliacao` BOOLEAN NOT NULL DEFAULT false,
    `avaliadoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `atendimento_avaliacoes_tenantId_avaliadoEm_idx`(`tenantId`, `avaliadoEm`),
    UNIQUE INDEX `atendimento_avaliacoes_cicloId_segmento_key`(`cicloId`, `segmento`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `atendimento_avaliacoes` ADD CONSTRAINT `atendimento_avaliacoes_cicloId_fkey` FOREIGN KEY (`cicloId`) REFERENCES `atendimento_ciclos`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
