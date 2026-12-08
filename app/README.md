# EGX Bulk Builder V14

Ferramenta web local para operar campanhas do **Meta Ads**: monta planilhas de importação em massa, organiza códigos de criativos, edita/valida planilhas exportadas e controla as tarefas do dia — tudo organizado por **projeto**.

Roda 100% no navegador (Chrome ou Edge), sem servidor.

## Como abrir

- **Mais simples:** abra `index.html` no Chrome/Edge.
- **Recomendado** (habilita instalar como app e o modo offline completo): sirva a pasta localmente:

  ```powershell
  python "C:\Users\Douglas\Documents\EGX Workspace\egx-bulk-builder\serve.py"
  ```

  e acesse `http://localhost:8765/egx-bulk-builder/`. O `serve.py` é igual ao `python -m http.server`, mas manda o navegador sempre conferir se há versão nova — sem ele, o navegador pode continuar mostrando uma versão antiga do EGX depois de uma atualização.

Na primeira vez, clique em **Selecionar pasta do Workspace** e escolha a pasta onde os projetos devem ser gravados (ex.: `Documents\EGX Workspace`). Sem pasta, os dados ficam no navegador (IndexedDB).

## Estrutura do código

```
index.html                    página (só HTML; carrega CSS e JS abaixo)
css/
  base.css                    estilos principais
  theme.css, polish.css       tema, cores e acabamentos
  creator-texts.css           editor de textos dos anúncios
  name-suffix.css, tasks.css  sufixo de nome e Tarefas
  launcher.css                central de projetos
  app-shell.css               diálogos, formulários, indicador de salvamento, painel, atalhos
  bulk-editor.css             Editor de planilhas (3 painéis)
  experience.css              barra superior, transições, barra de atalhos, paleta (Ctrl K) e ajuda (?)
js/
  boot/pwa-manifest.js        manifesto PWA e service worker
  config/
    validation-models.js      modelos de validação (ESC BID, ESC CBO, TADS ABO)
  core/
    helpers.js                constantes do Meta Ads (META, HEADERS) e utilidades
    storage.js                EGXStorage (camada única de gravação) + EGXModules
    dialog.js                 EGXDialog (substitui confirm/prompt/alert)
    validation.js             EGXValidation (usado pelo Criador e pelo Editor)
    shell.js                  abas, instalação PWA, papel de parede
    workspace.js              projetos, painel, salvamento, backups, exportações
  modules/
    creator.js                ðŸ“Š Criar campanhas
    extractor.js              ðŸ§¹ Organizar criativos
    bulk-editor/
      model.js                hierarquia campanha → conjunto → anúncio e ações (sem interface)
      ui.js                   🗂️ Editar planilha: árvore, tabela por nível, propriedades
    tasks.js                  ðŸ“ Tarefas do dia
  ui/
    cascade.js, appearance.js animação de abertura e aparência
    motion.js                 indicador das abas, transição entre seções, brilho nos cartões, contagem animada
    shortcuts.js              atalhos de teclado (registro único → barra inferior, paleta e ajuda)
vendor/                       bibliotecas locais (modo offline)
  xlsx.full.min.js            SheetJS 0.20.3
  tailwind.css                Tailwind 3.4.17 compilado
  Inter.woff2                 fonte Inter
tailwind.config.js            usado só para recompilar vendor/tailwind.css
```

### Como os módulos salvam dados

Cada módulo se registra com `EGXModules.register('chave', { exportData, importData, clear })` e avisa mudanças com `EGXModules.changed('chave')`. O `workspace.js` salva automaticamente (com atraso de 0,5 s, para não gravar a cada tecla) usando o `EGXStorage`, que decide se grava **na pasta** ou **no navegador**.

Para levar o app a um servidor no futuro, basta trocar o interior do `storage.js` por chamadas a uma API — os módulos não mudam.

## Onde ficam os dados (pasta do Workspace)

```
Projects/<projeto>/
  project.json                nome, datas, perfil
  data.json                   Criador, Extrator e Tarefas
  bulkEditor.json             planilha aberta no Editor (+ original para comparar e arquivo para manter abas)
  History/activity.json       atividades (até 200)
  Exports/index.json          histórico das planilhas exportadas
  Exports/*.xlsx              cópia de cada planilha exportada
Backups/<projeto>/*.json      backups (automático ao abrir, máx. 1/h; mantém 20)
Templates/estruturas/*.json   templates de campanha do Editor (valem para todos os projetos)
```

`data.json` continua compatível com a V13.10 (as chaves `campaignCreator` e `extractor` são as mesmas). Dados antigos guardados no navegador pela V13 são migrados automaticamente ao abrir o projeto.

## 📈 Relatório (V18 — manual, na estrutura da Meta)

Aba 6 (`Alt 6` / `Ctrl 6` no app instalado). Você digita os números e o EGX monta o texto para o WhatsApp do gestor.

- **Estrutura igual à da Meta:** campanha (📣) e, embaixo dela, os anúncios (↳). Cada anúncio: **Gasto · Vendas · ROAS · IC · Ação**. Cada anúncio é único (LFRAD123, LFRAD123-V2 e -V3 são linhas diferentes).
- **📋 Colar do RedTrack** (`V`, ou `Ctrl V` direto na aba): copie no RedTrack a linha da campanha + as linhas dos anúncios dela (**uma campanha por vez**) e cole. O copy vem sem cabeçalho — cada linha é um nome seguido de 17 valores, nesta ordem: `ROAS ($1.43) · IC · Gasto · Vendas · ? · ROAS% · 7 outras conversões · Receita · Lucro · ROI · EPC`. A 1ª linha é a campanha (totais) e as seguintes são os anúncios. O EGX confere a soma dos anúncios com o total da campanha e avisa se não bater (copy incompleto). Colar de novo a mesma campanha **atualiza** em vez de duplicar. O gasto total usa o da linha da campanha (evita diferença de centavos do arredondamento por anúncio).
- **Moeda:** dólar (`$7.61`, como no RedTrack) por padrão; detectada ao colar (`R$` → real) e trocável em 🎯 Metas.
- **Digitação rápida:** `Tab` passa de campo; `Enter` vai para o próximo anúncio (cria a linha no último); `N` nova campanha; nomes de campanha e anúncio se completam com os já usados no projeto.
- **⟳ Repetir estrutura** (`R`): traz as campanhas e anúncios do último relatório salvo, com os números em branco.
- **Totais:** Gasto total, **ROAS geral ponderado pelo gasto** (Σ gasto×ROAS ÷ Σ gasto) e IC total — no topo e em cada campanha.
- **Meta de ROAS 1,9** (🎯 Metas): 🟢 ≥ 1,9 → sugere ▲ Escalar · 🟡 a partir de 1,5 → = Manter · 🔴 abaixo → ⏸ Pausar. A ação pode ser trocada em cada anúncio.
- **Texto — estilo Simples** (padrão, o formato do gestor):

  ```
  04_12_26_BM221_CA01_TADS_ABO#1_LINFLORA_BR_DR

  LFRAD1019 - Vendas = 1 - ROAS = 8.4 - IC = 2 - Gasto = $7.61
  ```
  Tudo no padrão "nome = valor" (ROAS com ponto); campo em branco não aparece. Opções: resumo geral, gasto de cada anúncio, totais da campanha, ação de cada anúncio, esconder anúncios sem gasto, comparar com o anterior, ações do dia (Tarefas). Estilo **Detalhado** com emojis e cores também disponível.
- 📋 Copiar (`C` ou `Ctrl Enter`), 🟢 Abrir no WhatsApp (`W`), 💾 Salvar no histórico (`S`, em `Projects/<projeto>/report.json`), 🧹 Limpar (`X`).

## Criador de campanhas — layout V16

Organizado pelo que muda com mais frequência:

- **Barra da campanha** (topo, fixa): modo Catálogo/Imagem, nome (📅 data de hoje, 🏗️ montador em janelinha), tipo **CBO / ABO / BID** em botões, orçamento (mostra se é "na campanha" ou "em cada conjunto") e limite de lance, etapas. Ao rolar, fica compacta numa linha só.
- **Criativos** (centro): colar a lista (prefixos numa linha, resumo ao vivo, Processar dentro do cartão) e conferência (tabela cresce com a lista; ações raras no menu ⋯; barra de ações fixa no rodapé).
- **Oferta** (direita): preset, Público, Destino e Conta Meta. Seções completas começam recolhidas mostrando só o resumo; abrem sozinhas quando falta algo.
- Estilo em `css/creator-v2.css`; comportamento da barra/coluna em `js/modules/creator-sidebar.js`.

## Criador de campanhas (V15)

- **Resumo ao vivo** ao colar a lista: quantos anúncios, gêneros, repetidos, gênero duplo, já usados e prefixos ignorados; sem prefixo, sugere os encontrados ("Usar LFRAD").
- Cada **linha** é lida separadamente: uma linha de prefixo ignorado não mistura mais o gênero na linha de cima (continuações como "FEMININO" na linha de baixo seguem valendo).
- **Pendências clicáveis** na conferência (levam ao campo ou à linha) e **🧹 Remover repetidos** com Desfazer (`R`).
- **🌳 Como vai ficar no Meta:** prévia campanha → conjuntos → anúncios.
- **Presets por oferta** guardam também os prefixos; o Criador **sugere o preset** quando o nome da campanha ou o produto combina.
- **⧉ Variações** (`V`): gera a mesma campanha como CBO, ABO e/ou BID (`…_CBO#1_` → `…_ABO#1_`) numa planilha só, para revisar no Editor ou baixar.
- **Catálogo e Product Set ID não vão na planilha.** Testado na Meta: com eles preenchidos, o anúncio importa com a "Fonte dos anúncios" (mídia do catálogo) travada e sem catálogo selecionado. Sem eles, catálogo e conjunto de produtos são escolhidos normalmente no editor da Meta. Página (`o:`), Instagram (`x:`), Pixel (`tp:`) e beneficiário continuam no Criador — esses a Meta lê corretamente.
- **Offline:** `sw.js` guarda uma cópia do app (rede primeiro, sempre a versão mais nova).

## Editor de planilhas

Layout em 3 painéis: **árvore** (campanha → conjunto → anúncio) · **tabela do nível** (Campanhas / Conjuntos / Anúncios) · **propriedades** do item focado.

- **Renomear:** duplo clique (árvore ou tabela), `F2`, ou em lote — prefixo/sufixo, localizar e substituir, trocar a data `dd_mm_aa` ou modelo de nome (`{nome}`, `{n}`, `{data}`, `{campanha}`, `{conjunto}`). Renomear campanha/conjunto atualiza todas as linhas do grupo; nomes repetidos são bloqueados.
- **Duplicar** qualquer nível, N cópias, no mesmo lugar ou em outras campanhas/conjuntos; próximo `#n` livre ou `_COPIA`; cópias saem sem IDs/datas e podem nascer pausadas.
- **Mover** anúncio → conjunto e conjunto → campanha (arrastando na árvore ou pelo botão).
- **Ativar/Pausar** (pausar propaga para dentro), **orçamento** por % / valor / dividir total, **ABO ↔ CBO**, **dividir conjunto por gênero**, **público** (gênero, idade, países), **textos** (com os modelos do Criador), **link/UTM**, **adicionar anúncios** (lista do Extrator), **templates de estrutura**.
- **Validação ao vivo** (🔴/🟡 na árvore e na tabela; modelo automático pelo nome), **alterações em relação ao original** com o antes → depois de cada campo, e **exportar** tudo / só o que mudou / só a seleção.
- Abrir planilhas do **histórico de exportações** do projeto sem baixar.
- **Tipo de orçamento (CBO / ABO / BID):** detectado pela planilha e comparado com o nome. CBO = orçamento só na campanha; ABO = orçamento e estratégia só nos conjuntos; BID = orçamento na campanha + estratégia "Limite de lance (Bid cap)" marcada automaticamente e limite de lance (Bid Amount) por conjunto (🎯 Limite de lance para vários de uma vez). O Editor não deixa preencher orçamento/lance no nível errado e acusa "orçamento misto" (erro que a Meta recusa na importação) com botão **Corrigir**.
- **Um tipo de orçamento por nível:** diário (Daily Budget) **ou** total (Lifetime Budget). Preencher um limpa o outro; os dois juntos são acusados como erro (a Meta recusa: "Somente um tipo de orçamento pode ser usado para cada campanha"). Orçamento diário acima de R$ 10.000 gera aviso.
- **Nome do arquivo exportado** = nome atual da campanha + `_bulk` (editável no diálogo de exportação); `_alterados` / `_selecao` só quando exporta parte.
- Termos da Meta traduzidos no formato "Português (English)", ex.: *Limite de lance (Bid Amount)* — dicionário em `js/config/meta-labels.js`. Os valores gravados na planilha continuam em inglês.
- Atalhos: `Ctrl Z` / `Ctrl Y`, `Ctrl D` duplicar, `F2` renomear, `Del` excluir, `Esc` limpar seleção, `Ctrl A` selecionar tudo.

## Atalhos

A **barra no rodapé** mostra os atalhos da seção (e da etapa) em que você está — muda sozinha ao trocar de aba, ao passar do Passo 1 para o Passo 2 do Criador, ao abrir uma planilha ou ao selecionar itens no Editor. Cada atalho da barra também é clicável. `Ctrl /` oculta/mostra a barra. Atalhos de uma letra só valem com o cursor fora de campos de texto.

| Onde | Atalho | Ação |
|---|---|---|
| Qualquer seção | `Alt 1…5` (ou `Ctrl 1…5`) | Ir para a seção (segure `Alt` para ver os números) |
| | `Ctrl ←` / `Ctrl →` | Seção anterior / próxima |
| | `Alt 0` | Central de projetos |
| | `Ctrl K` | Paleta de comandos (buscar e executar qualquer ação) |
| | `Ctrl S` | Salvar o projeto agora |
| | `?` | Folha com todos os atalhos |
| Central de projetos | `N` · `1…9` · `E` · `W` | Novo projeto · abrir projeto · entrar sem projeto · pasta do workspace |
| Visão geral | `/` · `N` · `R` · `B` | Buscar · nova tarefa · atualizar · backup |
| Criar campanhas (entrada) | `Ctrl Enter` · `/` · `P` · `B` · `M` | Processar · colar lista · prefixos · construtor de nome · Catálogo⇄Imagem |
| Criar campanhas (conferência) | `Ctrl E` · `/` · `A` · `T` · `Ctrl Z` · `O` · `⌫` | Exportar · filtrar · adicionar anúncio · textos · desfazer · ordenar · voltar |
| Organizar criativos | `Ctrl Enter` · `/` · `C` · `Ctrl Shift Enter` · `D` · `X` | Extrair · colar · copiar · enviar ao Criador · detectar prefixos · limpar |
| Editar planilha | `Ctrl O` · `H` · `T` | Abrir arquivo · histórico · template (sem planilha) |
| | `1` `2` `3` · `/` · `F` · `P` · `C` · `Ctrl E` | Nível · buscar · filtrar árvore · problemas · alterações · exportar |
| Tarefas | `N` · `←` `→` · `H` · `U` · `L` | Nova tarefa · trocar dia · hoje · urgente · levar pendentes |

**App instalado × navegador:** no EGX instalado como aplicativo, troque de seção com `Ctrl 1…5` (lá o Windows usa o Alt para o menu da janela). No navegador, use `Alt 1…5` (lá o Ctrl+número troca a aba do Chrome). A barra de atalhos mostra automaticamente a combinação certa. Trocar de seção também funciona com o **Alt direito (AltGr)** e no estilo Office: toque e solte `Alt`, depois aperte `0`–`5` (os números piscam nas abas por 3 s). No Criador, `Ctrl Shift E` abre a planilha gerada no Editor sem baixar e `Alt P` leva ao próximo campo obrigatório pendente.

**Página inicial:** a imagem padrão fica em `assets/home-wallpaper.jpg`. Em 🎨 Temas → "Página inicial" dá para escolher Imagem EGX, uma imagem própria (salva no navegador) ou nenhuma, e ajustar o escurecimento.

**Cache:** os CSS/JS são carregados com `?v=…` no `index.html`. Ao alterar algum arquivo, aumente esse número para o navegador não usar a versão antiga.

Os atalhos ficam num único registro em `js/ui/shortcuts.js` (`SHORTCUTS`): a barra, a paleta e a folha de ajuda são geradas dele.

## Recompilar o Tailwind (só se adicionar classes novas)

```powershell
"@tailwind base;`n@tailwind components;`n@tailwind utilities;" | Out-File -Encoding utf8 $env:TEMP\tw.css
npx tailwindcss@3.4.17 -c tailwind.config.js -i $env:TEMP\tw.css -o vendor/tailwind.css --minify
```

## Novidades da V14

- Código separado em arquivos por responsabilidade (antes: 1 HTML de 320 KB).
- Editor em lote e Tarefas agora são salvos **por projeto** (antes o Editor se perdia e as Tarefas eram globais). Tarefas antigas podem ser importadas para o projeto pela própria aba.
- Backups automáticos e manuais, com restauração pelo painel.
- Toda planilha exportada fica registrada (e copiada em `Exports/` com pasta vinculada).
- Criador valida a planilha antes de exportar (modelo detectado pelo nome da campanha) e permite **Abrir no Editor** sem baixar e reimportar.
- Aviso de **criativo já usado** em exportações anteriores do projeto e botão **Próx.** para o número livre da campanha (`ABO#n`).
- Presets do Criador por projeto (além dos gerais).
- Extrator → **Enviar para o Criador** com 1 clique.
- Validação corrigida para campanhas de imagem (não acusa mais formato/posicionamento/CTA).
- Painel com tarefas do dia, exportações, backups e busca; indicador de salvamento; diálogos próprios no lugar de `confirm/prompt`; atalhos de teclado.
- Modo offline real (bibliotecas e fonte em `vendor/`).
