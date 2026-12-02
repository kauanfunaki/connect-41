-- O prazo de verdade da transferência (02/12/2026, melhoria-959, decisão 39):
-- a data-limite que quatro modelos pediam em texto vira coluna, que avisa
-- quando está perto de vencer e conta como prazo na Gestão e no Meu dia.
-- Coluna nova e nula (nula = sem prazo); não altera registros.
-- AlterTable
ALTER TABLE `handoffs` ADD COLUMN `prazo` DATE NULL;
