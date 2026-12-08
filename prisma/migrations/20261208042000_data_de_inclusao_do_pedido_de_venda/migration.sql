-- A data de inclusão do pedido de venda do Omie (08/12/2026, MEL-1150, os
-- relatórios Prontos dos modelos do BPO): a coluna "Data de Inclusão" do
-- relatório Pedidos a faturar. Só acrescenta uma coluna anulável; os pedidos
-- já lidos ficam sem a data até a próxima leitura das contas.

-- AlterTable
ALTER TABLE `sales_orders` ADD COLUMN `includedDate` DATETIME(3) NULL;
