# 🏠 Gestor de Aluguéis Inteligente
> Sistema simples, moderno e completo para controle de imóveis, cobrança via WhatsApp e emissão de recibos formais em PDF.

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
