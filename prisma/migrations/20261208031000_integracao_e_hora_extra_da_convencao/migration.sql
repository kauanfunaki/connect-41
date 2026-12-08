-- O usuário técnico "Integração" (08/12/2026, FUN-1217): a escrita pela API
-- age como ele, e não mais com o acesso de quem criou a chave. Só a marca na
-- tabela de usuários, falsa para todos; o técnico de cada escritório nasce na
-- primeira chave com escrita (ou na primeira gravação de uma chave de antes).

-- AlterTable
ALTER TABLE `users` ADD COLUMN `technical` BOOLEAN NOT NULL DEFAULT false;
