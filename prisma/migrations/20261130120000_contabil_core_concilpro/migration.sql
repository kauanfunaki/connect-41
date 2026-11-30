-- Contábil Core, Bloco D (Fase D3b, 30/11/2026): o ConcilPro (conciliação do Razão de fornecedores).
-- Cinco tabelas novas, porte de cp_arquivo, cp_fornecedor, cp_lancamento, cp_conciliacao e
-- cp_divergencia (0007 e 0008 do original): o Razão enviado, as contas de fornecedor lidas dele, os
-- lançamentos (com o pago e o saldo da conciliação FIFO na compra), e as duas tabelas que o original
-- só lê (a conciliação compra × pagamento e as divergências), que vêm para a carga. Só CREATE TABLE,
-- chaves e checagens: nada existente é alterado.
--
-- - No original os ids são inteiros sequenciais. Aqui são UUID, como o resto do Contábil Core; a carga
--   usa um uuid5 fixo do id do original, e o id do original vai em `ordem`, que desempata as listas na
--   ordem de gravação (o PostgreSQL devolvia os empates na ordem do disco).
-- - A única unicidade do original é TOTAL: (empresa, hash do arquivo), `uq_cp_arquivo_empresa_hash`.
--   Continua como índice único comum; não há `chaveAtiva` (nada no ConcilPro é apagado por `deleted_at`).
-- - O arquivo do Razão fica em disco (storage/contabil-core/concilpro/<tenantId>/<id>.<ext>); o original
--   guardava só o hash e lia os bytes da memória do envio. O que vem da carga não tem arquivo.
-- - O original não valida nada no banco além das chaves. O único CHECK é o estado do processamento do
--   arquivo, de que o envio e a tela dependem (PROCESSANDO, CONCLUIDO, ERRO).
-- - Dinheiro em DECIMAL(15,2), como lá. Entre as tabelas não há cascata, como na origem; a exclusão da
--   empresa apaga as cinco, de baixo para cima, e os arquivos em disco depois do commit.
-- Desenho em docs/CONTABIL-CORE.md (Fase D3b).

-- CreateTable
CREATE TABLE `core_concilpro_arquivos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `nomeArquivo` VARCHAR(255) NOT NULL,
    `hashArquivo` VARCHAR(64) NOT NULL,
    `empresaDoRazao` VARCHAR(255) NULL,
    `cnpjDoRazao` VARCHAR(18) NULL,
    `totalFornecedores` INTEGER NULL DEFAULT 0,
    `totalLancamentos` INTEGER NULL DEFAULT 0,
    `dataInicio` DATE NULL,
    `dataFim` DATE NULL,
    `status` VARCHAR(20) NOT NULL DEFAULT 'PROCESSANDO',
    `mensagemErro` TEXT NULL,
    `storageKey` VARCHAR(255) NULL,
    `tamanho` INTEGER NULL,
    `diagnostico` JSON NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `core_concilpro_arquivos_tenantId_idx`(`tenantId`),
    UNIQUE INDEX `core_concilpro_arquivos_empresaId_hashArquivo_key`(`empresaId`, `hashArquivo`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_concilpro_fornecedores` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `arquivoId` VARCHAR(191) NULL,
    `ordem` INTEGER NOT NULL,
    `codigoConta` VARCHAR(10) NOT NULL,
    `contaContabil` VARCHAR(50) NOT NULL,
    `nomeFornecedor` TEXT NOT NULL,
    `cnpj` VARCHAR(18) NULL,
    `saldoAnterior` DECIMAL(15, 2) NULL DEFAULT 0,
    `saldoAnteriorTipo` VARCHAR(1) NULL,
    `totalDebito` DECIMAL(15, 2) NULL DEFAULT 0,
    `totalCredito` DECIMAL(15, 2) NULL DEFAULT 0,
    `saldoFinal` DECIMAL(15, 2) NULL DEFAULT 0,
    `saldoFinalTipo` VARCHAR(1) NULL,
    `statusPagamento` VARCHAR(20) NULL,
    `valorAPagar` DECIMAL(15, 2) NULL DEFAULT 0,
    `qtdNfsPendentes` INTEGER NULL DEFAULT 0,
    `qtdNfsParciais` INTEGER NULL DEFAULT 0,
    `divergenciaCalculo` BOOLEAN NULL DEFAULT false,
    `mensagemErro` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `core_concilpro_fornecedores_empresaId_idx`(`empresaId`),
    INDEX `core_concilpro_fornecedores_arquivoId_valorAPagar_idx`(`arquivoId`, `valorAPagar`),
    INDEX `core_concilpro_fornecedores_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_concilpro_lancamentos` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `fornecedorId` VARCHAR(191) NOT NULL,
    `ordem` INTEGER NOT NULL,
    `dataLancamento` DATE NOT NULL,
    `lote` VARCHAR(50) NULL,
    `historico` TEXT NOT NULL,
    `contaPartida` VARCHAR(20) NULL,
    `valorDebito` DECIMAL(15, 2) NULL DEFAULT 0,
    `valorCredito` DECIMAL(15, 2) NULL DEFAULT 0,
    `saldoAposLancamento` DECIMAL(15, 2) NULL,
    `saldoTipo` VARCHAR(1) NULL,
    `tipoOperacao` VARCHAR(20) NULL,
    `numeroNf` VARCHAR(50) NULL,
    `cnpjHistorico` VARCHAR(18) NULL,
    `valorPagoParcial` DECIMAL(15, 2) NULL DEFAULT 0,
    `valorSaldo` DECIMAL(15, 2) NULL DEFAULT 0,
    `statusPagamento` VARCHAR(20) NULL,
    `classificadoPorIa` BOOLEAN NULL DEFAULT false,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `core_concilpro_lancamentos_empresaId_idx`(`empresaId`),
    INDEX `core_concilpro_lancamentos_fornecedorId_dataLancamento_ordem_idx`(`fornecedorId`, `dataLancamento`, `ordem`),
    INDEX `core_concilpro_lancamentos_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_concilpro_conciliacoes` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `fornecedorId` VARCHAR(191) NOT NULL,
    `lancamentoCreditoId` VARCHAR(191) NULL,
    `lancamentoDebitoId` VARCHAR(191) NULL,
    `valorConciliado` DECIMAL(15, 2) NOT NULL,
    `metodoMatch` VARCHAR(20) NULL,
    `confianca` INTEGER NULL,
    `observacao` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `core_concilpro_conciliacoes_empresaId_idx`(`empresaId`),
    INDEX `core_concilpro_conciliacoes_fornecedorId_idx`(`fornecedorId`),
    INDEX `core_concilpro_conciliacoes_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `core_concilpro_divergencias` (
    `id` VARCHAR(191) NOT NULL,
    `tenantId` VARCHAR(191) NOT NULL,
    `empresaId` VARCHAR(191) NOT NULL,
    `fornecedorId` VARCHAR(191) NULL,
    `lancamentoId` VARCHAR(191) NULL,
    `ordem` INTEGER NOT NULL,
    `tipo` VARCHAR(50) NOT NULL,
    `severidade` VARCHAR(20) NULL,
    `descricao` TEXT NOT NULL,
    `valorEsperado` DECIMAL(15, 2) NULL,
    `valorEncontrado` DECIMAL(15, 2) NULL,
    `diferenca` DECIMAL(15, 2) NULL,
    `resolvido` BOOLEAN NULL DEFAULT false,
    `observacaoResolucao` TEXT NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `core_concilpro_divergencias_empresaId_idx`(`empresaId`),
    INDEX `core_concilpro_divergencias_fornecedorId_idx`(`fornecedorId`),
    INDEX `core_concilpro_divergencias_tenantId_idx`(`tenantId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- AddForeignKey
ALTER TABLE `core_concilpro_arquivos` ADD CONSTRAINT `core_concilpro_arquivos_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_fornecedores` ADD CONSTRAINT `core_concilpro_fornecedores_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_fornecedores` ADD CONSTRAINT `core_concilpro_fornecedores_arquivoId_fkey` FOREIGN KEY (`arquivoId`) REFERENCES `core_concilpro_arquivos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_lancamentos` ADD CONSTRAINT `core_concilpro_lancamentos_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_lancamentos` ADD CONSTRAINT `core_concilpro_lancamentos_fornecedorId_fkey` FOREIGN KEY (`fornecedorId`) REFERENCES `core_concilpro_fornecedores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_conciliacoes` ADD CONSTRAINT `core_concilpro_conciliacoes_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_conciliacoes` ADD CONSTRAINT `core_concilpro_conciliacoes_fornecedorId_fkey` FOREIGN KEY (`fornecedorId`) REFERENCES `core_concilpro_fornecedores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_conciliacoes` ADD CONSTRAINT `core_concilpro_conciliacoes_lancamentoCreditoId_fkey` FOREIGN KEY (`lancamentoCreditoId`) REFERENCES `core_concilpro_lancamentos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_conciliacoes` ADD CONSTRAINT `core_concilpro_conciliacoes_lancamentoDebitoId_fkey` FOREIGN KEY (`lancamentoDebitoId`) REFERENCES `core_concilpro_lancamentos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_divergencias` ADD CONSTRAINT `core_concilpro_divergencias_empresaId_fkey` FOREIGN KEY (`empresaId`) REFERENCES `core_empresas`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_divergencias` ADD CONSTRAINT `core_concilpro_divergencias_fornecedorId_fkey` FOREIGN KEY (`fornecedorId`) REFERENCES `core_concilpro_fornecedores`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE `core_concilpro_divergencias` ADD CONSTRAINT `core_concilpro_divergencias_lancamentoId_fkey` FOREIGN KEY (`lancamentoId`) REFERENCES `core_concilpro_lancamentos`(`id`) ON DELETE RESTRICT ON UPDATE CASCADE;

-- CHECK: o estado do processamento (o original usava só estes três).
ALTER TABLE `core_concilpro_arquivos` ADD CONSTRAINT `ck_core_concilpro_arquivo_status` CHECK (`status` IN ('PROCESSANDO', 'CONCLUIDO', 'ERRO'));
