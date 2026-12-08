-- O que os colegas veem no cartão de perfil (08/12/2026, FUN-1193, desenho A
-- aprovado pelo Kauan): as opções da própria pessoa em Sua conta. Só acrescenta
-- colunas, todas desligadas (ou vazias) por padrão; nada é apagado.

-- AlterTable
ALTER TABLE `users` ADD COLUMN `perfilMostraAniversario` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `perfilMostraCargo` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `perfilMostraDesde` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `perfilMostraPerguntas` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `perfilPerguntas` VARCHAR(120) NULL;
