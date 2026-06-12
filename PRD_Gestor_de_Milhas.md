# PRD — Plataforma SaaS de Gestão de Clientes de Milhas
**Codinome provisório:** GestorMilhas (nome a definir)
**Versão:** 1.0
**Data:** Junho/2026
**Autores:** Davisson (produto) · Flávio Stephan (regras de negócio/operação)
**Status:** Rascunho para validação → handoff de desenvolvimento

---

## 1. Visão Geral

### 1.1 Objetivo

A plataforma centraliza em um único sistema todo o processo de **gestão de clientes de milhas**: cadastro, saldos por programa, movimentações (livro-caixa), emissões, transferências, clubes, demandas operacionais e portal do cliente.

O problema que resolve: hoje a gestão é feita em Notion + planilhas + WhatsApp (ver prints do setup atual), o que gera:
- retrabalho e redigitação de dados a cada emissão;
- saldo de milhas como "número editável" sem rastreabilidade;
- impossibilidade de provar economia gerada ao cliente;
- clientes com pontos parados percebendo que o serviço "não entrega valor";
- risco operacional (esquecimento de check-in, cortesias e pontos expirando, clubes que deviam ser cancelados).

Valor de negócio: aumentar percepção de valor do serviço de gestão (cliente enxerga patrimônio + economia), reduzir trabalho manual e criar base escalável e vendável para outros gestores do segmento.

### 1.2 Escopo (produto completo)

- Cadastro completo de clientes + formulário de onboarding com auto-preenchimento
- Passageiros frequentes/familiares vinculados ao cliente
- Programas de milhas por cliente com controle de saldo e histórico
- **Livro-caixa de milhas** — saldo sempre calculado a partir das movimentações
- Emissões/Reservas (core) com **cálculo automático de economia**
- Transferências entre programas (paridade, bônus, deságio, compra no carrinho)
- Clubes de assinatura (valor, renovação, cancelamento, crédito automático de milhas)
- Demandas (fila de trabalho da equipe com responsável, prazo e lembrete)
- Portal do cliente (saldo, extrato, emissões, economia, viagens) via link
- Viagens/hotsite com link fixo compartilhável e abas organizadas
- Cartões de crédito do cliente (salas VIP, benefícios, anuidade, gastos)
- Status na companhia (cortesias e upgrades com data-limite e lembrete)
- Gestão de acessos por cliente/programa (status do acesso, 2FA)
- Motor de notificações e lembretes (check-in 48h, expiração, renovação, aniversário)
- Relatório trimestral por cliente
- Multi-tenant: cada gestor/agência assinante vê apenas seus dados

### 1.3 Não-Escopo (nesta versão / definitivamente)

- Integração automática com programas de fidelidade para leitura de saldo (inviável por 2FA — entrada manual auditável é a premissa do produto)
- Scraping de promoções / radar de mercado (módulo futuro — ver Seção 14.4)
- Armazenamento de senhas em texto; cofre criptografado só na Fase 3
- App mobile nativo (web responsivo cobre)
- Emissão automática de passagens / busca de disponibilidade
- Pagamentos/split dentro da plataforma

### 1.4 Personas

| Persona | Papel | O que precisa |
|---------|-------|---------------|
| **Gestor (admin do tenant)** | Dono da operação de gestão de milhas | Visão completa, relatórios, configurações, dados sensíveis |
| **Operador/Equipe** | Executa cotações, emissões, atualizações de saldo | Fila de demandas, formulários rápidos, lembretes |
| **Cliente final** | Contratante da gestão | Portal somente-leitura: saldo, extrato, viagens, economia |

### 1.5 Modelo Comercial (contexto, não requisito de software no MVP)

- Taxa de adesão ~R$ 10.000 + mensalidade ~R$ 1.000 por gestor assinante
- Meta: 10 clientes iniciais financiando o desenvolvimento
- Venda antes da conclusão → reforça a necessidade de MVP enxuto e rápido

---

## 2. Divisão em Fases

> **Diretriz da reunião:** entregar algo funcional rapidamente e iterar. O MVP não tenta resolver tudo.

### 2.1 Fase 1 — MVP (núcleo operacional)

| # | Módulo | Conteúdo no MVP |
|---|--------|-----------------|
| M1 | **Clientes** | Cadastro completo, idade automática, histórico, formulário público de onboarding que pré-preenche o cadastro |
| M2 | **Passageiros** | Passageiros frequentes/familiares vinculados, reaproveitamento em emissões |
| M3 | **Programas & Saldos** | Programas por cliente, saldo calculado, data da última atualização + lembrete mensal, pontos a expirar com lembrete |
| M4 | **Livro-caixa de milhas** | Toda movimentação registrada (entrada, compra, clube, transferência, ajuste, saída p/ emissão); saldo = soma do histórico |
| M5 | **Emissões (core)** | Registro completo da emissão, custo das milhas via CPM do lote, economia automática, localizador, lembrete de check-in 48h |
| M6 | **Transferências** | Banco→cia e programa→programa com paridade, deságio, bônus %, previsão/confirmação de bônus, compra no carrinho |
| M7 | **Clube (básico)** | Cadastro do clube, valor, mensal/anual, datas de renovação/cancelamento com lembrete, crédito automático mensal no livro-caixa |
| M8 | **Demandas (simplificado)** | Tipos configuráveis, responsável, prazo com lembrete, status (aberta/aguardando cliente/concluída/arquivada) |
| M9 | **Portal do cliente** | Link de acesso: saldo consolidado e por programa, extrato, emissões, economia acumulada |
| M10 | **Lembretes (motor básico)** | Check-in 48h, atualização mensal de saldo, pontos a expirar, cancelamento de clube, aniversário, renovação de contrato — exibidos no painel (e-mail/WhatsApp na Fase 2) |

### 2.2 Fase 2 — Operação completa

- **Viagens/Hotsite** com link fixo e abas (Passageiros, Destino, Datas, Aéreo c/ vouchers e regras de tarifa/bagagem, Hospedagem, Outros transportes, Experiências, Suporte, Regras de Imigração, Seguro viagem, Day-by-Day, Extras)
- **Cartões de crédito** do cliente (emissor, bandeira, categoria, até 4 redes de sala VIP com quantidades, Visa Fast Pass / Mastercard Surpreenda / Priceless, anuidade, PF/PJ, média de gastos)
- **Status na companhia** (print de benefícios, cortesias Diamante Azul com data-limite + lembrete, upgrades de cabine com data-limite + lembrete)
- **Gestão de acessos** (status ok/precisa atualizar/inválido, flag 2FA, observações — **sem** senhas)
- **Demandas completas** (Canva da call, marcar call, consultoria de cartão etc.; métricas de fila)
- **Notificações por e-mail/WhatsApp** (motor de envio externo)
- **Relatório trimestral** (evolução de saldos, cotações, transferências, emissões, economia, observações)
- Anexos em emissões e viagens (bilhetes, vouchers, cartões de embarque)

### 2.3 Fase 3 — Avançado

- **Cofre de credenciais** criptografado (padrão bancário, controle de acesso, log de visualização)
- **Contrato pré-preenchido + assinatura eletrônica** no onboarding
- **Integração de dados de voo** (companhia + número do voo → horários/aeroportos automáticos)
- **Radar de promoções / inteligência de mercado** (ver Seção 14.4)
- Automações avançadas, API pública, colaboração multi-gestor avançada

---

## 3. Arquitetura e Premissas Técnicas

- **Multi-tenant** com isolamento por `tenant_id` em todas as tabelas (mesmo padrão Traveos: isolamento a nível de banco + middleware)
- Stack alvo de referência: PostgreSQL + API REST `/api/v1/*` + frontend React TSX/Tailwind
- UUID como PK, soft delete e auditoria (`created_at/by`, `updated_at/by`, `deleted_at/by`) em todas as tabelas
- Saldo de milhas **nunca é coluna editável** — é resultado do livro-caixa (view materializada/cache)
- Portal do cliente: autenticação por link com token + opção de senha simples (Fase 1: token de acesso revogável)
- Timestamps em `TIMESTAMPTZ`; exibição no fuso do tenant (default `America/Sao_Paulo`)

---

## 4. Modelo de Dados (Fase 1 — MVP)

### 4.1 Diagrama de relacionamentos

```
tenants ──(1:N)── users
tenants ──(1:N)── clientes ──(1:N)── passageiros
                     │
                     ├──(1:N)── contas_programa ──(1:N)── movimentacoes_milhas (livro-caixa)
                     │              │                          ▲
                     │              ├──(1:N)── expiracoes      │ origem das linhas:
                     │              └──(1:N)── assinaturas_clube ──(job mensal)──┘
                     │
                     ├──(1:N)── emissoes ──(1:N)── emissao_passageiros
                     │              └──(1:N)── emissao_trechos
                     ├──(1:N)── transferencias ──(gera 2 linhas no livro-caixa)
                     ├──(1:N)── demandas
                     └──(1:1)── portal_tokens

lembretes ──(polimórfico)── qualquer entidade (emissão, clube, conta, cliente…)
```

### 4.2 Tabela `clientes`

```sql
CREATE TABLE clientes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),
    updated_by UUID REFERENCES users(id),

    -- Dados principais
    nome VARCHAR(120) NOT NULL,
    sobrenome VARCHAR(120),
    cpf VARCHAR(14),
    data_nascimento DATE,
    email VARCHAR(160),
    telefone VARCHAR(30),

    -- Documentos de viagem
    passaporte_numero VARCHAR(30),
    passaporte_validade DATE,

    -- Relacionamento comercial
    data_adesao DATE NOT NULL,
    data_renovacao DATE,
    origem_indicacao VARCHAR(160),

    status VARCHAR(20) NOT NULL DEFAULT 'ativo'
        CHECK (status IN ('ativo', 'inativo', 'pausado')),

    observacoes TEXT,

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),

    CONSTRAINT uq_cliente_cpf_tenant UNIQUE (tenant_id, cpf)
);

CREATE INDEX idx_clientes_tenant ON clientes(tenant_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_clientes_renovacao ON clientes(data_renovacao) WHERE deleted_at IS NULL;
```

| Campo | Tipo | Obrigatório | Descrição | Validações |
|-------|------|-------------|-----------|------------|
| nome | VARCHAR(120) | Sim | Nome do cliente contratante | min 2 chars |
| cpf | VARCHAR(14) | Não* | CPF formatado | dígitos verificadores; único por tenant |
| data_nascimento | DATE | Não | **Idade calculada automaticamente no frontend/API** | passado |
| passaporte_validade | DATE | Não | Gera lembrete automático 6 meses antes de vencer | — |
| data_adesao | DATE | Sim | Início do contrato de gestão | — |
| data_renovacao | DATE | Não | Gera lembrete 30 dias antes | > data_adesao |
| origem_indicacao | VARCHAR | Não | Quem indicou / canal de origem | — |

**Idade automática:** `idade = floor((current_date - data_nascimento) / 365.25)` — campo derivado, nunca armazenado.

### 4.3 Tabela `passageiros`

```sql
CREATE TABLE passageiros (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID NOT NULL REFERENCES clientes(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    nome VARCHAR(120) NOT NULL,
    sobrenome VARCHAR(120) NOT NULL,
    data_nascimento DATE,
    cpf VARCHAR(14),
    passaporte_numero VARCHAR(30),
    passaporte_validade DATE,
    parentesco VARCHAR(40),          -- cônjuge, filho(a), sobrinho(a)...
    is_titular BOOLEAN NOT NULL DEFAULT FALSE,

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id)
);

CREATE INDEX idx_passageiros_cliente ON passageiros(cliente_id) WHERE deleted_at IS NULL;
```

> Ao criar um cliente, o sistema cria automaticamente um passageiro `is_titular = true` espelhando os dados do cliente. Em qualquer emissão, os passageiros são **selecionados** (nunca redigitados).

### 4.4 Tabela `contas_programa` (programas de milhas por cliente)

```sql
CREATE TABLE contas_programa (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID NOT NULL REFERENCES clientes(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    programa VARCHAR(60) NOT NULL,       -- Smiles, LATAM Pass, TudoAzul, Livelo, Esfera...
    tipo_programa VARCHAR(20) NOT NULL DEFAULT 'aereo'
        CHECK (tipo_programa IN ('aereo', 'banco', 'coalizao')),
    numero_conta VARCHAR(60),

    -- Controle mensal de saldo (regra do Flávio)
    saldo_atualizado_em DATE,            -- data da última conferência manual
    proximo_lembrete_saldo DATE,         -- atualizado_em + 1 mês (job)

    status VARCHAR(20) NOT NULL DEFAULT 'ativa'
        CHECK (status IN ('ativa', 'inativa')),

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),

    CONSTRAINT uq_conta_programa UNIQUE (tenant_id, cliente_id, programa, numero_conta)
);
```

**Importante (regra de negócio herdada da operação):** saldo e custo **nunca são consolidados entre programas** — cada conta_programa tem seu próprio saldo, custo médio e expiração.

### 4.5 Tabela `movimentacoes_milhas` (LIVRO-CAIXA — coração do sistema)

```sql
CREATE TABLE movimentacoes_milhas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    conta_programa_id UUID NOT NULL REFERENCES contas_programa(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    data_movimento DATE NOT NULL,
    tipo VARCHAR(30) NOT NULL CHECK (tipo IN (
        'entrada_transferencia',   -- recebimento de transferência (inclui bônus)
        'entrada_compra',          -- compra direta de milhas
        'entrada_compra_carrinho', -- compra no carrinho de transferência
        'entrada_clube',           -- crédito mensal do clube (automático)
        'entrada_bonus',           -- bônus confirmado posteriormente
        'saida_emissao',           -- débito por emissão (automático)
        'saida_transferencia',     -- débito da conta de origem em transferência
        'saida_expiracao',         -- milhas expiradas
        'ajuste_positivo',
        'ajuste_negativo'
    )),

    quantidade BIGINT NOT NULL CHECK (quantidade > 0),
    sinal SMALLINT NOT NULL CHECK (sinal IN (1, -1)),

    -- Custo (permite calcular CPM da conta e custo da emissão)
    custo_total_brl DECIMAL(12,2) DEFAULT 0,
    cpm_brl DECIMAL(10,4) GENERATED ALWAYS AS (
        CASE WHEN quantidade > 0
             THEN (custo_total_brl / quantidade) * 1000
             ELSE 0 END
    ) STORED,

    -- Rastreabilidade
    referencia_tipo VARCHAR(30),   -- 'emissao' | 'transferencia' | 'clube' | 'manual'
    referencia_id UUID,            -- FK lógica para a entidade de origem
    descricao VARCHAR(255),

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id)
);

CREATE INDEX idx_mov_conta_data ON movimentacoes_milhas(conta_programa_id, data_movimento DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX idx_mov_referencia ON movimentacoes_milhas(referencia_tipo, referencia_id);
```

**Saldo da conta (sempre calculado):**
```sql
CREATE VIEW v_saldo_conta AS
SELECT conta_programa_id,
       SUM(quantidade * sinal) AS saldo,
       SUM(CASE WHEN sinal = 1 THEN custo_total_brl ELSE 0 END) AS custo_acumulado_entradas,
       SUM(CASE WHEN sinal = 1 THEN quantidade ELSE 0 END) AS milhas_acumuladas_entradas
FROM movimentacoes_milhas
WHERE deleted_at IS NULL
GROUP BY conta_programa_id;
```

**CPM médio da conta** = `(custo_acumulado_entradas / milhas_acumuladas_entradas) × 1000` — média ponderada das entradas, recalculada a cada entrada, inalterada nas saídas (mesmo modelo consolidado por conta já validado na operação).

### 4.6 Tabela `expiracoes` (pontos a expirar)

```sql
CREATE TABLE expiracoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    conta_programa_id UUID NOT NULL REFERENCES contas_programa(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    quantidade BIGINT NOT NULL CHECK (quantidade > 0),
    data_expiracao DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente', 'utilizado', 'expirado')),
    observacao VARCHAR(255),

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id)
);
```

> Cada registro gera lembretes automáticos em D-60, D-30 e D-7. Se `status = 'expirado'`, o sistema cria `saida_expiracao` no livro-caixa.

### 4.7 Tabela `emissoes` (core)

```sql
CREATE TABLE emissoes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID NOT NULL REFERENCES clientes(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),   -- "quem emitiu"
    updated_by UUID REFERENCES users(id),

    data_emissao DATE NOT NULL,
    forma_emissao VARCHAR(20) NOT NULL
        CHECK (forma_emissao IN ('milhas', 'dinheiro')),  -- emitido com milhas ou comprado pela agência

    -- Quando forma_emissao = 'milhas'
    conta_programa_id UUID REFERENCES contas_programa(id), -- programa EMISSOR (pode ≠ cia que voa)
    milhas_utilizadas BIGINT,
    cpm_aplicado_brl DECIMAL(10,4),       -- snapshot do CPM da conta no momento do débito
    custo_milhas_brl DECIMAL(12,2),       -- (milhas_utilizadas/1000) × cpm_aplicado

    -- Taxas de embarque (podem ser pagas em dinheiro OU milhas)
    taxa_embarque_brl DECIMAL(12,2) DEFAULT 0,
    taxa_embarque_milhas BIGINT DEFAULT 0,
    custo_taxa_milhas_brl DECIMAL(12,2) DEFAULT 0,  -- se taxa paga em milhas, valorada pelo CPM

    -- Quando forma_emissao = 'dinheiro'
    valor_pago_brl DECIMAL(12,2),

    -- Referência de mercado e economia
    valor_cia_brl DECIMAL(12,2) NOT NULL,  -- "o valor que seria direto na cia aérea"
    economia_brl DECIMAL(12,2),            -- calculado (ver Regra 6.1)

    localizador VARCHAR(20),
    cia_operadora VARCHAR(60),             -- companhia que opera o voo
    status VARCHAR(20) NOT NULL DEFAULT 'emitida'
        CHECK (status IN ('emitida', 'alterada', 'cancelada')),

    observacoes TEXT,
    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),

    CONSTRAINT chk_milhas_dados CHECK (
        forma_emissao <> 'milhas' OR (conta_programa_id IS NOT NULL AND milhas_utilizadas > 0)
    )
);

CREATE INDEX idx_emissoes_cliente ON emissoes(cliente_id) WHERE deleted_at IS NULL;
CREATE INDEX idx_emissoes_localizador ON emissoes(tenant_id, localizador);
```

### 4.8 Tabelas `emissao_trechos` e `emissao_passageiros`

```sql
CREATE TABLE emissao_trechos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    emissao_id UUID NOT NULL REFERENCES emissoes(id),
    ordem SMALLINT NOT NULL DEFAULT 1,

    origem VARCHAR(10) NOT NULL,        -- IATA
    destino VARCHAR(10) NOT NULL,       -- IATA
    data_voo TIMESTAMPTZ NOT NULL,
    numero_voo VARCHAR(10),             -- ex: "AD4150" (Fase 3: lookup automático cia+nº)
    cia_voo VARCHAR(60),
    cabine VARCHAR(20) CHECK (cabine IN ('economica', 'premium', 'executiva', 'primeira')),
    bagagem VARCHAR(120),

    -- Lembrete de check-in: SEMPRE 48h antes (regra do Flávio — margem p/ erro de fuso)
    checkin_em TIMESTAMPTZ GENERATED ALWAYS AS (data_voo - INTERVAL '48 hours') STORED
);

CREATE TABLE emissao_passageiros (
    emissao_id UUID NOT NULL REFERENCES emissoes(id),
    passageiro_id UUID NOT NULL REFERENCES passageiros(id),
    PRIMARY KEY (emissao_id, passageiro_id)
);
```

### 4.9 Tabela `transferencias`

```sql
CREATE TABLE transferencias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID NOT NULL REFERENCES clientes(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    conta_origem_id UUID NOT NULL REFERENCES contas_programa(id),   -- ex: Livelo
    conta_destino_id UUID NOT NULL REFERENCES contas_programa(id),  -- ex: Smiles

    data_transferencia DATE NOT NULL,
    pontos_enviados BIGINT NOT NULL CHECK (pontos_enviados > 0),

    -- Paridade/deságio: "2,5 ou 3,5 pontos do banco para virar 1 milha"
    paridade_origem DECIMAL(6,2) NOT NULL DEFAULT 1,   -- ex: 2.5
    paridade_destino DECIMAL(6,2) NOT NULL DEFAULT 1,  -- ex: 1
    bonus_pct DECIMAL(6,2) NOT NULL DEFAULT 0,         -- ex: 80 (%)

    milhas_base BIGINT,        -- pontos_enviados / (paridade_origem/paridade_destino)
    milhas_bonus BIGINT,       -- milhas_base × bonus_pct/100
    milhas_total BIGINT,       -- base + bônus

    -- Compra no carrinho de transferência (pontos comprados na hora)
    compra_carrinho BOOLEAN NOT NULL DEFAULT FALSE,
    custo_compra_brl DECIMAL(12,2) DEFAULT 0,
    custo_outros_brl DECIMAL(12,2) DEFAULT 0,          -- taxa da transferência, se houver

    -- Confirmação do bônus
    data_prevista_bonus DATE,
    data_confirmacao_bonus DATE,
    status VARCHAR(20) NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente', 'parcial', 'confirmada', 'cancelada')),

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id),

    CONSTRAINT chk_contas_diferentes CHECK (conta_origem_id <> conta_destino_id)
);
```

### 4.10 Tabela `assinaturas_clube`

```sql
CREATE TABLE assinaturas_clube (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    conta_programa_id UUID NOT NULL REFERENCES contas_programa(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    nome_clube VARCHAR(80) NOT NULL,        -- ex: "Clube Smiles 10k"
    milhas_mensais BIGINT NOT NULL,
    beneficios TEXT,
    periodicidade VARCHAR(10) NOT NULL CHECK (periodicidade IN ('mensal', 'anual')),
    valor_brl DECIMAL(10,2) NOT NULL,
    dia_credito SMALLINT CHECK (dia_credito BETWEEN 1 AND 28),

    data_assinatura DATE NOT NULL,
    data_renovacao DATE,
    data_cancelamento_planejada DATE,       -- gera LEMBRETE PARA CANCELAR
    status VARCHAR(20) NOT NULL DEFAULT 'ativa'
        CHECK (status IN ('ativa', 'cancelada', 'pausada')),

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id)
);
```

> Job mensal: para cada assinatura ativa, no `dia_credito` o sistema cria `entrada_clube` no livro-caixa com `quantidade = milhas_mensais` e `custo_total_brl = valor_brl` (mensal) ou `valor_brl/12` (anual) — assim o CPM do clube entra na média da conta automaticamente.

### 4.11 Tabela `demandas`

```sql
CREATE TABLE demandas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID REFERENCES clientes(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by UUID NOT NULL REFERENCES users(id),

    tipo VARCHAR(60) NOT NULL,
    -- Seeds iniciais (lista ABERTA — tenant pode criar novos tipos):
    -- cotacao_passagem, cotacao_hospedagem, cotacao_seguro, outras_cotacoes,
    -- atualizacao_saldo, transferencia_bonificada, milhas_a_expirar,
    -- consultoria_cartao, canva_call_alinhamento, marcar_call, call_alinhamento

    titulo VARCHAR(160) NOT NULL,
    descricao TEXT,
    responsavel_id UUID REFERENCES users(id),
    urgencia VARCHAR(20) DEFAULT 'normal' CHECK (urgencia IN ('baixa','normal','alta')),
    data_conclusao_prevista DATE,            -- com lembrete opcional
    lembrete_ativo BOOLEAN NOT NULL DEFAULT TRUE,

    status VARCHAR(30) NOT NULL DEFAULT 'aberta'
        CHECK (status IN ('aberta', 'em_andamento', 'aguardando_cliente', 'concluida', 'arquivada')),
    concluida_em TIMESTAMPTZ,

    deleted_at TIMESTAMPTZ,
    deleted_by UUID REFERENCES users(id)
);

CREATE INDEX idx_demandas_fila ON demandas(tenant_id, status, data_conclusao_prevista)
    WHERE deleted_at IS NULL AND status NOT IN ('concluida','arquivada');
```

### 4.12 Tabela `lembretes` (motor polimórfico)

```sql
CREATE TABLE lembretes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    tipo VARCHAR(40) NOT NULL CHECK (tipo IN (
        'checkin',            -- 48h antes do voo (ida E volta, por trecho)
        'saldo_mensal',       -- atualizar saldo da conta no mês seguinte
        'pontos_expirar',     -- D-60 / D-30 / D-7
        'cancelar_clube',
        'renovacao_contrato', -- D-30
        'aniversario',
        'passaporte_vencendo',-- D-180
        'bonus_transferencia',-- data prevista do bônus
        'demanda',            -- prazo da demanda
        'cortesia_status',    -- Fase 2
        'upgrade_status'      -- Fase 2
    )),

    entidade_tipo VARCHAR(40) NOT NULL,   -- 'emissao_trecho', 'conta_programa', 'cliente'...
    entidade_id UUID NOT NULL,
    cliente_id UUID REFERENCES clientes(id),

    disparar_em TIMESTAMPTZ NOT NULL,
    canal VARCHAR(20) NOT NULL DEFAULT 'painel'
        CHECK (canal IN ('painel', 'email', 'whatsapp')),  -- email/whatsapp: Fase 2
    status VARCHAR(20) NOT NULL DEFAULT 'pendente'
        CHECK (status IN ('pendente', 'disparado', 'resolvido', 'ignorado')),
    mensagem VARCHAR(255)
);

CREATE INDEX idx_lembretes_disparo ON lembretes(tenant_id, status, disparar_em)
    WHERE status = 'pendente';
```

### 4.13 Tabela `portal_tokens`

```sql
CREATE TABLE portal_tokens (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    cliente_id UUID NOT NULL REFERENCES clientes(id),
    token VARCHAR(64) NOT NULL UNIQUE,     -- usado no link do portal
    ativo BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ultimo_acesso TIMESTAMPTZ
);
```

### 4.14 Tabela `formularios_onboarding` (formulário público do cliente)

```sql
CREATE TABLE formularios_onboarding (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id),
    token VARCHAR(64) NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    respostas JSONB,                  -- payload bruto preenchido pelo cliente
    status VARCHAR(20) NOT NULL DEFAULT 'enviado'
        CHECK (status IN ('enviado', 'respondido', 'importado', 'descartado')),
    cliente_id UUID REFERENCES clientes(id)   -- preenchido após importação
);
```

> Fluxo: gestor gera link → cliente preenche (dados pessoais, passaporte, passageiros, programas que possui) → respostas ficam em revisão → gestor clica "Importar" → sistema cria/atualiza cliente + passageiros + contas_programa. Nada entra no cadastro sem revisão.

---

## 5. API Endpoints (Fase 1)

**Base URL:** `/api/v1` · Headers: `Authorization: Bearer {token}` · Respostas no formato padrão `{success, data, message, timestamp}` (conforme Guia de PRD).

| Módulo | Endpoints |
|--------|-----------|
| Clientes | `GET/POST /clientes` · `GET/PUT/DELETE /clientes/:id` · `GET /clientes/:id/historico` (timeline de emissões, transferências, demandas, movimentações) |
| Passageiros | `GET/POST /clientes/:id/passageiros` · `PUT/DELETE /passageiros/:id` |
| Contas/Programas | `GET/POST /clientes/:id/contas` · `PUT /contas/:id` · `POST /contas/:id/atualizar-saldo` (registra conferência manual: ajusta via livro-caixa e renova lembrete mensal) |
| Livro-caixa | `GET /contas/:id/extrato` (paginado, filtros por tipo/período) · `POST /contas/:id/movimentacoes` (lançamento manual) · `DELETE /movimentacoes/:id` (soft, com motivo obrigatório) |
| Expirações | `GET/POST /contas/:id/expiracoes` · `PUT /expiracoes/:id` |
| Emissões | `GET/POST /emissoes` · `GET/PUT /emissoes/:id` · `POST /emissoes/:id/cancelar` (estorna milhas no livro-caixa) |
| Transferências | `GET/POST /transferencias` · `POST /transferencias/:id/confirmar-bonus` |
| Clubes | `GET/POST /contas/:id/clubes` · `PUT /clubes/:id` · `POST /clubes/:id/cancelar` |
| Demandas | `GET/POST /demandas` · `PUT /demandas/:id` · `PATCH /demandas/:id/status` · `GET /demandas/tipos` · `POST /demandas/tipos` |
| Lembretes | `GET /lembretes?status=pendente` · `PATCH /lembretes/:id/resolver` |
| Onboarding | `POST /onboarding/links` · `GET /onboarding/respostas` · `POST /onboarding/:id/importar` · **Público:** `GET/POST /public/onboarding/:token` |
| Portal | `POST /clientes/:id/portal-token` · `DELETE /portal-tokens/:id` · **Público:** `GET /public/portal/:token/{resumo,extrato,emissoes,economia}` |
| Dashboard | `GET /dashboard` (lembretes do dia, demandas abertas, próximos check-ins, pontos a expirar 30d, saldos desatualizados) |

### 5.1 Exemplo — `POST /emissoes` (request)

```json
{
  "cliente_id": "uuid",
  "passageiro_ids": ["uuid1", "uuid2"],
  "forma_emissao": "milhas",
  "conta_programa_id": "uuid-conta-smiles",
  "milhas_utilizadas": 75000,
  "taxa_embarque_brl": 187.50,
  "taxa_embarque_milhas": 0,
  "valor_cia_brl": 4850.00,
  "localizador": "AB12CD",
  "cia_operadora": "GOL",
  "data_emissao": "2026-06-11",
  "trechos": [
    {
      "ordem": 1, "origem": "GRU", "destino": "LIS",
      "data_voo": "2026-09-10T22:30:00-03:00",
      "numero_voo": "G3-7600", "cia_voo": "GOL", "cabine": "economica",
      "bagagem": "1 mala 23kg"
    },
    {
      "ordem": 2, "origem": "LIS", "destino": "GRU",
      "data_voo": "2026-09-24T10:15:00+01:00",
      "numero_voo": "G3-7601", "cia_voo": "GOL", "cabine": "economica"
    }
  ]
}
```

**Efeitos automáticos da criação (transação única):**
1. Snapshot do CPM da conta → `cpm_aplicado_brl`
2. `custo_milhas_brl = (75000/1000) × cpm_aplicado`
3. Lançamento `saida_emissao` no livro-caixa com `referencia_id = emissao.id` e descrição contendo o **localizador** (relatório de milhas utilizadas por localizador sai do extrato)
4. `economia_brl` calculada (Regra 6.1)
5. Lembrete `checkin` criado para **cada trecho** em `data_voo − 48h`
6. Validação: bloqueia se `milhas_utilizadas + taxa_embarque_milhas > saldo da conta` (override permitido com flag `forcar: true` + log de auditoria)

---

## 6. Regras de Negócio Detalhadas

### 6.1 Regra: Cálculo de economia por emissão

**Fórmula:**
```
Se forma_emissao = 'milhas':
  custo_milhas    = (milhas_utilizadas / 1000) × CPM_da_conta
  custo_taxa      = taxa_embarque_brl + (taxa_embarque_milhas / 1000) × CPM_da_conta
  economia        = valor_cia_brl − (custo_milhas + custo_taxa)

Se forma_emissao = 'dinheiro':
  economia        = valor_cia_brl − valor_pago_brl
```

**Exemplo numérico:**
- Conta Smiles do cliente com CPM médio de R$ 17,40
- Emissão GRU–LIS–GRU: 75.000 milhas + R$ 187,50 de taxa
- Preço direto na cia: R$ 4.850,00
- `custo_milhas = 75 × 17,40 = R$ 1.305,00`
- `economia = 4.850 − (1.305 + 187,50) = R$ 3.357,50` ✅ exibida na emissão, no consolidado do cliente e no portal

**Consolidado por cliente/período:** `SUM(economia_brl)` das emissões não-canceladas, filtrável por ano (usado no portal e no relatório trimestral).

### 6.2 Regra: CPM médio da conta (custo do milheiro)

- Calculado **por conta_programa** (nunca consolidado entre programas)
- Média ponderada: `CPM = Σ(custo_total_brl das entradas) / Σ(quantidade das entradas) × 1000`
- Recalculado a cada **entrada**; **saídas não alteram** o CPM
- Entradas sem custo (ex.: ajuste, bônus puro) entram com custo 0 e **diluem** o CPM — comportamento desejado: bônus barateia o milheiro

### 6.3 Regra: Transferência com paridade, deságio e bônus

**Trigger:** criação de `transferencias`.

```
milhas_base  = floor(pontos_enviados × paridade_destino / paridade_origem)
milhas_bonus = floor(milhas_base × bonus_pct / 100)
milhas_total = milhas_base + milhas_bonus

custo_da_operacao = custo_compra_brl (carrinho) + custo_outros_brl
```

**Lançamentos no livro-caixa:**
1. Conta origem: `saida_transferencia` de `pontos_enviados` (sem custo — o custo já está na média da origem)
2. Conta destino, na criação: `entrada_transferencia` de `milhas_base` com `custo_total_brl = custo_da_operacao + custo_proporcional_origem`*
3. Conta destino, na **confirmação do bônus**: `entrada_bonus` de `milhas_bonus` com custo 0

*`custo_proporcional_origem = (pontos_enviados / 1000) × CPM_da_origem` — transfere o custo embutido dos pontos para o destino, mantendo o custo real do milheiro fim-a-fim.

**Exemplo (deságio + bônus 80% + carrinho):**
- 35.000 pontos Livelo (CPM origem R$ 28/k), paridade 3,5:1, bônus 80%, compra de 10.000 pts no carrinho por R$ 290
- `milhas_base = 35.000 / 3,5 = 10.000` · `milhas_bonus = 8.000` · total 18.000 milhas
- custo origem proporcional = 35 × 28 = R$ 980 · custo total = 980 + 290 = R$ 1.270
- CPM efetivo no destino após bônus: `1.270 / 18 = R$ 70,55... → R$ 70,56/k? ` Não: `1.270 / 18.000 × 1000 = R$ 70,56` — o sistema mostra esse **CPM efetivo da operação** na tela da transferência para o gestor avaliar se valeu a pena
- Status `pendente` até `data_confirmacao_bonus`; lembrete `bonus_transferencia` em `data_prevista_bonus`

### 6.4 Regra: Crédito automático do clube

**Trigger:** job diário às 06:00 (`America/Sao_Paulo`).
```
Para cada assinatura ativa com dia_credito = dia_atual:
  criar entrada_clube (quantidade = milhas_mensais,
                       custo = valor_brl se mensal, valor_brl/12 se anual,
                       referencia = clube.id)
```
Lembrete `cancelar_clube` em `data_cancelamento_planejada − 3 dias`. Ao cancelar, job para de creditar.

### 6.5 Regra: Controle mensal de saldo

- `POST /contas/:id/atualizar-saldo` recebe `{saldo_informado, data}`
- Sistema compara com saldo calculado do livro-caixa:
  - Igual → apenas registra `saldo_atualizado_em` e renova lembrete (+1 mês)
  - Diferente → exige criação de `ajuste_positivo/negativo` com descrição obrigatória (divergência auditável)
- Dashboard destaca contas com `saldo_atualizado_em > 30 dias`

### 6.6 Regra: Check-in 48h (não 24h)

Lembrete de check-in **sempre 48 horas antes de cada trecho** (ida e volta separadamente). Justificativa operacional: voos internacionais liberam 24h antes, mas erro de conversão de fuso pela equipe precisa de margem de segurança. O lembrete inclui cliente, passageiros, trecho, localizador e cia.

### 6.7 Regra: Cancelamento de emissão

`POST /emissoes/:id/cancelar` → status `cancelada`, cria `entrada_transferencia`-tipo estorno (`ajuste_positivo` com referência à emissão, descrição "Estorno emissão {localizador}") devolvendo as milhas, remove a emissão do cálculo de economia e resolve lembretes de check-in pendentes. (Multas/taxas de cancelamento: campo de custo opcional no cancelamento, abatido da economia consolidada.)

### 6.8 Regra: Histórico do cliente (timeline)

`GET /clientes/:id/historico` agrega, em ordem cronológica: emissões, transferências, movimentações relevantes, demandas concluídas, atualizações de saldo. É a "ficha completa" citada na reunião.

---

## 7. Portal do Cliente (Fase 1)

Acesso por link `app.{dominio}/portal/{token}` — somente leitura.

| Seção | Conteúdo |
|-------|----------|
| **Resumo** | Saldo consolidado (soma por programa, exibido por programa — sem misturar custo), economia acumulada no ano e total |
| **Saldos** | Card por programa: saldo, última atualização, pontos a expirar |
| **Extrato** | Livro-caixa filtrável por programa/período (sem exibir custo/CPM — visão do gestor apenas, configurável por tenant) |
| **Emissões/Viagens** | Lista de emissões com trechos, datas, localizador e economia daquela emissão |
| **Economia** | Gráfico de economia por mês + total ("quanto a gestão já te economizou") |

> Decisão de produto: exibição de CPM/custos ao cliente é **configurável por tenant** (default: oculto). Há gestores que lucram na compra das milhas do cliente — expor custo é decisão comercial de cada tenant.

---

## 8. Jobs e Automações (Fase 1)

| Job | Frequência | Função |
|-----|-----------|--------|
| `job_creditos_clube` | Diário 06:00 | Lançar entrada_clube nas assinaturas do dia |
| `job_gerar_lembretes` | Diário 06:15 | Materializar lembretes: saldo mensal, expirações (D-60/30/7), renovação contrato (D-30), aniversário, passaporte (D-180), bônus de transferência, clube a cancelar (D-3) |
| `job_disparar_lembretes` | A cada 15 min | Marcar lembretes `pendente → disparado` quando `disparar_em <= now()`; Fase 1 alimenta o painel/dashboard; Fase 2 envia e-mail/WhatsApp |
| `job_expirar_milhas` | Diário 06:30 | Expirações vencidas não utilizadas → `saida_expiracao` no livro-caixa + status `expirado` |

Tratamento de erro padrão do Guia: falha em item individual loga e continua; falha total do job alerta canal crítico.

---

## 9. Segurança, Permissões e LGPD

### 9.1 Roles (Fase 1)

| Ação | Admin (gestor) | Operador | Cliente (portal) |
|------|:---:|:---:|:---:|
| CRUD clientes/contas/emissões | ✅ | ✅ | ❌ |
| Excluir registros / ajustes de livro-caixa | ✅ | ⚠️ com motivo | ❌ |
| Ver custos/CPM | ✅ | ✅ | ❌ (configurável) |
| Configurações do tenant / tokens de portal | ✅ | ❌ | ❌ |
| Visualizar próprio extrato/economia | — | — | ✅ |

### 9.2 Dados sensíveis

- CPF, passaporte, data de nascimento: mascarados em logs; criptografia at-rest no banco
- **Senhas de programas: NÃO são armazenadas na Fase 1 nem na Fase 2.** Módulo de acessos (Fase 2) guarda apenas status/flags. Cofre criptografado é Fase 3 com requisitos próprios (KMS, log de visualização, RBAC dedicado)
- Consentimento LGPD: aceite registrado no formulário de onboarding (timestamp + IP)
- Token do portal: 64 chars aleatórios, revogável, rate-limit por IP nos endpoints públicos
- Auditoria completa (`audit_logs`) em criação/edição/exclusão de movimentações, emissões e ajustes

---

## 10. Fase 2 — Especificação resumida dos módulos

### 10.1 Viagens / Hotsite (link fixo)

Entidade `viagens` (cliente, destino, foto, datas, status, passageiros) + `viagem_secoes` ordenáveis com as abas exigidas: **Passageiros · Destino · Data da viagem · Aéreo (vouchers, cartões de embarque, regras de tarifa e bagagem) · Hospedagem · Outros transportes · Experiências · Suporte · Regras de Imigração · Seguro viagem · Day-by-Day · Extras**. Link fixo `app.{dominio}/viagem/{slug}` — conteúdo atualizável pela equipe **sem mudar o link**. Anexos por seção (upload S3-like). Emissões do cliente podem ser vinculadas à viagem (puxa trechos automaticamente para a aba Aéreo).

### 10.2 Cartões de crédito

Entidade `cartoes` por cliente: emissor, nome do cartão, bandeira, categoria da bandeira, anuidade (sim/não + valor), PF/PJ, média de gastos mensal. Tabela filha `cartao_salas_vip` (até 4 redes, cada uma com quantidade de acessos). Flags: `visa_fast_pass`, `mastercard_surpreenda`, `priceless_mastercard`. Usado na demanda "consultoria de cartão".

### 10.3 Status na companhia

Entidade `status_companhia` por conta_programa: nível (ex.: Diamante Azul), upload de print dos benefícios, validade. Tabela filha `beneficios_status` para itens com data-limite: **cortesias** (quantidade disponível, emitir até DD/MM, lembrete) e **upgrades de cabine** (idem). Lembretes `cortesia_status`/`upgrade_status` em D-30/D-7.

### 10.4 Gestão de acessos (sem senhas)

Por cliente × programa/serviço: `status_acesso` (ok / cliente não enviou / senha alterada–dados incorretos / inválido), flag `possui_2fa`, observações. Dashboard de "acessos com problema".

### 10.5 Notificações externas

Integração e-mail (provider transacional) + WhatsApp (API oficial). Campo `canal` do lembrete passa a ser efetivo; templates por tipo de lembrete; opt-in por cliente.

### 10.6 Relatório trimestral

`GET /relatorios/trimestral?cliente_id&periodo` → PDF/HTML com: evolução de saldos (gráfico por programa), cotações solicitadas (demandas tipo cotação), transferências realizadas, emissões realizadas, economia gerada no período e acumulada, campo de observações livres do gestor. Geração assíncrona + envio pelo portal.

---

## 11. Fase 3 — Especificação resumida

- **Cofre de credenciais:** criptografia envelope (KMS), segredo nunca trafega em claro no frontend (descriptografia just-in-time com re-autenticação), log de cada visualização, permissão dedicada
- **Contrato + assinatura:** template com merge de variáveis do cadastro → integração com provedor de assinatura eletrônica (Clicksign/ZapSign/DocuSign) → status no cadastro do cliente
- **Lookup de voo:** cia + número do voo → horários, aeroportos e status via provedor de dados (avaliar Amadeus Self-Service / aviationstack); preenchimento automático dos trechos
- **Colaboração avançada:** múltiplos operadores com fila por responsável, métricas de produtividade da equipe

---

## 12. Migração e Deploy (MVP)

**Ordem de migrations:** 1) tenants/users · 2) clientes/passageiros · 3) contas_programa · 4) movimentacoes_milhas + view de saldo · 5) emissoes + filhas · 6) transferencias · 7) assinaturas_clube · 8) expiracoes · 9) demandas (+ seed de tipos) · 10) lembretes · 11) portal_tokens/formularios_onboarding · 12) audit_logs · 13) índices/triggers.

**Seeds:** programas mais usados (Smiles, LATAM Pass, TudoAzul, Livelo, Esfera, TAP Miles&Go, AAdvantage…), tipos de demanda listados na 4.11, configurações default do tenant (exibir custo no portal = false, antecedência de check-in = 48h).

**Checklist pré-go-live:** migrations em staging · importador de dados do Notion/planilhas (CSV de clientes, saldos iniciais como `ajuste_positivo` com custo médio informado, emissões históricas opcionais) · smoke tests nos fluxos: criar cliente → conta → entrada → emissão → economia → portal.

---

## 13. Monitoramento e KPIs

**Negócio (por tenant):** clientes ativos · milhas sob gestão (por programa) · economia gerada/mês · emissões/mês · demandas concluídas vs. abertas · contas com saldo desatualizado >30d · lembretes resolvidos no prazo.

**Técnico:** latência p95 dos endpoints · erros 4xx/5xx · atraso dos jobs · divergências de saldo registradas (indicador de qualidade operacional).

---

## 14. Roadmap de Melhorias Futuras

### 14.1 Fase 2 (pós-MVP imediato)
- [ ] Viagens/hotsite · Cartões · Status na cia · Acessos · Notificações e-mail/WhatsApp · Relatório trimestral · Demandas completas · Anexos

### 14.2 Fase 3
- [ ] Cofre de credenciais · Contrato/assinatura · Lookup de voo · API pública

### 14.3 Fase 4
- [ ] App mobile · Insights automáticos por cliente ("você tem 80k milhas paradas há 6 meses")

### 14.4 Módulo futuro: Radar de Promoções / Inteligência de Mercado

Escopo capturado (briefing de mercado) — **fora do MVP**, registrado para não perder a especificação:
- Coleta de promoções de compra/transferência/bônus em fontes públicas (Passageiro de Primeira, Melhores Destinos, Pontos pra Voar, páginas oficiais Smiles/LATAM Pass/TudoAzul), com validação por dupla fonte e versionamento de captura (timestamp ISO 8601 + origem + raw)
- Campos por oferta: programa, parceiro, tipo, vigência, regras, % bônus, limites por CPF, CPM estimado em BRL, riscos, link, timestamp
- Alertas (painel/webhook/Telegram/WhatsApp) para bônus ≥ X% ou CPM abaixo de threshold configurável por tenant
- Cruzamento com a base do gestor: "cliente Y tem 200k Livelo → transferência bonificada de hoje gera CPM efetivo R$ Z na Smiles" — vira **demanda sugerida** do tipo `transferencia_bonificada`
- Compliance: respeitar robots.txt/ToS, sem automação de contas de terceiros, sem bypass de MFA; quando promoções conflitarem entre fontes → flag "verificação manual"
- Decisão estratégica pendente: produto standalone vs. feature premium do SaaS (recomendação inicial: feature premium — o diferencial é o cruzamento com a carteira do gestor, que concorrentes de conteúdo não têm)

---

## 15. Anexos

### 15.1 Glossário

| Termo | Definição |
|-------|-----------|
| CPM | Custo Por Milheiro — custo médio em BRL de cada 1.000 milhas/pontos de uma conta (média ponderada das entradas) |
| Livro-caixa | Registro imutável de toda movimentação de milhas; o saldo é sempre derivado dele |
| Deságio | Paridade desfavorável na transferência (ex.: 3,5 pontos do banco → 1 milha na cia) |
| Carrinho de transferência | Compra de pontos adicionais no fluxo de transferência do banco/programa |
| Localizador | Código da reserva (PNR) na companhia aérea |
| Programa emissor | Programa cujas milhas foram usadas — pode ser diferente da cia que opera o voo |
| Cortesia | Benefício de status (ex.: Diamante TudoAzul) com data-limite de uso |
| Demanda | Tarefa operacional da equipe vinculada (ou não) a um cliente |
| Tenant | Gestor/agência assinante do SaaS, com dados isolados |

### 15.2 Pontos em aberto (decidir antes do desenvolvimento)

1. **Nome do produto** e domínio
2. **Exibir custo/CPM no portal do cliente?** — proposto como configuração por tenant, default oculto (validar com Flávio)
3. **Estorno de emissão cancelada**: devolve milhas pelo CPM do momento da emissão (proposto) ou recalcula? (proposto: devolve quantidade; custo volta pela média — manter simples)
4. **Importação inicial**: formato do CSV/planilha de migração do Notion (definir colunas mínimas com a equipe)
5. **Limites por plano** (nº de clientes/usuários por tenant) — depende do modelo comercial final

---

**FIM DO PRD v1.0**
