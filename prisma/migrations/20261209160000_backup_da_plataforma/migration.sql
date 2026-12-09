-- O backup da plataforma (09/12/2026, FUN-1296): a tela /admin/backup do Super
-- Admin. Seis tabelas novas, sem tenantId (o backup é do Connect inteiro):
-- - backup_rodadas: cada backup e cada teste de restauração que o serviço
--   (infra/backup) relatou, com o motivo da falha cortado em 500 letras;
-- - backup_copias: as cópias (snapshots do restic) que o repositório tem hoje;
-- - backup_pedidos: "Fazer cópia agora" e "Teste de restauração agora", que o
--   serviço busca a cada 5 minutos (um pedido aberto por tipo: índice único);
-- - backups_manuais: o backup do notebook, registrado pelo .json do script
--   (só os metadados, nunca o dump);
-- - backup_passos_feitos: o "feito hoje" dos passos à mão;
-- - backup_chave_do_servico: a chave do serviço, só o SHA-256.
--
-- Só aditiva: nenhuma tabela existente muda.

-- CreateTable
CREATE TABLE `backup_rodadas` (
    `id` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `rodada` VARCHAR(40) NOT NULL,
    `iniciadaEm` DATETIME(3) NOT NULL,
    `terminadaEm` DATETIME(3) NOT NULL,
    `ok` BOOLEAN NOT NULL,
    `motivo` VARCHAR(500) NULL,
    `pedidoId` VARCHAR(36) NULL,
    `tamanhoNoDestino` BIGINT NULL,
    `novoNoDestino` BIGINT NULL,
    `detalhes` JSON NULL,
    `recebidaEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    INDEX `backup_rodadas_tipo_terminadaEm_idx`(`tipo`, `terminadaEm`),
    UNIQUE INDEX `backup_rodadas_tipo_rodada_key`(`tipo`, `rodada`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backup_copias` (
    `id` VARCHAR(64) NOT NULL,
    `codigo` VARCHAR(16) NOT NULL,
    `rodada` VARCHAR(40) NULL,
    `parte` VARCHAR(12) NOT NULL,
    `tiradaEm` DATETIME(3) NOT NULL,
    `tamanho` BIGINT NULL,
    `novo` BIGINT NULL,
    `caminhos` JSON NULL,
    `atualizadaEm` DATETIME(3) NOT NULL,

    INDEX `backup_copias_tiradaEm_idx`(`tiradaEm`),
    INDEX `backup_copias_rodada_idx`(`rodada`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backup_pedidos` (
    `id` VARCHAR(191) NOT NULL,
    `tipo` VARCHAR(10) NOT NULL,
    `situacao` VARCHAR(20) NOT NULL,
    `chaveAberta` VARCHAR(10) NULL,
    `motivo` VARCHAR(300) NULL,
    `pedidoPorId` VARCHAR(191) NOT NULL,
    `pedidoPorNome` VARCHAR(120) NOT NULL,
    `pedidoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `pegoEm` DATETIME(3) NULL,
    `terminadoEm` DATETIME(3) NULL,
    `rodadaId` VARCHAR(36) NULL,
    `canceladoPorId` VARCHAR(191) NULL,

    UNIQUE INDEX `backup_pedidos_chaveAberta_key`(`chaveAberta`),
    INDEX `backup_pedidos_situacao_pedidoEm_idx`(`situacao`, `pedidoEm`),
    INDEX `backup_pedidos_pedidoEm_idx`(`pedidoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backups_manuais` (
    `id` VARCHAR(191) NOT NULL,
    `arquivo` VARCHAR(200) NOT NULL,
    `sha256` CHAR(64) NOT NULL,
    `tamanho` BIGINT NULL,
    `resultado` VARCHAR(20) NOT NULL,
    `feitoEm` DATETIME(3) NOT NULL,
    `mysqlVersao` VARCHAR(60) NULL,
    `ultimaMigration` VARCHAR(191) NULL,
    `contagens` JSON NULL,
    `ondeGuardou` VARCHAR(300) NOT NULL,
    `registradoPorId` VARCHAR(191) NOT NULL,
    `registradoPorNome` VARCHAR(120) NOT NULL,
    `registradoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),

    UNIQUE INDEX `backups_manuais_sha256_key`(`sha256`),
    INDEX `backups_manuais_feitoEm_idx`(`feitoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backup_passos_feitos` (
    `id` VARCHAR(191) NOT NULL,
    `passo` VARCHAR(40) NOT NULL,
    `feitoEm` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `feitoPorId` VARCHAR(191) NOT NULL,
    `feitoPorNome` VARCHAR(120) NOT NULL,

    INDEX `backup_passos_feitos_passo_feitoEm_idx`(`passo`, `feitoEm`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- CreateTable
CREATE TABLE `backup_chave_do_servico` (
    `id` VARCHAR(20) NOT NULL,
    `tokenHash` CHAR(64) NULL,
    `pista` VARCHAR(40) NULL,
    `tenantDaAuditoria` VARCHAR(191) NOT NULL,
    `criadaPorId` VARCHAR(191) NULL,
    `criadaPorNome` VARCHAR(120) NULL,
    `criadaEm` DATETIME(3) NULL,
    `ultimoContatoEm` DATETIME(3) NULL,
    `version` INTEGER NOT NULL DEFAULT 0,

    UNIQUE INDEX `backup_chave_do_servico_tokenHash_key`(`tokenHash`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

