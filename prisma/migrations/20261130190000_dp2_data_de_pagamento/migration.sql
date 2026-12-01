-- Acerto da data de pagamento (01/12/2026, melhoria-866): a data em que a
-- folha da competência e a rescisão foram pagas, quando difere da configurada.
ALTER TABLE `dp2_competencias` ADD COLUMN `dataPagamento` DATE NULL;
ALTER TABLE `dp2_rescisoes` ADD COLUMN `dataPagamento` DATE NULL;
