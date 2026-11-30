/**
 * CONTROLE DE ALUGUEL INTELIGENTE
 * Sistema de gestão de aluguéis, cobranças e recibos
 */

// Chaves do LocalStorage
const STORAGE_KEYS = {
  LANDLORD: 'aluguel_landlord_profile',
  PROPERTIES: 'aluguel_properties',
  PAYMENTS: 'aluguel_payments'
};

// Estado da Aplicação
let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth() + 1; // 1-12
let properties = [];
let payments = {};
let landlord = {};

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupEventListeners();
  populateMonthSelector();
  renderDashboard();
  renderProperties();
  renderLandlordForm();
});

// Carregar dados do LocalStorage
function loadData() {
  const savedLandlord = localStorage.getItem(STORAGE_KEYS.LANDLORD);
  landlord = savedLandlord ? JSON.parse(savedLandlord) : {
    name: 'Nome do Locador',
    cpf: '',
    phone: '',
    pixType: 'Chave Aleatória',
    pixKey: '',
    city: 'São Paulo - SP',
    customMessage: 'Olá {inquilino}! Passando para lembrar do aluguel de {mes_ano} referente ao imóvel {imovel}. Valor: {valor}. Vencimento: dia {vencimento}. Chave Pix: {chave_pix} ({titular}). Muito obrigado!'
  };

  const savedProps = localStorage.getItem(STORAGE_KEYS.PROPERTIES);
  properties = savedProps ? JSON.parse(savedProps) : [];

  const savedPayments = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
  payments = savedPayments ? JSON.parse(savedPayments) : {};

  // Se não houver imóveis cadastrados, carrega exemplo para facilitar
  if (properties.length === 0) {
    loadSampleData();
  }
}

// Salvar no LocalStorage
function saveData() {
  localStorage.setItem(STORAGE_KEYS.LANDLORD, JSON.stringify(landlord));
  localStorage.setItem(STORAGE_KEYS.PROPERTIES, JSON.stringify(properties));
  localStorage.setItem(STORAGE_KEYS.PAYMENTS, JSON.stringify(payments));
}

// Carregar Dados de Exemplo
function loadSampleData() {
  properties = [
    {
      id: 'prop-1',
      propertyName: 'Apartamento 302 - Centro',
      tenantName: 'Carlos Eduardo Silva',
      tenantPhone: '11987654321',
      tenantCpf: '123.456.789-00',
      rentAmount: 1600.00,
      condoAmount: 350.00,
      iptuAmount: 85.00,
      dueDay: 10,
      notes: 'Contrato com caução'
    },
    {
      id: 'prop-2',
      propertyName: 'Casa 02 - Jardim das Flores',
      tenantName: 'Mariana Souza Lima',
      tenantPhone: '11977778888',
      tenantCpf: '987.654.321-11',
      rentAmount: 1350.00,
      condoAmount: 0,
      iptuAmount: 60.00,
      dueDay: 15,
      notes: 'IPTU incluso no boleto'
    }
  ];
  saveData();
}

// Configurar Seletor de Meses
function populateMonthSelector() {
  const monthSelect = document.getElementById('selectedMonth');
  const yearSelect = document.getElementById('selectedYear');
  if (!monthSelect || !yearSelect) return;

  const months = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];

  monthSelect.innerHTML = months.map((m, idx) => 
    `<option value="${idx + 1}" ${idx + 1 === currentMonth ? 'selected' : ''}>${m}</option>`
  ).join('');

  const currentYearNow = new Date().getFullYear();
  let yearsHtml = '';
  for (let y = currentYearNow - 2; y <= currentYearNow + 2; y++) {
    yearsHtml += `<option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>`;
  }
  yearSelect.innerHTML = yearsHtml;

  monthSelect.addEventListener('change', (e) => {
    currentMonth = parseInt(e.target.value);
    renderDashboard();
  });

  yearSelect.addEventListener('change', (e) => {
    currentYear = parseInt(e.target.value);
    renderDashboard();
  });
}

// Navegação de Abas
function setupEventListeners() {
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.nav-tab-btn').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.section-panel').forEach(p => p.classList.remove('active'));

      btn.classList.add('active');
      const target = btn.getAttribute('data-target');
      document.getElementById(target).classList.add('active');
    });
  });

  // Salvar perfil do Locador
  const landlordForm = document.getElementById('landlordProfileForm');
  if (landlordForm) {
    landlordForm.addEventListener('submit', (e) => {
      e.preventDefault();
      landlord.name = document.getElementById('landlordName').value.trim();
      landlord.cpf = document.getElementById('landlordCpf').value.trim();
      landlord.phone = document.getElementById('landlordPhone').value.trim();
      landlord.pixType = document.getElementById('landlordPixType').value;
      landlord.pixKey = document.getElementById('landlordPixKey').value.trim();
      landlord.city = document.getElementById('landlordCity').value.trim();
      landlord.customMessage = document.getElementById('landlordCustomMsg').value.trim();
      
      saveData();
      showToast('Perfil do locador atualizado com sucesso!');
    });
  }

  // Modal Novo/Editar Imóvel
  const propertyForm = document.getElementById('propertyForm');
  if (propertyForm) {
    propertyForm.addEventListener('submit', handleSaveProperty);
  }
}

// Renderizar Estatísticas e Tabela do Mês
function renderDashboard() {
  const tableBody = document.getElementById('monthlyRentsTableBody');
  const emptyState = document.getElementById('dashboardEmptyState');
  if (!tableBody) return;

  const today = new Date();
  const isCurrentMonthYear = (today.getFullYear() === currentYear && (today.getMonth() + 1) === currentMonth);
  const currentDay = today.getDate();

  let totalExpected = 0;
  let totalReceived = 0;
  let totalPending = 0;
  let totalLate = 0;

  if (properties.length === 0) {
    tableBody.innerHTML = '';
    emptyState.style.display = 'block';
    updateStats(0, 0, 0, 0);
    return;
  }

  emptyState.style.display = 'none';

  const rows = properties.map(prop => {
    const totalAmount = (Number(prop.rentAmount) || 0) + (Number(prop.condoAmount) || 0) + (Number(prop.iptuAmount) || 0);
    totalExpected += totalAmount;

    const paymentKey = `${prop.id}_${currentYear}_${currentMonth}`;
    const paymentRecord = payments[paymentKey];
    const isPaid = paymentRecord && paymentRecord.status === 'paid';

    let status = 'pending';
    let statusBadge = '<span class="badge badge-pending">Pendente</span>';

    if (isPaid) {
      status = 'paid';
      statusBadge = '<span class="badge badge-paid">Pago</span>';
      totalReceived += totalAmount;
    } else {
      if (isCurrentMonthYear && currentDay > prop.dueDay) {
        status = 'late';
        statusBadge = '<span class="badge badge-late">Atrasado</span>';
        totalLate += totalAmount;
      } else if (!isCurrentMonthYear && (currentYear < today.getFullYear() || (currentYear === today.getFullYear() && currentMonth < (today.getMonth() + 1)))) {
        status = 'late';
        statusBadge = '<span class="badge badge-late">Atrasado</span>';
        totalLate += totalAmount;
      } else {
        totalPending += totalAmount;
      }
    }

    const formattedTotal = formatCurrency(totalAmount);

    return `
      <tr>
        <td>
          <div style="font-weight: 700; color: var(--text-main);">${escapeHtml(prop.propertyName)}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(prop.notes || '')}</div>
        </td>
        <td>
          <div style="font-weight: 600;">${escapeHtml(prop.tenantName)}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted);">${prop.tenantPhone ? formatPhone(prop.tenantPhone) : 'Sem telefone'}</div>
        </td>
        <td><strong>Dia ${prop.dueDay}</strong></td>
        <td><strong>${formattedTotal}</strong></td>
        <td>${statusBadge}</td>
        <td>
          <div class="action-group">
            ${isPaid 
              ? `<button class="btn btn-secondary btn-sm" onclick="togglePaymentStatus('${prop.id}', false)" title="Desfazer pagamento">↩ Desfazer</button>`
              : `<button class="btn btn-success btn-sm" onclick="togglePaymentStatus('${prop.id}', true)" title="Marcar como pago">✓ Pagar</button>`
            }
            <button class="btn btn-whatsapp btn-sm" onclick="openBillingModal('${prop.id}')" title="Gerar cobrança WhatsApp">
              💬 Cobrar
            </button>
            <button class="btn btn-primary btn-sm" onclick="openReceiptModal('${prop.id}')" title="Gerar recibo em PDF">
              🧾 Recibo
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');

  tableBody.innerHTML = rows;
  updateStats(totalExpected, totalReceived, totalPending, totalLate);
}

// Atualizar Cards de Estatísticas
function updateStats(expected, received, pending, late) {
  document.getElementById('statTotalExpected').textContent = formatCurrency(expected);
  document.getElementById('statTotalReceived').textContent = formatCurrency(received);
  document.getElementById('statTotalPending').textContent = formatCurrency(pending);
  document.getElementById('statTotalLate').textContent = formatCurrency(late);
}

// Alternar status de pagamento
function togglePaymentStatus(propId, markAsPaid) {
  const paymentKey = `${propId}_${currentYear}_${currentMonth}`;
  if (markAsPaid) {
    payments[paymentKey] = {
      status: 'paid',
      paidDate: new Date().toISOString()
    };
    showToast('Pagamento registrado com sucesso!');
  } else {
    delete payments[paymentKey];
    showToast('Pagamento desfeito.');
  }
  saveData();
  renderDashboard();
}

// Renderizar Imóveis Cadastrados
function renderProperties() {
  const listContainer = document.getElementById('propertiesList');
  if (!listContainer) return;

  if (properties.length === 0) {
    listContainer.innerHTML = `
      <div class="empty-state">
        <p>Nenhum imóvel cadastrado ainda.</p>
        <button class="btn btn-primary" onclick="openPropertyModal()" style="margin-top: 1rem;">+ Cadastrar Primeiro Imóvel</button>
      </div>
    `;
    return;
  }

  listContainer.innerHTML = `
    <div class="table-wrapper">
      <table class="data-table">
        <thead>
          <tr>
            <th>Imóvel</th>
            <th>Inquilino / CPF</th>
            <th>Telefone</th>
            <th>Vencimento</th>
            <th>Aluguel Base</th>
            <th>Cond./IPTU</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${properties.map(p => `
            <tr>
              <td><strong>${escapeHtml(p.propertyName)}</strong></td>
              <td>
                <div>${escapeHtml(p.tenantName)}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(p.tenantCpf || 'Sem CPF')}</div>
              </td>
              <td>${p.tenantPhone ? formatPhone(p.tenantPhone) : '-'}</td>
              <td>Dia ${p.dueDay}</td>
              <td>${formatCurrency(p.rentAmount)}</td>
              <td>${formatCurrency((Number(p.condoAmount)||0) + (Number(p.iptuAmount)||0))}</td>
              <td>
                <div class="action-group">
                  <button class="btn btn-secondary btn-sm" onclick="editProperty('${p.id}')">✏️ Editar</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteProperty('${p.id}')">🗑️ Excluir</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

// Modal de Propriedade
function openPropertyModal(id = null) {
  const modal = document.getElementById('propertyModal');
  const title = document.getElementById('propertyModalTitle');
  const form = document.getElementById('propertyForm');

  form.reset();
  document.getElementById('propertyId').value = '';

  if (id) {
    title.textContent = 'Editar Imóvel';
    const prop = properties.find(p => p.id === id);
    if (prop) {
      document.getElementById('propertyId').value = prop.id;
      document.getElementById('propName').value = prop.propertyName;
      document.getElementById('tenantName').value = prop.tenantName;
      document.getElementById('tenantPhone').value = prop.tenantPhone || '';
      document.getElementById('tenantCpf').value = prop.tenantCpf || '';
      document.getElementById('rentAmount').value = prop.rentAmount;
      document.getElementById('condoAmount').value = prop.condoAmount || 0;
      document.getElementById('iptuAmount').value = prop.iptuAmount || 0;
      document.getElementById('dueDay').value = prop.dueDay;
      document.getElementById('propNotes').value = prop.notes || '';
    }
  } else {
    title.textContent = 'Novo Imóvel & Inquilino';
  }

  modal.classList.add('open');
}

function handleSaveProperty(e) {
  e.preventDefault();
  const id = document.getElementById('propertyId').value;
  const propData = {
    id: id || 'prop-' + Date.now(),
    propertyName: document.getElementById('propName').value.trim(),
    tenantName: document.getElementById('tenantName').value.trim(),
    tenantPhone: document.getElementById('tenantPhone').value.replace(/\D/g, ''),
    tenantCpf: document.getElementById('tenantCpf').value.trim(),
    rentAmount: parseFloat(document.getElementById('rentAmount').value) || 0,
    condoAmount: parseFloat(document.getElementById('condoAmount').value) || 0,
    iptuAmount: parseFloat(document.getElementById('iptuAmount').value) || 0,
    dueDay: parseInt(document.getElementById('dueDay').value) || 1,
    notes: document.getElementById('propNotes').value.trim()
  };

  if (id) {
    const idx = properties.findIndex(p => p.id === id);
    if (idx !== -1) properties[idx] = propData;
    showToast('Imóvel atualizado com sucesso!');
  } else {
    properties.push(propData);
    showToast('Imóvel cadastrado com sucesso!');
  }

  saveData();
  closeModal('propertyModal');
  renderProperties();
  renderDashboard();
}

function editProperty(id) {
  openPropertyModal(id);
}

function deleteProperty(id) {
  if (confirm('Tem certeza que deseja excluir este imóvel? Todos os registros serão mantidos no histórico.')) {
    properties = properties.filter(p => p.id !== id);
    saveData();
    renderProperties();
    renderDashboard();
    showToast('Imóvel removido.');
  }
}

// Preencher formulário de configuração do locador
function renderLandlordForm() {
  document.getElementById('landlordName').value = landlord.name || '';
  document.getElementById('landlordCpf').value = landlord.cpf || '';
  document.getElementById('landlordPhone').value = landlord.phone || '';
  document.getElementById('landlordPixType').value = landlord.pixType || 'Chave Aleatória';
  document.getElementById('landlordPixKey').value = landlord.pixKey || '';
  document.getElementById('landlordCity').value = landlord.city || 'São Paulo - SP';
  document.getElementById('landlordCustomMsg').value = landlord.customMessage || '';
}

// MODAL DE COBRANÇA (WhatsApp)
let activeBillingProp = null;

function openBillingModal(propId) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;
  activeBillingProp = prop;

  const totalAmount = (Number(prop.rentAmount) || 0) + (Number(prop.condoAmount) || 0) + (Number(prop.iptuAmount) || 0);
  const monthName = getMonthName(currentMonth);
  const mesAno = `${monthName}/${currentYear}`;
  const dataVencimento = `${String(prop.dueDay).padStart(2, '0')}/${String(currentMonth).padStart(2, '0')}/${currentYear}`;

  let msg = landlord.customMessage || 'Olá {inquilino}! Passando para lembrar do aluguel de {mes_ano} referente ao imóvel {imovel}. Valor: {valor}. Vencimento: {vencimento}. Chave Pix: {chave_pix} ({titular}).';

  msg = msg.replace(/{inquilino}/g, prop.tenantName)
           .replace(/{mes_ano}/g, mesAno)
           .replace(/{imovel}/g, prop.propertyName)
           .replace(/{valor}/g, formatCurrency(totalAmount))
           .replace(/{vencimento}/g, dataVencimento)
           .replace(/{chave_pix}/g, landlord.pixKey ? `${landlord.pixKey} (${landlord.pixType})` : 'A combinar')
           .replace(/{titular}/g, landlord.name || '');

  document.getElementById('whatsappPreviewText').textContent = msg;
  document.getElementById('billingModal').classList.add('open');
}

function sendWhatsAppMessage() {
  if (!activeBillingProp) return;
  const text = document.getElementById('whatsappPreviewText').textContent;
  const cleanPhone = (activeBillingProp.tenantPhone || '').replace(/\D/g, '');

  let url = `https://wa.me/`;
  if (cleanPhone) {
    const fullPhone = cleanPhone.startsWith('55') ? cleanPhone : '55' + cleanPhone;
    url += `${fullPhone}?text=${encodeURIComponent(text)}`;
  } else {
    url += `?text=${encodeURIComponent(text)}`;
  }

  window.open(url, '_blank');
}

function copyBillingMessage() {
  const text = document.getElementById('whatsappPreviewText').textContent;
  navigator.clipboard.writeText(text).then(() => {
    showToast('Mensagem de cobrança copiada para a área de transferência!');
  }).catch(() => {
    showToast('Falha ao copiar. Selecione o texto e use Ctrl+C.');
  });
}

// MODAL DE RECIBO FORMAL EM PDF
function openReceiptModal(propId) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const totalAmount = (Number(prop.rentAmount) || 0) + (Number(prop.condoAmount) || 0) + (Number(prop.iptuAmount) || 0);
  const monthName = getMonthName(currentMonth);
  const extenso = valorPorExtenso(totalAmount);
  const receiptNum = `${currentYear}${String(currentMonth).padStart(2, '0')}-${prop.dueDay}`;

  const today = new Date();
  const dayStr = String(today.getDate()).padStart(2, '0');
  const todayMonthName = getMonthName(today.getMonth() + 1);
  const dateFormatted = `${landlord.city || 'Cidade'}, ${dayStr} de ${todayMonthName} de ${today.getFullYear()}`;

  const receiptPaper = document.getElementById('receiptPaperContent');
  receiptPaper.innerHTML = `
    <div class="receipt-header">
      <div>
        <div class="receipt-title">Recibo de Aluguel</div>
        <div class="receipt-number">Nº do Documento: <strong>#${receiptNum}</strong></div>
      </div>
      <div class="receipt-value-box">
        ${formatCurrency(totalAmount)}
      </div>
    </div>

    <div class="receipt-body">
      Recebi(emos) de <b>${escapeHtml(prop.tenantName)}</b>${prop.tenantCpf ? `, CPF nº <b>${escapeHtml(prop.tenantCpf)}</b>` : ''},
      a quantia supra de <b>${formatCurrency(totalAmount)} (${extenso})</b>, 
      referente ao aluguel do imóvel situado à <b>${escapeHtml(prop.propertyName)}</b>, 
      correspondente ao mês de competência de <b>${monthName} de ${currentYear}</b>.
      <br><br>
      Pelo que firmo(amos) o presente recibo para que surta seus efeitos jurídicos, dando plena, rasa e irrevogável quitação de referida quantia.
    </div>

    <table class="receipt-details-table">
      <tr>
        <td>Aluguel Base</td>
        <td>${formatCurrency(prop.rentAmount)}</td>
      </tr>
      ${prop.condoAmount > 0 ? `
        <tr>
          <td>Taxa Condominial</td>
          <td>${formatCurrency(prop.condoAmount)}</td>
        </tr>
      ` : ''}
      ${prop.iptuAmount > 0 ? `
        <tr>
          <td>IPTU / Outras taxas</td>
          <td>${formatCurrency(prop.iptuAmount)}</td>
        </tr>
      ` : ''}
      <tr style="font-weight: 700; border-top: 1px solid #000;">
        <td>TOTAL PAGO</td>
        <td>${formatCurrency(totalAmount)}</td>
      </tr>
    </table>

    <div class="receipt-footer">
      <div class="receipt-date">${dateFormatted}</div>
      <div class="signature-line">
        ${escapeHtml(landlord.name || 'Nome do Locador')}<br>
        <span style="font-size: 0.8rem; font-weight: normal; color: #475569;">
          ${landlord.cpf ? `CPF: ${escapeHtml(landlord.cpf)}` : 'Locador'}
        </span>
      </div>
    </div>
  `;

  document.getElementById('receiptModal').classList.add('open');
}

function printReceipt() {
  window.print();
}

// Fechar Modais
function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('open');
}

// Backup & Restauração
function exportBackup() {
  const backupData = {
    version: '1.0',
    date: new Date().toISOString(),
    landlord,
    properties,
    payments
  };

  const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(backupData, null, 2));
  const downloadAnchor = document.createElement('a');
  downloadAnchor.setAttribute("href", dataStr);
  downloadAnchor.setAttribute("download", `backup_aluguel_${new Date().toISOString().slice(0,10)}.json`);
  document.body.appendChild(downloadAnchor);
  downloadAnchor.click();
  downloadAnchor.remove();

  showToast('Backup baixado com sucesso!');
}

function importBackup(event) {
  const file = event.target.files[0];
  if (!file) return;

  const reader = new FileReader();
  reader.onload = function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (data.properties && Array.isArray(data.properties)) {
        properties = data.properties;
        if (data.landlord) landlord = data.landlord;
        if (data.payments) payments = data.payments;

        saveData();
        renderDashboard();
        renderProperties();
        renderLandlordForm();
        showToast('Backup restaurado com sucesso!');
      } else {
        alert('Arquivo de backup inválido.');
      }
    } catch (err) {
      alert('Erro ao processar arquivo de backup.');
    }
  };
  reader.readAsText(file);
}

// Utilitários de Formatação
function formatCurrency(val) {
  return Number(val || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatPhone(phone) {
  const clean = (phone || '').replace(/\D/g, '');
  if (clean.length === 11) {
    return clean.replace(/(\d{2})(\d{5})(\d{4})/, '($1) $2-$3');
  } else if (clean.length === 10) {
    return clean.replace(/(\d{2})(\d{4})(\d{4})/, '($1) $2-$3');
  }
  return phone;
}

function getMonthName(monthNumber) {
  const months = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  return months[monthNumber - 1] || '';
}

function escapeHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function showToast(msg) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.style.display = 'flex';
  setTimeout(() => {
    toast.style.display = 'none';
  }, 3000);
}

// Conversor de Números para Reais por Extenso (Português do Brasil)
function valorPorExtenso(valor) {
  const v = Math.round(valor * 100) / 100;
  const inteiros = Math.floor(v);
  const centavos = Math.round((v - inteiros) * 100);

  let parteInteira = numeroPorExtenso(inteiros);
  if (inteiros === 1) parteInteira += ' real';
  else if (inteiros > 1) parteInteira += ' reais';

  let parteCentavos = '';
  if (centavos > 0) {
    parteCentavos = numeroPorExtenso(centavos);
    if (centavos === 1) parteCentavos += ' centavo';
    else parteCentavos += ' centavos';
  }

  if (inteiros > 0 && centavos > 0) return `${parteInteira} e ${parteCentavos}`;
  if (inteiros > 0) return parteInteira;
  if (centavos > 0) return parteCentavos;
  return 'zero reais';
}

function numeroPorExtenso(n) {
  if (n === 0) return 'zero';

  const unidades = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove'];
  const especiais = ['dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const dezenas = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const centenas = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];

  if (n === 100) return 'cem';

  if (n < 10) return unidades[n];
  if (n >= 10 && n < 20) return especiais[n - 10];
  if (n >= 20 && n < 100) {
    const d = Math.floor(n / 10);
    const u = n % 10;
    return u === 0 ? dezenas[d] : `${dezenas[d]} e ${unidades[u]}`;
  }
  if (n >= 100 && n < 1000) {
    const c = Math.floor(n / 100);
    const resto = n % 100;
    return resto === 0 ? centenas[c] : `${centenas[c]} e ${numeroPorExtenso(resto)}`;
  }
  if (n >= 1000 && n < 1000000) {
    const mil = Math.floor(n / 1000);
    const resto = n % 1000;
    const prefixo = mil === 1 ? 'mil' : `${numeroPorExtenso(mil)} mil`;
    if (resto === 0) return prefixo;
    if (resto < 100 || resto % 100 === 0) return `${prefixo} e ${numeroPorExtenso(resto)}`;
    return `${prefixo}, ${numeroPorExtenso(resto)}`;
  }

  return n.toString();
}
