-- Utilitários do DP 2: vencimento dos dependentes e rotina automática (funcionalidade-765)
ALTER TABLE `dependentes`
    ADD COLUMN `vencimentoSalarioFamilia` DATE NULL,
    ADD COLUMN `vencimentoIrrf` DATE NULL;

ALTER TABLE `dp2_empresas_config`
    ADD COLUMN `rotinaDia` INTEGER NULL,
    ADD COLUMN `rotinaCalcular` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `rotinaUltima` VARCHAR(7) NULL;
