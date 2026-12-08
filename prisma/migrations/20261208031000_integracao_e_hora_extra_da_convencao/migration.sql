-- O usuário técnico "Integração" (08/12/2026, FUN-1217): a escrita pela API
-- age como ele, e não mais com o acesso de quem criou a chave. Só a marca na
-- tabela de usuários, falsa para todos; o técnico de cada escritório nasce na
-- primeira chave com escrita (ou na primeira gravação de uma chave de antes).

-- AlterTable
ALTER TABLE `users` ADD COLUMN `technical` BOOLEAN NOT NULL DEFAULT false;

-- O percentual da hora extra pela convenção (08/12/2026, MIG-1173): o sábado e
-- o feriado, quando diferem do dia útil e do domingo, e o excedente de N horas
-- no dia. Colunas novas, nulas; nada muda para a convenção que já existe.

-- AlterTable
ALTER TABLE `dp2_convencoes` ADD COLUMN `heExcedente` DECIMAL(6, 2) NULL,
    ADD COLUMN `heExcedenteHoras` DECIMAL(4, 2) NULL,
    ADD COLUMN `heFeriado` DECIMAL(6, 2) NULL,
    ADD COLUMN `heSabado` DECIMAL(6, 2) NULL;
