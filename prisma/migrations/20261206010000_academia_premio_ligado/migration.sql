-- Academia, prêmio do mês com interruptor (06/12/2026, Controle interno
-- MEL-1143, escolha B do Kauan): cada prêmio do mês (o do pódio e o da maior
-- evolução) liga e desliga sem apagar o texto. Só acrescenta.
--
-- `podioLigado` e `evolucaoLigada`: desligado, o texto fica guardado e não
-- aparece no Ranking, no Início, no topo nem no Hall. As linhas que já
-- existem nascem ligadas só onde há texto (o pódio vazio, de quando só havia o
-- prêmio da evolução, nasce desligado).

-- AlterTable
ALTER TABLE `academia_premios` ADD COLUMN `evolucaoLigada` BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN `podioLigado` BOOLEAN NOT NULL DEFAULT true;

-- Data
UPDATE `academia_premios`
SET `podioLigado` = (`texto` <> ''),
    `evolucaoLigada` = (`textoEvolucao` IS NOT NULL AND `textoEvolucao` <> '');
