# 🏠 Gestor de Aluguéis Inteligente
> Sistema simples, moderno e completo para controle de imóveis, cobrança via WhatsApp e emissão de recibos formais em PDF.

Desenvolvido para ser prático, 100% privado e funcionar sem precisar instalar nada!

---

## 🚀 Como usar agora mesmo (no Computador)

1. Vá até a pasta `controle-aluguel`.
2. Dê **dois cliques** no arquivo `index.html`.
3. Pronto! Ele abrirá diretamente no navegador (Chrome, Edge, etc.) pronto para uso.

---

## ✨ Funcionalidades

* 📊 **Painel Mensal Financeiro:** Acompanhe o total esperado, total recebido, pendências e atrasados apenas do mês selecionado, sem misturar faturas antigas.
* 🔔 **Contas em Aberto (Todos os Meses):** Página separada que reúne todas as parcelas pendentes e atrasadas desde o mês de início de cada locação, com filtro rápido e cálculo automático de atraso pela data atual.
* 💬 **Cobrança via WhatsApp com 1 Clique:**
  * O sistema monta automaticamente a mensagem personalizada contendo o nome do inquilino, imóvel, mês de competência, valor total, vencimento e a chave Pix do locador.
  * Botão de **Copiar Texto** ou **Abrir direto no WhatsApp**.
* 🧾 **Recibo Formal em PDF com Valor por Extenso:**
  * Gera um documento formal de quitação no padrão comercial brasileiro.
  * Converte automaticamente o valor numérico para texto por extenso (ex: *R$ 1.600,00 -> um mil e seiscentos reais*).
  * Inclui localidade, data atual, linha de assinatura e discriminação dos valores cobrados (Aluguel, além de **Água** e/ou **Internet** apenas quando aplicável para aquele inquilino).
  * Botão para **Imprimir ou Salvar em PDF** com folha estilizada.
* ⚙️ **Configuração do Locador e Contratos:**
  * Permite cadastrar nome, CPF, cidade, chave Pix, ajustar valores de Água/Internet por mês (ou aplicar reajuste para os próximos meses) e encerrar/pausar um contrato quando o inquilino sair, preservando todo o histórico anterior.
* 📴 **Funciona Offline (PWA):**
  * Depois de abrir o link do GitHub Pages uma vez e instalar na tela inicial, funciona normalmente mesmo sem internet.
* 💾 **Backup & Restauração:**
  * Baixe uma cópia dos dados com um clique (`.json`) para segurança ou para transferir para outro aparelho.

---

## 🌐 Como colocar no GitHub Pages (Para usar no Celular)

Para que ele possa acessar pelo celular de qualquer lugar como um aplicativo:

1. Acesse o [GitHub](https://github.com) e crie um novo repositório (ex: `controle-aluguel`). Deixe-o como **Public** (Público).
2. Clique em **"Upload an existing file"** (ou envie os arquivos via terminal/Git).
3. Arraste todos os arquivos da pasta `controle-aluguel`:
   * `index.html`
   * `style.css`
   * `app.js`
   * `firebase-config.js`
   * `manifest.json`
   * `sw.js`
   * `icon-192.png`
   * `icon-512.png`
   * `README.md`
4. Clique em **"Commit changes"**.
5. No repositório, vá em **Settings** (Configurações) > **Pages** (no menu lateral esquerdo).
6. Em **Branch**, selecione `main` (ou `master`) e clique em **Save**.
7. Em cerca de 1 a 2 minutos, o GitHub vai gerar o link do site (ex: `https://seu-usuario.github.io/controle-aluguel/`).

### 📱 Como ele adiciona como "App" no Celular:
* **No iPhone (Safari):** Abra o link, toque no botão de compartilhar (o quadrado com uma setinha para cima) e escolha **"Adicionar à Tela de Início"**.
* **No Android (Chrome):** Abra o link, toque nos 3 pontinhos no canto superior e escolha **"Adicionar à tela inicial"** ou **"Instalar aplicativo"**.
