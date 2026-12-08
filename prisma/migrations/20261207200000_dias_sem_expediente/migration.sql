-- Dias sem expediente do escritório (07/12/2026, FUN-1192, Notion 07/12 ponto 15):
-- o cadastro de feriados passa a guardar também ponte, troca de feriado e
-- férias coletivas. As linhas que já existem ficam como FERIADO (o de sempre).
ALTER TABLE `holidays` ADD COLUMN `endDate` DATETIME(3) NULL,
    ADD COLUMN `kind` VARCHAR(20) NOT NULL DEFAULT 'FERIADO',
    ADD COLUMN `workedDate` DATETIME(3) NULL;
