-- O setor de origem do usuário (02/12/2026, Ajustes Gerais 6D, BUG-963): o setor
-- real de quem tem acesso a todos (Admin e Super Admin), gravado no que a pessoa
-- envia no lugar do setor em que ela está navegando. Coluna nova e nula; não
-- altera registros. A obrigatoriedade para Admin e Super Admin fica na aplicação.
-- AlterTable
ALTER TABLE `users` ADD COLUMN `originSectorCode` VARCHAR(40) NULL;
