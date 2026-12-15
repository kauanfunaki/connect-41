-- Ambiente do eSocial por empresa (15/12/2026, FUN-1353): "1" produção,
-- "2" produção restrita. Nulo = ainda não escolhido (o primeiro envio pede).
ALTER TABLE `dp2_empresas_config` ADD COLUMN `esocialAmbiente` VARCHAR(1) NULL;
