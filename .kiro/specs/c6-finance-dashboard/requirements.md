# Documento de Requisitos

## Introdução

Plataforma pessoal de gestão financeira que ingere arquivos CSV exportados do C6 Bank (extrato de conta corrente e fatura de cartão de crédito), processa e normaliza os dados, e os apresenta em um dashboard interativo. O sistema permite visualizar gastos ao longo do tempo por categoria, acompanhar parcelas futuras comprometidas e projetar gastos do mês corrente com base no histórico.

A plataforma é construída como um NX monorepo, executada via Docker Compose para desenvolvimento e deploy em servidor próprio, com arquitetura preparada para migração futura para Kubernetes.

## Glossário

- **Sistema**: A plataforma c6-finance-dashboard como um todo.
- **Parser**: Módulo responsável por ler e interpretar arquivos CSV do C6 Bank.
- **Normalizador**: Módulo responsável por converter registros brutos do CSV em transações padronizadas.
- **Repositório**: Camada de persistência de transações e faturas processadas.
- **Dashboard**: Interface web de visualização de dados financeiros.
- **Transação**: Registro financeiro normalizado, originado do extrato ou da fatura.
- **Extrato**: Arquivo CSV de conta corrente do C6 Bank com separador vírgula.
- **Fatura**: Arquivo CSV de cartão de crédito do C6 Bank com separador ponto-e-vírgula.
- **Parcela**: Subdivisão de uma compra parcelada, representada no formato `N/T` (ex: `5/12`).
- **Compromisso Futuro**: Valor total ainda a ser debitado de parcelas em aberto.
- **Projeção**: Estimativa de gastos do mês corrente calculada com base na média dos meses anteriores.
- **Categoria**: Classificação de gasto atribuída pelo C6 Bank na fatura (ex: Restaurante, Automotivo).
- **Categoria Automática**: Categoria atribuída pelo sistema sem intervenção do usuário — originada diretamente do campo `Categoria` da fatura do C6 Bank ou derivada de uma Regra de Categorização aplicada ao campo `Título` do extrato.
- **Categoria Personalizada**: Categoria criada ou modificada pelo usuário, podendo renomear, agrupar ou substituir categorias automáticas.
- **Regra de Categorização**: Critério configurável que associa padrões do campo `Título` do extrato a uma categoria, aplicado automaticamente durante a normalização.
- **Cartão**: Identificado pelo número final (ex: 7092, 7698).
- **Metadados do Extrato**: Informações presentes no cabeçalho do arquivo CSV de extrato antes da linha de colunas, incluindo tipo do documento, agência, número da conta, data/hora de geração e período coberto.
- **Arquivo de Origem**: Referência ao arquivo CSV importado, associada às transações para fins de rastreabilidade.

---

## Requisitos

### Requisito 1: Upload de Arquivos CSV

**User Story:** Como usuário, quero fazer upload de arquivos CSV exportados do C6 Bank, para que o sistema processe meu histórico financeiro sem necessidade de inserção manual de dados.

#### Critérios de Aceitação

1. THE Sistema SHALL aceitar upload de arquivos no formato CSV com extensão `.csv`.
2. WHEN um arquivo CSV de extrato é enviado, THE Parser SHALL identificar o separador vírgula e as colunas `Data Lançamento`, `Data Contábil`, `Título`, `Descrição`, `Entrada(R$)`, `Saída(R$)`, `Saldo do Dia(R$)`.
3. WHEN um arquivo CSV de fatura é enviado, THE Parser SHALL identificar o separador ponto-e-vírgula e as colunas `Data de Compra`, `Nome no Cartão`, `Final do Cartão`, `Categoria`, `Descrição`, `Parcela`, `Valor (em US$)`, `Cotação (em R$)`, `Valor (em R$)`.
4. IF um arquivo enviado não corresponder ao formato de extrato nem ao formato de fatura do C6 Bank, THEN THE Sistema SHALL rejeitar o arquivo e retornar uma mensagem de erro descritiva indicando qual coluna ou separador está ausente.
5. IF um arquivo CSV contiver linhas de cabeçalho adicionais antes da linha de colunas (como ocorre no extrato do C6 Bank), THEN THE Parser SHALL ignorar as linhas de metadados e iniciar o processamento a partir da linha de cabeçalho das colunas.
6. WHEN um arquivo CSV de extrato é processado com sucesso, THE Parser SHALL extrair e persistir os metadados do cabeçalho: tipo do documento, número da agência, número da conta, data e hora de geração do extrato, data de início do período e data de fim do período.
7. WHEN o Repositório persiste transações originadas de um extrato, THE Repositório SHALL associar cada transação ao identificador do arquivo de origem, permitindo rastrear de qual extrato (agência, conta e período) cada transação foi importada.
8. IF um arquivo CSV de extrato não contiver os metadados esperados no cabeçalho (agência, conta, período), THEN THE Parser SHALL registrar um aviso indicando quais metadados estão ausentes e prosseguir com o processamento das transações.
9. THE Sistema SHALL aceitar múltiplos uploads do mesmo período sem duplicar transações já existentes, identificando duplicatas pela combinação de data, descrição e valor.
10. THE Pretty_Printer SHALL serializar transações normalizadas de volta ao formato CSV original do C6 Bank.
11. FOR ALL arquivos CSV válidos, realizar o ciclo parse → normalizar → serializar → parse SHALL produzir um conjunto de transações equivalente ao original (propriedade de round-trip).

---

### Requisito 2: Normalização de Transações

**User Story:** Como usuário, quero que o sistema unifique os dados de extrato e fatura em um modelo comum, para que eu possa visualizar todas as movimentações em um único lugar.

#### Critérios de Aceitação

1. WHEN o Normalizador processa uma linha do extrato, THE Normalizador SHALL produzir uma Transação com os campos: data de lançamento, data contábil, tipo (`entrada` ou `saída`), título, descrição, valor em R$ e saldo do dia.
2. WHEN o Normalizador processa uma linha da fatura, THE Normalizador SHALL produzir uma Transação com os campos: data de compra, número final do cartão, categoria, descrição, número da parcela atual, total de parcelas, valor em R$, valor em USD (quando aplicável) e cotação (quando aplicável).
3. WHEN uma linha da fatura contém valor em USD maior que zero, THE Normalizador SHALL registrar o valor original em USD, a cotação utilizada e o valor convertido em R$.
4. WHEN uma linha da fatura contém o campo `Parcela` com valor `Única`, THE Normalizador SHALL registrar a transação como parcela 1 de 1.
5. WHEN uma linha da fatura contém o campo `Parcela` no formato `N/T`, THE Normalizador SHALL extrair o número da parcela atual (N) e o total de parcelas (T) como inteiros separados.
6. IF o campo `Parcela` de uma linha da fatura não corresponder ao formato `N/T` nem ao valor `Única`, THEN THE Normalizador SHALL rejeitar a linha e registrar um aviso de parsing com a linha original.
7. THE Normalizador SHALL classificar transações do extrato com título `PGTO FAT CARTAO C6` como pagamento de fatura, excluindo-as dos totais de gastos para evitar dupla contagem.
8. THE Normalizador SHALL classificar transações do extrato com título `C6TAG PEDAGIO` e `C6TAG ESTACIONAMENTO` como categoria `Transporte/Pedágio` e `Transporte/Estacionamento` respectivamente.

---

### Requisito 3: Cálculo de Compromissos Futuros por Parcelas

**User Story:** Como usuário, quero visualizar o total de parcelas futuras comprometidas, para que eu possa planejar meu orçamento considerando gastos já realizados mas ainda não debitados.

#### Critérios de Aceitação

1. WHEN o Sistema processa faturas com parcelas, THE Sistema SHALL calcular o valor total ainda a ser debitado para cada compra parcelada, multiplicando o valor da parcela pelo número de parcelas restantes (total − atual).
2. THE Sistema SHALL apresentar o total de Compromissos Futuros agrupado por mês de vencimento estimado.
3. WHEN o usuário visualiza o mês corrente, THE Dashboard SHALL exibir o valor de Compromissos Futuros separado do total de gastos realizados no mês.
4. THE Sistema SHALL calcular Compromissos Futuros considerando apenas parcelas cujo número atual seja menor que o total (N < T).
5. WHILE o Sistema possui faturas de múltiplos cartões, THE Sistema SHALL calcular Compromissos Futuros por cartão (final 7092 e 7698) e também o total consolidado.

---

### Requisito 4: Visualização de Gastos ao Longo do Tempo

**User Story:** Como usuário, quero visualizar meus gastos em gráficos temporais, para que eu possa identificar tendências e padrões de consumo.

#### Critérios de Aceitação

1. THE Dashboard SHALL exibir um gráfico de barras ou linha com o total de saídas por mês, cobrindo todos os meses com dados disponíveis.
2. THE Dashboard SHALL exibir um gráfico de distribuição de gastos por categoria, baseado nos dados da fatura do C6 Bank.
3. WHEN o usuário seleciona um mês específico, THE Dashboard SHALL exibir a lista de transações daquele mês com data, descrição, categoria e valor.
4. THE Dashboard SHALL permitir filtrar transações por: período (mês/ano), categoria, cartão (final 7092, 7698 ou conta corrente) e tipo (entrada/saída).
5. THE Dashboard SHALL exibir o saldo do dia mais recente disponível no extrato como indicador de saldo atual.
6. WHEN o Dashboard exibe valores em moeda estrangeira, THE Dashboard SHALL apresentar o valor original em USD e o valor convertido em R$ com a cotação utilizada.

---

### Requisito 5: Projeção de Gastos do Mês Corrente

**User Story:** Como usuário, quero ver uma projeção de gastos para o mês atual, para que eu possa antecipar se vou ultrapassar meu padrão histórico de gastos.

#### Critérios de Aceitação

1. WHEN o usuário acessa o Dashboard no mês corrente, THE Sistema SHALL calcular a projeção de gastos totais do mês com base na média dos 3 meses anteriores completos.
2. THE Sistema SHALL exibir a projeção separada por fonte: gastos no cartão de crédito e gastos na conta corrente (excluindo pagamentos de fatura).
3. WHEN o mês corrente possui menos de 3 meses anteriores com dados disponíveis, THE Sistema SHALL calcular a projeção com base nos meses disponíveis e indicar quantos meses foram utilizados no cálculo.
4. THE Dashboard SHALL exibir a projeção como um valor estimado acompanhado do percentual já realizado no mês corrente em relação à projeção.
5. THE Sistema SHALL incluir os Compromissos Futuros de parcelas na projeção do mês de vencimento correspondente.
6. IF o total realizado no mês corrente ultrapassar 90% da projeção antes do último dia do mês, THEN THE Dashboard SHALL exibir um indicador visual de alerta.

---

### Requisito 6: Gestão de Múltiplos Cartões

**User Story:** Como usuário com dois cartões C6 Bank, quero visualizar os dados de cada cartão separadamente e consolidados, para que eu possa entender o uso de cada um.

#### Critérios de Aceitação

1. THE Sistema SHALL identificar e separar transações de fatura pelo campo `Final do Cartão`.
2. THE Dashboard SHALL exibir totais de gastos por cartão (7092 e 7698) e o total consolidado.
3. WHEN o usuário seleciona um cartão específico, THE Dashboard SHALL filtrar todas as visualizações para exibir apenas as transações daquele cartão.
4. THE Sistema SHALL associar corretamente transações de fatura ao cartão correspondente mesmo quando múltiplos cartões aparecem na mesma fatura.

---

### Requisito 7: Infraestrutura e Deploy

**User Story:** Como desenvolvedor, quero que a plataforma seja executada via Docker Compose e organizada como NX monorepo, para que o ambiente de desenvolvimento seja reproduzível e o deploy em servidor próprio seja simples.

#### Critérios de Aceitação

1. THE Sistema SHALL ser organizado como um NX monorepo contendo ao menos os projetos: `api` (backend), `web` (frontend) e `shared` (tipos e utilitários compartilhados).
2. THE Sistema SHALL fornecer um arquivo `docker-compose.yml` que inicialize todos os serviços necessários (api, web, banco de dados) com um único comando.
3. THE Sistema SHALL utilizar variáveis de ambiente para todas as configurações sensíveis, documentadas em um arquivo `.env.example`.
4. WHERE o ambiente for de produção, THE Sistema SHALL suportar deploy via Docker Compose em servidor próprio sem dependência de serviços de nuvem gerenciados.
5. THE Sistema SHALL estruturar os serviços Docker com nomes de rede, volumes e healthchecks que permitam migração futura para manifests Kubernetes sem reescrita de lógica de aplicação.

---

### Requisito 8: Categorização de Gastos

**User Story:** Como usuário, quero que minhas transações sejam categorizadas automaticamente e que eu possa ajustar as categorias manualmente, para que eu possa visualizar meus gastos agrupados de forma significativa para mim.

#### Critérios de Aceitação

1. WHEN o Normalizador processa uma linha da fatura do C6 Bank, THE Normalizador SHALL atribuir a Categoria Automática da transação a partir do campo `Categoria` presente no CSV da fatura.
2. WHEN o Normalizador processa uma linha do extrato, THE Normalizador SHALL aplicar as Regras de Categorização ao campo `Título` para atribuir uma Categoria Automática, seguindo ao menos os padrões: `C6TAG PEDAGIO` → `Transporte/Pedágio`, `C6TAG ESTACIONAMENTO` → `Transporte/Estacionamento`, `PGTO FAT CARTAO` → `Pagamento de Fatura`, `Pix enviado` → `Transferência/Pix`, `Boleto` → `Pagamento/Boleto`, `RECEBIMENTO DE TED` → `Receita/TED`, `JUROS` → `Encargos/Juros`, `IOF` → `Encargos/IOF`, `SEGURO` → `Serviços/Seguro`.
3. WHEN uma transação não corresponder a nenhuma Regra de Categorização, THE Normalizador SHALL atribuir a categoria `Sem Categoria` à transação.
4. THE Sistema SHALL permitir que o usuário crie Categorias Personalizadas com nome definido por ele.
5. THE Sistema SHALL permitir que o usuário renomeie uma Categoria Automática existente, criando uma Categoria Personalizada que substitui o nome original em todas as visualizações.
6. THE Sistema SHALL permitir que o usuário agrupe duas ou mais categorias existentes em uma única Categoria Personalizada (ex: agrupar `Restaurante / Lanchonete / Bar` e `Supermercados / Mercearia / Padarias / Lojas de Conveniência` em `Alimentação`).
7. THE Sistema SHALL permitir que o usuário edite manualmente a categoria de qualquer transação individual, atribuindo uma categoria existente ou criando uma nova no momento da edição.
8. WHEN uma transação possui categoria editada manualmente pelo usuário, THE Sistema SHALL utilizar a categoria manual em todas as visualizações e cálculos, ignorando a Categoria Automática e qualquer Regra de Categorização aplicável.
9. WHEN o usuário altera uma Regra de Categorização existente, THE Sistema SHALL aplicar a regra atualizada apenas a transações que não possuam categoria editada manualmente, preservando todas as categorizações manuais intactas.
10. THE Dashboard SHALL exibir um gráfico de distribuição de gastos agrupado por Categoria Personalizada quando o usuário tiver categorias personalizadas configuradas, utilizando as Categorias Automáticas como fallback para transações não mapeadas.
11. WHEN o usuário visualiza o Dashboard, THE Dashboard SHALL permitir filtrar transações por categoria, exibindo tanto Categorias Automáticas quanto Categorias Personalizadas na lista de filtros.
12. FOR ALL transações, a categoria efetiva exibida no Dashboard SHALL ser determinada pela seguinte precedência: (1) categoria editada manualmente, (2) Categoria Personalizada por agrupamento, (3) Categoria Automática por Regra de Categorização, (4) `Sem Categoria`.
