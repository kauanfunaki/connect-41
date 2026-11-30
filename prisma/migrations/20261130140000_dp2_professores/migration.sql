-- Professores: hora-atividade, grade em hora-aula e resilição (funcionalidade-773)
ALTER TABLE `dp2_vinculos` ADD COLUMN `horaAtividade` DECIMAL(5, 2) NULL;

ALTER TABLE `dp2_niveis_salariais` ADD COLUMN `horaAula` BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE `dp2_resilicoes_professor` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `companyId` VARCHAR(191) NOT NULL,
    `personId` VARCHAR(191) NOT NULL,
    `data` DATE NOT NULL,
    `aulasAntes` INTEGER NOT NULL,
    `aulasDepois` INTEGER NOT NULL,
    `valorHoraAula` DECIMAL(12, 2) NOT NULL,
    `motivo` VARCHAR(160) NOT NULL,
    `avisoPrevio` BOOLEAN NOT NULL DEFAULT false,
    `verbas` JSON NOT NULL,
    `decimoValor` DECIMAL(12, 2) NOT NULL DEFAULT 0,
    `criadoPorId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `dp2_resilicoes_professor_tenantId_companyId_idx`(`tenantId`, `companyId`),
    INDEX `dp2_resilicoes_professor_personId_idx`(`personId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

ALTER TABLE `dp2_resilicoes_professor` ADD CONSTRAINT `dp2_resilicoes_professor_personId_fkey` FOREIGN KEY (`personId`) REFERENCES `people`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
