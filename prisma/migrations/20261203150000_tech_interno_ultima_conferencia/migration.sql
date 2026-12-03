-- A última conferência do "Conferir" do PR no item do Controle interno
-- (03/12/2026, bug-1014): as migrations achadas nos arquivos do PR, aplicadas
-- ou não, o que faltava em cada linha e a falha do GitHub. Antes só o que deu
-- certo ficava gravado, e a migration ainda não aplicada sumia ao recarregar.
-- Coluna nova e nula: os itens já conferidos ganham o valor no próximo Conferir.

-- AlterTable
ALTER TABLE `tech_internal_items` ADD COLUMN `lastDeliveryCheck` JSON NULL;
