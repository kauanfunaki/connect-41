-- DP 2 · eSocial: o envio pelo Assinador (07/12/2026, funcionalidade-668). O protocolo do lote em que o evento foi, quando foi e o retorno do eSocial (ocorrências da rejeição). Só acrescenta colunas, nulas.
ALTER TABLE `dp2_eventos_esocial` ADD COLUMN `protocolo` VARCHAR(40) NULL, ADD COLUMN `enviadoEm` DATETIME(3) NULL, ADD COLUMN `retorno` JSON NULL;
CREATE INDEX `dp2_eventos_esocial_tenantId_protocolo_idx` ON `dp2_eventos_esocial`(`tenantId`, `protocolo`);
