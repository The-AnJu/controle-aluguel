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

const MONTH_NAMES = [
  'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

// Estado da Aplicação
let currentYear = new Date().getFullYear();
let currentMonth = new Date().getMonth() + 1; // 1-12
let openBillsFilter = 'all'; // 'all' | 'late' | 'pending'
let properties = [];
let payments = {};
let landlord = {};

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
  loadData();
  setupEventListeners();
  populateMonthSelector();
  populateStartMonthYearSelectors();
  renderAllViews();
  renderLandlordForm();
});

function renderAllViews() {
  renderDashboard();
  renderOpenBills();
  renderProperties();
}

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
    customMessage: 'Olá {inquilino}! Passando para lembrar do aluguel de {mes_ano} referente ao imóvel {imovel}. Valor: {valor}. Vencimento: {vencimento}. Chave Pix: {chave_pix} ({titular}). Muito obrigado!'
  };

  const savedProps = localStorage.getItem(STORAGE_KEYS.PROPERTIES);
  properties = savedProps ? JSON.parse(savedProps) : [];

  const savedPayments = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
  payments = savedPayments ? JSON.parse(savedPayments) : {};

  // Se não houver imóveis cadastrados, carrega exemplo para facilitar
  if (properties.length === 0) {
    loadSampleData();
    return;
  }

  // Garante compatibilidade com imóveis salvos antes da adição de início da locação
  const now = new Date();
  let migrated = false;
  properties = properties.map(prop => {
    if (!prop.startYear || !prop.startMonth) {
      const inferred = inferStartDateFromPayments(prop.id) || {
        year: now.getFullYear(),
        month: now.getMonth() + 1
      };
      migrated = true;
      return {
        ...prop,
        startYear: inferred.year,
        startMonth: inferred.month
      };
    }
    return prop;
  });

  if (migrated) {
    saveData();
  }
}

function inferStartDateFromPayments(propId) {
  let earliest = null;
  Object.keys(payments).forEach(key => {
    if (!key.startsWith(`${propId}_`)) return;
    const parts = key.split('_');
    const y = parseInt(parts[parts.length - 2], 10);
    const m = parseInt(parts[parts.length - 1], 10);
    if (!isNaN(y) && !isNaN(m)) {
      const idx = getMonthIndex(y, m);
      if (!earliest || idx < earliest.idx) {
        earliest = { year: y, month: m, idx };
      }
    }
  });
  return earliest ? { year: earliest.year, month: earliest.month } : null;
}

// Salvar no LocalStorage
function saveData() {
  localStorage.setItem(STORAGE_KEYS.LANDLORD, JSON.stringify(landlord));
  localStorage.setItem(STORAGE_KEYS.PROPERTIES, JSON.stringify(properties));
  localStorage.setItem(STORAGE_KEYS.PAYMENTS, JSON.stringify(payments));
}

// Carregar Dados de Exemplo
function loadSampleData() {
  const now = new Date();
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  properties = [
    {
      id: 'prop-1',
      propertyName: 'Apartamento 302 - Centro',
      tenantName: 'Carlos Eduardo Silva',
      tenantPhone: '11987654321',
      tenantCpf: '123.456.789-00',
      rentAmount: 1600.00,
      waterAmount: 80.00,
      internetAmount: 100.00,
      dueDay: 10,
      startMonth: prevMonthDate.getMonth() + 1,
      startYear: prevMonthDate.getFullYear(),
      notes: 'Contrato com caução'
    },
    {
      id: 'prop-2',
      propertyName: 'Casa 02 - Jardim das Flores',
      tenantName: 'Mariana Souza Lima',
      tenantPhone: '11977778888',
      tenantCpf: '987.654.321-11',
      rentAmount: 1350.00,
      waterAmount: 0,
      internetAmount: 0,
      dueDay: 15,
      startMonth: now.getMonth() + 1,
      startYear: now.getFullYear(),
      notes: 'Somente aluguel'
    }
  ];
  saveData();
}

// Índice numérico linear para comparar mês/ano com segurança
function getMonthIndex(year, month) {
  return (Number(year) * 12) + (Number(month) - 1);
}

// Retorna a data exata de vencimento no mês (ajustando dias como 31 em fevereiro)
function getDueDateForMonth(prop, year, month) {
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const clampedDueDay = Math.min(Math.max(1, parseInt(prop.dueDay, 10) || 1), lastDayOfMonth);
  return new Date(year, month - 1, clampedDueDay);
}

// Calcula automaticamente o status com base na data de hoje
function getBillInfo(prop, year, month) {
  const paymentKey = `${prop.id}_${year}_${month}`;
  const paymentRecord = payments[paymentKey];
  const dueDate = getDueDateForMonth(prop, year, month);

  if (paymentRecord && paymentRecord.status === 'paid') {
    return { status: 'paid', dueDate, daysLate: 0 };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  if (todayStart > dueDate) {
    const diffMs = todayStart.getTime() - dueDate.getTime();
    const daysLate = Math.round(diffMs / (1000 * 60 * 60 * 24));
    return { status: 'late', dueDate, daysLate };
  }

  return { status: 'pending', dueDate, daysLate: 0 };
}

function getStatusBadgeHtml(billInfo) {
  if (billInfo.status === 'paid') {
    return '<span class="badge badge-paid">Pago</span>';
  }
  if (billInfo.status === 'late') {
    const diasLabel = billInfo.daysLate === 1 ? '1 dia' : `${billInfo.daysLate} dias`;
    return `<span class="badge badge-late">Atrasado (${diasLabel})</span>`;
  }
  return '<span class="badge badge-pending">Pendente</span>';
}

// Calcula o total mensal (Aluguel + Água opcional + Internet opcional)
function calculateTotalAmount(prop) {
  return (Number(prop.rentAmount) || 0) + (Number(prop.waterAmount) || 0) + (Number(prop.internetAmount) || 0);
}

// Monta resumo textual das taxas opcionais (Água / Internet) para exibição na tabela
function formatOptionalCharges(prop) {
  const parts = [];
  const waterVal = Number(prop.waterAmount) || 0;
  const internetVal = Number(prop.internetAmount) || 0;

  if (waterVal > 0) parts.push(`Água: ${formatCurrency(waterVal)}`);
  if (internetVal > 0) parts.push(`Internet: ${formatCurrency(internetVal)}`);

  if (parts.length === 0) {
    return '<span style="color: var(--text-muted); font-size: 0.82rem;">Não cobradas</span>';
  }
  return parts.join('<br>');
}

// Configurar Seletor de Meses do Painel (automático de 2 em 2 anos)
function populateMonthSelector() {
  const monthSelect = document.getElementById('selectedMonth');
  const yearSelect = document.getElementById('selectedYear');
  if (!monthSelect || !yearSelect) return;

  monthSelect.innerHTML = MONTH_NAMES.map((m, idx) =>
    `<option value="${idx + 1}" ${idx + 1 === currentMonth ? 'selected' : ''}>${m}</option>`
  ).join('');

  const currentYearNow = new Date().getFullYear();
  let yearsHtml = '';
  for (let y = currentYearNow - 2; y <= currentYearNow + 2; y++) {
    yearsHtml += `<option value="${y}" ${y === currentYear ? 'selected' : ''}>${y}</option>`;
  }
  yearSelect.innerHTML = yearsHtml;

  monthSelect.addEventListener('change', (e) => {
    currentMonth = parseInt(e.target.value, 10);
    renderDashboard();
    renderOpenBills();
  });

  yearSelect.addEventListener('change', (e) => {
    currentYear = parseInt(e.target.value, 10);
    renderDashboard();
    renderOpenBills();
  });
}

// Configurar Seletores de Início da Locação no Modal de Imóvel
function populateStartMonthYearSelectors(selectedYear = null) {
  const startMonthSelect = document.getElementById('startMonth');
  const startYearSelect = document.getElementById('startYear');
  if (!startMonthSelect || !startYearSelect) return;

  startMonthSelect.innerHTML = MONTH_NAMES.map((m, idx) =>
    `<option value="${idx + 1}">${m}</option>`
  ).join('');

  const currentYearNow = new Date().getFullYear();
  let minYear = currentYearNow - 5;
  let maxYear = currentYearNow + 2;
  if (selectedYear && selectedYear < minYear) minYear = selectedYear;
  if (selectedYear && selectedYear > maxYear) maxYear = selectedYear;

  let yearsHtml = '';
  for (let y = minYear; y <= maxYear; y++) {
    yearsHtml += `<option value="${y}">${y}</option>`;
  }
  startYearSelect.innerHTML = yearsHtml;
}

// Alternar abas programaticamente
function switchTab(targetId) {
  document.querySelectorAll('.nav-tab-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-target') === targetId);
  });
  document.querySelectorAll('.section-panel').forEach(p => {
    p.classList.toggle('active', p.id === targetId);
  });
}

// Navegação de Abas e Formulários
function setupEventListeners() {
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchTab(btn.getAttribute('data-target'));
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

// Renderizar Estatísticas e Tabela do Mês (exclusivo do mês selecionado)
function renderDashboard() {
  const tableBody = document.getElementById('monthlyRentsTableBody');
  const emptyState = document.getElementById('dashboardEmptyState');
  if (!tableBody) return;

  const selectedIdx = getMonthIndex(currentYear, currentMonth);
  const activeProperties = properties.filter(prop => {
    const propStartIdx = getMonthIndex(prop.startYear || currentYear, prop.startMonth || currentMonth);
    return propStartIdx <= selectedIdx;
  });

  let totalExpected = 0;
  let totalReceived = 0;
  let totalPending = 0;
  let totalLate = 0;

  if (activeProperties.length === 0) {
    tableBody.innerHTML = '';
    emptyState.style.display = 'block';
    updateStats(0, 0, 0, 0);
    return;
  }

  emptyState.style.display = 'none';

  const rows = activeProperties.map(prop => {
    const totalAmount = calculateTotalAmount(prop);
    totalExpected += totalAmount;

    const billInfo = getBillInfo(prop, currentYear, currentMonth);
    const isPaid = billInfo.status === 'paid';

    if (isPaid) {
      totalReceived += totalAmount;
    } else if (billInfo.status === 'late') {
      totalLate += totalAmount;
    } else {
      totalPending += totalAmount;
    }

    const dueDateStr = formatDateShort(billInfo.dueDate);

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
        <td><strong>${dueDateStr}</strong></td>
        <td><strong>${formatCurrency(totalAmount)}</strong></td>
        <td>${getStatusBadgeHtml(billInfo)}</td>
        <td>
          <div class="action-group">
            ${isPaid 
              ? `<button class="btn btn-secondary btn-sm" onclick="togglePaymentStatus('${prop.id}', false, ${currentYear}, ${currentMonth})" title="Desfazer pagamento">↩ Desfazer</button>`
              : `<button class="btn btn-success btn-sm" onclick="togglePaymentStatus('${prop.id}', true, ${currentYear}, ${currentMonth})" title="Marcar como pago">✓ Pagar</button>`
            }
            <button class="btn btn-whatsapp btn-sm" onclick="openBillingModal('${prop.id}', ${currentYear}, ${currentMonth})" title="Gerar cobrança WhatsApp">
              💬 Cobrar
            </button>
            <button class="btn btn-primary btn-sm" onclick="openReceiptModal('${prop.id}', ${currentYear}, ${currentMonth})" title="Gerar recibo em PDF">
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

// Atualizar Cards de Estatísticas do Painel Mensal
function updateStats(expected, received, pending, late) {
  document.getElementById('statTotalExpected').textContent = formatCurrency(expected);
  document.getElementById('statTotalReceived').textContent = formatCurrency(received);
  document.getElementById('statTotalPending').textContent = formatCurrency(pending);
  document.getElementById('statTotalLate').textContent = formatCurrency(late);
}

// Coleta todas as contas pendentes e atrasadas desde o início de cada locação até o mês atual
function getAllOpenBills() {
  const now = new Date();
  const currentMonthIdx = getMonthIndex(now.getFullYear(), now.getMonth() + 1);
  const openItems = [];

  properties.forEach(prop => {
    const startIdx = getMonthIndex(prop.startYear || now.getFullYear(), prop.startMonth || (now.getMonth() + 1));
    if (startIdx > currentMonthIdx) return;

    const totalAmount = calculateTotalAmount(prop);

    for (let idx = startIdx; idx <= currentMonthIdx; idx++) {
      const year = Math.floor(idx / 12);
      const month = (idx % 12) + 1;
      const billInfo = getBillInfo(prop, year, month);

      if (billInfo.status !== 'paid') {
        openItems.push({
          prop,
          year,
          month,
          amount: totalAmount,
          ...billInfo
        });
      }
    }
  });

  // Ordena pelas mais antigas primeiro (atrasadas no topo)
  openItems.sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
  return openItems;
}

function setOpenBillsFilter(filter) {
  openBillsFilter = filter;
  document.querySelectorAll('[data-open-filter]').forEach(btn => {
    btn.classList.toggle('active', btn.getAttribute('data-open-filter') === filter);
  });
  renderOpenBills();
}

// Renderizar Aba "Contas em Aberto" e atualizar alertas/badges
function renderOpenBills() {
  const allOpen = getAllOpenBills();
  const lateItems = allOpen.filter(item => item.status === 'late');
  const pendingItems = allOpen.filter(item => item.status === 'pending');

  // Atualiza contadores dos filtros
  document.getElementById('countOpenAll').textContent = allOpen.length;
  document.getElementById('countOpenLate').textContent = lateItems.length;
  document.getElementById('countOpenPending').textContent = pendingItems.length;

  // Atualiza cards de resumo de Contas em Aberto
  const totalOpen = allOpen.reduce((sum, item) => sum + item.amount, 0);
  const totalLate = lateItems.reduce((sum, item) => sum + item.amount, 0);
  const totalPending = pendingItems.reduce((sum, item) => sum + item.amount, 0);

  document.getElementById('statOpenTotal').textContent = formatCurrency(totalOpen);
  document.getElementById('statOpenLate').textContent = formatCurrency(totalLate);
  document.getElementById('statOpenPending').textContent = formatCurrency(totalPending);

  // Atualiza badge no botão de navegação
  const navBadge = document.getElementById('openBillsNavBadge');
  if (navBadge) {
    if (allOpen.length > 0) {
      navBadge.textContent = allOpen.length;
      navBadge.style.display = 'inline-block';
      navBadge.classList.toggle('warning', lateItems.length === 0);
    } else {
      navBadge.style.display = 'none';
    }
  }

  // Atualiza banner de aviso discreto no Painel se houver atrasos em OUTROS meses
  const alertBanner = document.getElementById('overdueAlertBanner');
  if (alertBanner) {
    const otherMonthsLate = lateItems.filter(item => item.year !== currentYear || item.month !== currentMonth);
    if (otherMonthsLate.length > 0) {
      const label = otherMonthsLate.length === 1
        ? 'Existe <strong>1 conta atrasada</strong> de outro mês'
        : `Existem <strong>${otherMonthsLate.length} contas atrasadas</strong> de outros meses`;
      alertBanner.innerHTML = `
        <span>⚠️ ${label} (não somada ao painel deste mês).</span>
        <button type="button" class="btn btn-danger btn-sm" onclick="switchTab('panelOpenBills')">Ver Contas em Aberto →</button>
      `;
      alertBanner.style.display = 'flex';
    } else {
      alertBanner.style.display = 'none';
    }
  }

  // Filtra itens conforme o botão selecionado
  let filteredItems = allOpen;
  if (openBillsFilter === 'late') filteredItems = lateItems;
  else if (openBillsFilter === 'pending') filteredItems = pendingItems;

  const tableBody = document.getElementById('openBillsTableBody');
  const emptyState = document.getElementById('openBillsEmptyState');
  if (!tableBody) return;

  if (filteredItems.length === 0) {
    tableBody.innerHTML = '';
    emptyState.style.display = 'block';
    return;
  }

  emptyState.style.display = 'none';

  tableBody.innerHTML = filteredItems.map(item => {
    const { prop, year, month, amount } = item;
    const mesAno = `${getMonthName(month)}/${year}`;
    const dueDateStr = formatDateShort(item.dueDate);

    return `
      <tr>
        <td><strong>${mesAno}</strong></td>
        <td>
          <div style="font-weight: 700; color: var(--text-main);">${escapeHtml(prop.propertyName)}</div>
        </td>
        <td>
          <div style="font-weight: 600;">${escapeHtml(prop.tenantName)}</div>
          <div style="font-size: 0.8rem; color: var(--text-muted);">${prop.tenantPhone ? formatPhone(prop.tenantPhone) : 'Sem telefone'}</div>
        </td>
        <td><strong>${dueDateStr}</strong></td>
        <td><strong>${formatCurrency(amount)}</strong></td>
        <td>${getStatusBadgeHtml(item)}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-success btn-sm" onclick="togglePaymentStatus('${prop.id}', true, ${year}, ${month})" title="Marcar este mês como pago">✓ Pagar</button>
            <button class="btn btn-whatsapp btn-sm" onclick="openBillingModal('${prop.id}', ${year}, ${month})" title="Gerar cobrança deste mês">💬 Cobrar</button>
            <button class="btn btn-primary btn-sm" onclick="openReceiptModal('${prop.id}', ${year}, ${month})" title="Gerar recibo deste mês">🧾 Recibo</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// Alternar status de pagamento para um mês/ano específico
function togglePaymentStatus(propId, markAsPaid, targetYear = currentYear, targetMonth = currentMonth) {
  const paymentKey = `${propId}_${targetYear}_${targetMonth}`;
  if (markAsPaid) {
    payments[paymentKey] = {
      status: 'paid',
      paidDate: new Date().toISOString()
    };
    showToast(`Pagamento de ${getMonthName(targetMonth)}/${targetYear} registrado!`);
  } else {
    delete payments[paymentKey];
    showToast(`Pagamento de ${getMonthName(targetMonth)}/${targetYear} desfeito.`);
  }
  saveData();
  renderDashboard();
  renderOpenBills();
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
            <th>Início / Venc.</th>
            <th>Aluguel Base</th>
            <th>Água / Internet</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${properties.map(p => {
            const startLabel = `${getMonthName(p.startMonth || 1).slice(0, 3)}/${p.startYear || currentYear}`;
            return `
            <tr>
              <td><strong>${escapeHtml(p.propertyName)}</strong></td>
              <td>
                <div>${escapeHtml(p.tenantName)}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(p.tenantCpf || 'Sem CPF')}</div>
              </td>
              <td>
                <div>Dia ${p.dueDay}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted);">Desde ${startLabel}</div>
              </td>
              <td>${formatCurrency(p.rentAmount)}</td>
              <td>${formatOptionalCharges(p)}</td>
              <td>
                <div class="action-group">
                  <button class="btn btn-secondary btn-sm" onclick="editProperty('${p.id}')">✏️ Editar</button>
                  <button class="btn btn-danger btn-sm" onclick="deleteProperty('${p.id}')">🗑️ Excluir</button>
                </div>
              </td>
            </tr>
          `}).join('')}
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

  const now = new Date();

  if (id) {
    title.textContent = 'Editar Imóvel';
    const prop = properties.find(p => p.id === id);
    if (prop) {
      const sMonth = prop.startMonth || (now.getMonth() + 1);
      const sYear = prop.startYear || now.getFullYear();
      populateStartMonthYearSelectors(sYear);

      document.getElementById('propertyId').value = prop.id;
      document.getElementById('propName').value = prop.propertyName;
      document.getElementById('tenantName').value = prop.tenantName;
      document.getElementById('tenantPhone').value = prop.tenantPhone || '';
      document.getElementById('tenantCpf').value = prop.tenantCpf || '';
      document.getElementById('dueDay').value = prop.dueDay;
      document.getElementById('startMonth').value = sMonth;
      document.getElementById('startYear').value = sYear;
      document.getElementById('rentAmount').value = prop.rentAmount;
      document.getElementById('waterAmount').value = Number(prop.waterAmount) > 0 ? prop.waterAmount : '';
      document.getElementById('internetAmount').value = Number(prop.internetAmount) > 0 ? prop.internetAmount : '';
      document.getElementById('propNotes').value = prop.notes || '';
    }
  } else {
    title.textContent = 'Novo Imóvel & Inquilino';
    populateStartMonthYearSelectors();
    document.getElementById('startMonth').value = now.getMonth() + 1;
    document.getElementById('startYear').value = now.getFullYear();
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
    dueDay: parseInt(document.getElementById('dueDay').value, 10) || 1,
    startMonth: parseInt(document.getElementById('startMonth').value, 10) || (new Date().getMonth() + 1),
    startYear: parseInt(document.getElementById('startYear').value, 10) || new Date().getFullYear(),
    rentAmount: parseFloat(document.getElementById('rentAmount').value) || 0,
    waterAmount: parseFloat(document.getElementById('waterAmount').value) || 0,
    internetAmount: parseFloat(document.getElementById('internetAmount').value) || 0,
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
  renderAllViews();
}

function editProperty(id) {
  openPropertyModal(id);
}

function deleteProperty(id) {
  if (confirm('Tem certeza que deseja excluir este imóvel? Todos os registros serão mantidos no histórico.')) {
    properties = properties.filter(p => p.id !== id);
    saveData();
    renderAllViews();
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

function openBillingModal(propId, targetYear = currentYear, targetMonth = currentMonth) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;
  activeBillingProp = prop;

  const totalAmount = calculateTotalAmount(prop);
  const monthName = getMonthName(targetMonth);
  const mesAno = `${monthName}/${targetYear}`;
  const dueDate = getDueDateForMonth(prop, targetYear, targetMonth);
  const dataVencimento = formatDateShort(dueDate);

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

// MODAL DE RECIBO FORMAL EM PDF (somente informações essenciais do recibo)
function openReceiptModal(propId, targetYear = currentYear, targetMonth = currentMonth) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const waterVal = Number(prop.waterAmount) || 0;
  const internetVal = Number(prop.internetAmount) || 0;
  const totalAmount = calculateTotalAmount(prop);
  const monthName = getMonthName(targetMonth);
  const extenso = valorPorExtenso(totalAmount);
  const dueDate = getDueDateForMonth(prop, targetYear, targetMonth);
  const receiptNum = `${targetYear}${String(targetMonth).padStart(2, '0')}-${dueDate.getDate()}`;

  const itemsDesc = ['aluguel'];
  if (waterVal > 0) itemsDesc.push('água');
  if (internetVal > 0) itemsDesc.push('internet');
  const itemsText = itemsDesc.length === 1
    ? itemsDesc[0]
    : `${itemsDesc.slice(0, -1).join(', ')} e ${itemsDesc[itemsDesc.length - 1]}`;

  const today = new Date();
  const dayStr = String(today.getDate()).padStart(2, '0');
  const todayMonthName = getMonthName(today.getMonth() + 1).toLowerCase();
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
      Recebi de <b>${escapeHtml(prop.tenantName)}</b>${prop.tenantCpf ? `, CPF nº <b>${escapeHtml(prop.tenantCpf)}</b>` : ''},
      o valor de <b>${formatCurrency(totalAmount)} (${extenso})</b>, 
      referente ao ${itemsText} do imóvel <b>${escapeHtml(prop.propertyName)}</b>, 
      relativo ao mês de <b>${monthName.toLowerCase()} de ${targetYear}</b>.
    </div>

    <table class="receipt-details-table">
      <tr>
        <td>Aluguel Base</td>
        <td>${formatCurrency(prop.rentAmount)}</td>
      </tr>
      ${waterVal > 0 ? `
        <tr>
          <td>Água</td>
          <td>${formatCurrency(waterVal)}</td>
        </tr>
      ` : ''}
      ${internetVal > 0 ? `
        <tr>
          <td>Internet</td>
          <td>${formatCurrency(internetVal)}</td>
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
  const originalTitle = document.title;
  document.title = ' ';

  const restoreTitle = () => {
    document.title = originalTitle;
    window.removeEventListener('afterprint', restoreTitle);
  };
  window.addEventListener('afterprint', restoreTitle);

  window.print();
  setTimeout(restoreTitle, 1000);
}

// Fechar Modais
function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('open');
}

// Backup & Restauração
function exportBackup() {
  const backupData = {
    version: '1.1',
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
        const now = new Date();
        properties = data.properties.map(p => ({
          ...p,
          startMonth: p.startMonth || (now.getMonth() + 1),
          startYear: p.startYear || now.getFullYear()
        }));
        if (data.landlord) landlord = data.landlord;
        if (data.payments) payments = data.payments;

        saveData();
        renderAllViews();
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

function formatDateShort(date) {
  const d = String(date.getDate()).padStart(2, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const y = date.getFullYear();
  return `${d}/${m}/${y}`;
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
  return MONTH_NAMES[monthNumber - 1] || '';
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
