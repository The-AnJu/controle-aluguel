/**
 * CONTROLE DE ALUGUEL INTELIGENTE
 * Sistema de gestão de aluguéis, cobranças e recibos (Offline PWA + Sincronização Firebase)
 */

// Chaves do LocalStorage (usadas no Modo Local e migração inicial)
const STORAGE_KEYS = {
  LANDLORD: 'aluguel_landlord_profile',
  PROPERTIES: 'aluguel_properties',
  PAYMENTS: 'aluguel_payments',
  OVERRIDES: 'aluguel_monthly_overrides',
  SEEDED: 'aluguel_seeded'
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
let monthlyOverrides = {};
let landlord = getDefaultLandlord();

// Estado de Autenticação / Nuvem (Firebase)
let cloudMode = false;
let fbAuth = null;
let fbDb = null;
let currentUser = null;
let authMode = 'login'; // 'login' | 'register'
let cloudUnsubs = [];

function getDefaultLandlord() {
  return {
    name: 'Nome do Locador',
    cpf: '',
    phone: '',
    pixType: 'Chave Aleatória',
    pixKey: '',
    city: 'São Paulo - SP',
    customMessage: 'Olá {inquilino}! Passando para lembrar do aluguel de {mes_ano} referente ao imóvel {imovel}. Valor: {valor}. Vencimento: dia {vencimento}. Chave Pix: {chave_pix} ({titular}). Muito obrigado!'
  };
}

// Inicialização
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  populateMonthSelector();
  populateStartMonthYearSelectors();
  populateStopMonthYearSelectors();
  registerPWA();
  initAppMode();
});

function initAppMode() {
  const configured = isFirebaseConfigured();
  const preferLocal = localStorage.getItem('aluguel_prefer_local') === 'true';
  cloudMode = configured && !preferLocal;

  if (cloudMode) {
    initFirebaseMode();
  } else {
    enterLocalModeUI(configured);
  }
}

function enterLocalModeUI(firebaseAvailable = isFirebaseConfigured()) {
  cloudMode = false;
  currentUser = null;
  stopCloudSync();
  document.getElementById('authOverlay').style.display = 'none';
  document.getElementById('cloudAccountCard').style.display = 'none';
  document.getElementById('localModeNotice').style.display = 'flex';

  const switchBtn = document.getElementById('btnSwitchToCloud');
  const desc = document.getElementById('localModeDesc');
  if (firebaseAvailable) {
    if (switchBtn) switchBtn.style.display = 'inline-flex';
    if (desc) desc.textContent = 'Os dados estão salvos apenas neste aparelho. Você pode entrar na nuvem quando quiser.';
  } else {
    if (switchBtn) switchBtn.style.display = 'none';
    if (desc) desc.textContent = 'Os dados estão salvos apenas neste aparelho. Preencha firebase-config.js para ativar a nuvem.';
  }

  loadLocalData();
  renderAllViews();
  renderLandlordForm();
  updateOnlineStatus();
}

function continueWithoutCloud() {
  localStorage.setItem('aluguel_prefer_local', 'true');
  enterLocalModeUI(isFirebaseConfigured());
  showToast('Entrou no Modo Local (salvo apenas neste aparelho).');
}

let firebaseListenerAttached = false;

function openCloudLogin() {
  localStorage.removeItem('aluguel_prefer_local');
  cloudMode = isFirebaseConfigured();
  if (!cloudMode) {
    showToast('Configure o arquivo firebase-config.js primeiro.');
    return;
  }

  if (!firebaseListenerAttached) {
    initFirebaseMode();
  } else if (fbAuth && fbAuth.currentUser) {
    currentUser = fbAuth.currentUser;
    document.getElementById('authOverlay').style.display = 'none';
    document.getElementById('cloudAccountCard').style.display = 'flex';
    document.getElementById('localModeNotice').style.display = 'none';
    document.getElementById('cloudUserEmail').textContent = currentUser.email || '';
    updateOnlineStatus();
    startCloudSync(currentUser);
  } else {
    document.getElementById('authOverlay').style.display = 'flex';
  }
}

function isFirebaseConfigured() {
  const cfg = window.FIREBASE_CONFIG;
  return Boolean(
    typeof firebase !== 'undefined' &&
    cfg &&
    cfg.apiKey &&
    !String(cfg.apiKey).startsWith('COLE_AQUI') &&
    cfg.projectId
  );
}

// ==================== MODO NUVEM (FIREBASE AUTH + FIRESTORE) ====================

function initFirebaseMode() {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    fbAuth = firebase.auth();
    fbDb = firebase.firestore();

    fbDb.enablePersistence({ synchronizeTabs: true }).catch(() => {
      // Ignora caso aba anônima ou múltiplas abas sem suporte bloqueiem persistência
    });

    if (!firebaseListenerAttached) {
      firebaseListenerAttached = true;

      fbAuth.getRedirectResult().catch((err) => {
        if (err) showAuthError(translateAuthError(err));
      });

      fbAuth.onAuthStateChanged((user) => {
        if (!cloudMode) return;
        currentUser = user;
        updateOnlineStatus();

        if (user) {
          document.getElementById('authOverlay').style.display = 'none';
          document.getElementById('cloudAccountCard').style.display = 'flex';
          document.getElementById('localModeNotice').style.display = 'none';
          document.getElementById('cloudUserEmail').textContent = user.email || '';
          startCloudSync(user);
        } else {
          stopCloudSync();
          resetInMemoryState();
          renderAllViews();
          renderLandlordForm();
          document.getElementById('cloudAccountCard').style.display = 'none';
          document.getElementById('authOverlay').style.display = 'flex';
        }
      });
    }
  } catch (err) {
    cloudMode = false;
    document.getElementById('localModeNotice').style.display = 'flex';
    loadLocalData();
    renderAllViews();
    renderLandlordForm();
    updateOnlineStatus();
  }
}

function resetInMemoryState() {
  properties = [];
  payments = {};
  monthlyOverrides = {};
  landlord = getDefaultLandlord();
}

function stopCloudSync() {
  cloudUnsubs.forEach(unsub => {
    try { unsub(); } catch (_) {}
  });
  cloudUnsubs = [];
}

function getUserRootRef() {
  if (!fbDb || !currentUser) return null;
  return fbDb.collection('users').doc(currentUser.uid);
}

function startCloudSync(user) {
  stopCloudSync();
  const userRef = fbDb.collection('users').doc(user.uid);

  const loaded = { meta: false, landlord: false, properties: false, payments: false, overrides: false };
  let metaSeeded = false;
  let landlordExists = false;
  let initialSeedChecked = false;

  const checkInitialSeed = () => {
    if (initialSeedChecked) return;
    if (!loaded.meta || !loaded.landlord || !loaded.properties || !loaded.payments || !loaded.overrides) {
      return;
    }
    initialSeedChecked = true;

    if (!metaSeeded && properties.length === 0) {
      // Se o usuário já tinha dados salvos localmente antes de ativar a nuvem, migra para a conta
      const localPropsRaw = localStorage.getItem(STORAGE_KEYS.PROPERTIES);
      const localProps = localPropsRaw ? JSON.parse(localPropsRaw) : [];

      if (localProps.length > 0) {
        migrateLocalDataToCloud(userRef, landlordExists);
      } else {
        seedSampleDataToCloud(userRef);
      }
    }
  };

  cloudUnsubs.push(
    userRef.collection('appData').doc('meta').onSnapshot((doc) => {
      metaSeeded = doc.exists && Boolean(doc.data()?.seeded);
      loaded.meta = true;
      checkInitialSeed();
    })
  );

  cloudUnsubs.push(
    userRef.collection('appData').doc('landlord').onSnapshot((doc) => {
      landlordExists = doc.exists;
      if (doc.exists) {
        landlord = { ...getDefaultLandlord(), ...doc.data() };
      } else {
        landlord = getDefaultLandlord();
      }
      loaded.landlord = true;
      const activeInForm = document.activeElement && document.activeElement.closest('#landlordProfileForm');
      if (!activeInForm) {
        renderLandlordForm();
      }
      checkInitialSeed();
    })
  );

  cloudUnsubs.push(
    userRef.collection('properties').onSnapshot((snapshot) => {
      properties = snapshot.docs.map(doc => normalizeProperty({ ...doc.data(), id: doc.id }));
      properties.sort((a, b) => String(a.id).localeCompare(String(b.id)));
      loaded.properties = true;
      renderAllViews();
      checkInitialSeed();
    })
  );

  cloudUnsubs.push(
    userRef.collection('payments').onSnapshot((snapshot) => {
      const nextPayments = {};
      snapshot.docs.forEach(doc => {
        nextPayments[doc.id] = doc.data();
      });
      payments = nextPayments;
      loaded.payments = true;
      renderDashboard();
      renderOpenBills();
      checkInitialSeed();
    })
  );

  cloudUnsubs.push(
    userRef.collection('overrides').onSnapshot((snapshot) => {
      const nextOverrides = {};
      snapshot.docs.forEach(doc => {
        nextOverrides[doc.id] = doc.data();
      });
      monthlyOverrides = nextOverrides;
      loaded.overrides = true;
      renderDashboard();
      renderOpenBills();
      checkInitialSeed();
    })
  );
}

async function migrateLocalDataToCloud(userRef, landlordExists) {
  try {
    const localLandlordRaw = localStorage.getItem(STORAGE_KEYS.LANDLORD);
    const localPropsRaw = localStorage.getItem(STORAGE_KEYS.PROPERTIES);
    const localPaymentsRaw = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
    const localOverridesRaw = localStorage.getItem(STORAGE_KEYS.OVERRIDES);

    const parsedLandlord = localLandlordRaw ? { ...getDefaultLandlord(), ...JSON.parse(localLandlordRaw) } : getDefaultLandlord();
    const parsedProps = (localPropsRaw ? JSON.parse(localPropsRaw) : []).map(normalizeProperty);
    const parsedPayments = localPaymentsRaw ? JSON.parse(localPaymentsRaw) : {};
    const parsedOverrides = localOverridesRaw ? JSON.parse(localOverridesRaw) : {};

    const ops = [];
    if (!landlordExists) {
      ops.push({ ref: userRef.collection('appData').doc('landlord'), data: parsedLandlord });
    }
    parsedProps.forEach(p => {
      ops.push({ ref: userRef.collection('properties').doc(p.id), data: cleanUndefined(p) });
    });
    Object.entries(parsedPayments).forEach(([k, v]) => {
      ops.push({ ref: userRef.collection('payments').doc(k), data: cleanUndefined(v) });
    });
    Object.entries(parsedOverrides).forEach(([k, v]) => {
      ops.push({ ref: userRef.collection('overrides').doc(k), data: cleanUndefined(v) });
    });
    ops.push({ ref: userRef.collection('appData').doc('meta'), data: { seeded: true } });

    await commitBatchOps(ops);
    showToast('Dados locais sincronizados com sua conta na nuvem!');
  } catch (err) {
    showToast('Erro ao migrar dados locais para a nuvem.');
  }
}

async function seedSampleDataToCloud(userRef) {
  const sampleProps = buildSampleProperties();
  const ops = [
    { ref: userRef.collection('appData').doc('landlord'), data: getDefaultLandlord() },
    { ref: userRef.collection('appData').doc('meta'), data: { seeded: true } },
    ...sampleProps.map(p => ({ ref: userRef.collection('properties').doc(p.id), data: cleanUndefined(p) }))
  ];
  await commitBatchOps(ops);
}

async function commitBatchOps(ops) {
  const CHUNK_SIZE = 400;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = fbDb.batch();
    ops.slice(i, i + CHUNK_SIZE).forEach(op => {
      if (op.delete) batch.delete(op.ref);
      else batch.set(op.ref, op.data);
    });
    await batch.commit();
  }
}

// Tela de Login / Cadastro / Recuperar Senha
function setAuthMode(mode) {
  authMode = mode;
  document.getElementById('authTabLogin').classList.toggle('active', mode === 'login');
  document.getElementById('authTabRegister').classList.toggle('active', mode === 'register');
  document.getElementById('authConfirmGroup').style.display = mode === 'register' ? 'flex' : 'none';
  document.getElementById('authSubmitBtn').textContent = mode === 'register' ? 'Criar Conta' : 'Entrar';
  document.getElementById('authForgotBtn').style.display = mode === 'login' ? 'inline-block' : 'none';
  hideAuthError();
}

function showAuthError(msg) {
  const box = document.getElementById('authErrorMsg');
  box.textContent = msg;
  box.style.display = 'block';
}

function hideAuthError() {
  const box = document.getElementById('authErrorMsg');
  if (box) box.style.display = 'none';
}

function translateAuthError(err) {
  const code = err && err.code ? err.code : '';
  const msg = err && err.message ? err.message : '';

  if (msg.includes('requests-from-referer') || msg.includes('API_KEY_HTTP_REFERRER_BLOCKED')) {
    return 'A restrição de site da API Key no Google Cloud bloqueou este endereço. Libere https://the-anju.github.io/* (ou remova a restrição temporariamente).';
  }

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'E-mail ou senha incorretos.';
    case 'auth/email-already-in-use':
      return 'Este e-mail já está cadastrado. Tente entrar na aba "Entrar".';
    case 'auth/weak-password':
      return 'A senha deve ter pelo menos 6 caracteres.';
    case 'auth/invalid-email':
      return 'Digite um e-mail válido.';
    case 'auth/operation-not-allowed':
      return 'Este método de login (E-mail/Senha ou Google) ainda não foi ativado no Firebase (Authentication > Sign-in method).';
    case 'auth/account-exists-with-different-credential':
      return 'Já existe uma conta com este e-mail usando outro método de login.';
    case 'auth/popup-blocked':
      return 'O navegador bloqueou a janela de login do Google. Permita pop-ups e tente novamente.';
    case 'auth/configuration-not-found':
      return 'O Firebase Authentication ainda não foi ativado neste projeto (Authentication > Vamos começar).';
    case 'auth/unauthorized-domain':
      return 'Domínio não autorizado no Firebase (Authentication > Configurações > Domínios autorizados: adicione the-anju.github.io).';
    case 'auth/network-request-failed':
      return 'Sem conexão ou bloqueio de rede/domínio ao acessar o Firebase.';
    case 'auth/too-many-requests':
      return 'Muitas tentativas seguidas. Aguarde alguns instantes.';
    default:
      return `Não foi possível autenticar (${code || msg || 'erro desconhecido'}).`;
  }
}

async function loginWithGoogle() {
  if (!fbAuth) return;
  hideAuthError();

  const provider = new firebase.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });

  const btn = document.getElementById('googleSignInBtn');
  if (btn) btn.disabled = true;

  try {
    await fbAuth.signInWithPopup(provider);
  } catch (err) {
    if (err && (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-this-environment')) {
      try {
        await fbAuth.signInWithRedirect(provider);
        return;
      } catch (redirectErr) {
        showAuthError(translateAuthError(redirectErr));
      }
    } else if (!err || (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request')) {
      showAuthError(translateAuthError(err));
    }
  } finally {
    if (btn) btn.disabled = false;
  }
}

async function handleAuthSubmit(e) {
  e.preventDefault();
  if (!fbAuth) return;
  hideAuthError();

  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value;
  const confirm = document.getElementById('authPasswordConfirm').value;

  if (authMode === 'register' && password !== confirm) {
    showAuthError('As duas senhas precisam ser iguais.');
    return;
  }

  const btn = document.getElementById('authSubmitBtn');
  btn.disabled = true;

  try {
    if (authMode === 'register') {
      await fbAuth.createUserWithEmailAndPassword(email, password);
    } else {
      await fbAuth.signInWithEmailAndPassword(email, password);
    }
  } catch (err) {
    showAuthError(translateAuthError(err));
  } finally {
    btn.disabled = false;
  }
}

async function sendPasswordReset() {
  if (!fbAuth) return;
  hideAuthError();
  const email = document.getElementById('authEmail').value.trim();
  if (!email) {
    showAuthError('Digite seu e-mail acima primeiro para receber o link de redefinição.');
    return;
  }
  try {
    const isHttp = location.protocol === 'https:' || location.protocol === 'http:';
    if (isHttp) {
      const basePath = location.pathname.endsWith('/')
        ? location.pathname
        : location.pathname.replace(/[^/]*$/, '');
      await fbAuth.sendPasswordResetEmail(email, {
        url: `${window.location.origin}${basePath}`
      });
    } else {
      await fbAuth.sendPasswordResetEmail(email);
    }
    showToast('Link de redefinição enviado para o seu e-mail!');
  } catch (err) {
    showAuthError(translateAuthError(err));
  }
}

function logoutCloud() {
  if (fbAuth && confirm('Deseja sair da sua conta?')) {
    fbAuth.signOut();
  }
}

// ==================== CAMADA DE PERSISTÊNCIA (NUVEM OU LOCAL) ====================

function cleanUndefined(obj) {
  const result = {};
  Object.keys(obj).forEach(k => {
    if (obj[k] !== undefined) result[k] = obj[k];
  });
  return result;
}

function normalizeProperty(prop) {
  const now = new Date();
  return {
    ...prop,
    startYear: prop.startYear || now.getFullYear(),
    startMonth: prop.startMonth || (now.getMonth() + 1),
    status: prop.status || 'active'
  };
}

function persistLandlord() {
  const userRef = getUserRootRef();
  if (cloudMode && userRef) {
    userRef.collection('appData').doc('landlord').set(cleanUndefined(landlord));
  } else {
    saveLocalData();
  }
}

function persistProperty(propData) {
  const userRef = getUserRootRef();
  if (cloudMode && userRef) {
    userRef.collection('properties').doc(propData.id).set(cleanUndefined(propData));
  } else {
    saveLocalData();
  }
}

function persistDeleteProperty(propId) {
  const userRef = getUserRootRef();
  if (cloudMode && userRef) {
    userRef.collection('properties').doc(propId).delete();
  } else {
    saveLocalData();
  }
}

function persistPayment(paymentKey, recordOrNull) {
  const userRef = getUserRootRef();
  if (cloudMode && userRef) {
    const docRef = userRef.collection('payments').doc(paymentKey);
    if (recordOrNull) docRef.set(cleanUndefined(recordOrNull));
    else docRef.delete();
  } else {
    saveLocalData();
  }
}

function persistOverridesBatch(keysToSave) {
  const userRef = getUserRootRef();
  if (cloudMode && userRef) {
    const ops = keysToSave.map(k => ({
      ref: userRef.collection('overrides').doc(k),
      data: cleanUndefined(monthlyOverrides[k])
    }));
    commitBatchOps(ops);
  } else {
    saveLocalData();
  }
}

// ==================== MODO LOCAL (LOCALSTORAGE) ====================

function loadLocalData() {
  const savedLandlord = localStorage.getItem(STORAGE_KEYS.LANDLORD);
  landlord = savedLandlord ? { ...getDefaultLandlord(), ...JSON.parse(savedLandlord) } : getDefaultLandlord();

  const savedProps = localStorage.getItem(STORAGE_KEYS.PROPERTIES);
  properties = savedProps ? JSON.parse(savedProps) : [];

  const savedPayments = localStorage.getItem(STORAGE_KEYS.PAYMENTS);
  payments = savedPayments ? JSON.parse(savedPayments) : {};

  const savedOverrides = localStorage.getItem(STORAGE_KEYS.OVERRIDES);
  monthlyOverrides = savedOverrides ? JSON.parse(savedOverrides) : {};

  const alreadySeeded = localStorage.getItem(STORAGE_KEYS.SEEDED) === 'true';

  if (properties.length === 0 && !alreadySeeded) {
    properties = buildSampleProperties();
    localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
    saveLocalData();
    return;
  }

  let migrated = false;
  const now = new Date();
  properties = properties.map(prop => {
    const updated = { ...prop };
    if (!updated.startYear || !updated.startMonth) {
      const inferred = inferStartDateFromPayments(updated.id) || {
        year: now.getFullYear(),
        month: now.getMonth() + 1
      };
      updated.startYear = inferred.year;
      updated.startMonth = inferred.month;
      migrated = true;
    }
    if (!updated.status) {
      updated.status = 'active';
      migrated = true;
    }
    return updated;
  });

  if (!alreadySeeded) {
    localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
  }
  if (migrated) {
    saveLocalData();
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

function saveLocalData() {
  localStorage.setItem(STORAGE_KEYS.LANDLORD, JSON.stringify(landlord));
  localStorage.setItem(STORAGE_KEYS.PROPERTIES, JSON.stringify(properties));
  localStorage.setItem(STORAGE_KEYS.PAYMENTS, JSON.stringify(payments));
  localStorage.setItem(STORAGE_KEYS.OVERRIDES, JSON.stringify(monthlyOverrides));
  localStorage.setItem(STORAGE_KEYS.SEEDED, 'true');
}

function buildSampleProperties() {
  const now = new Date();
  const prevMonthDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);

  return [
    {
      id: 'prop-1',
      propertyName: 'Apartamento 302 - Centro',
      tenantName: 'TESTADOR 1',
      tenantPhone: '11987654321',
      tenantCpf: '123.456.789-00',
      rentAmount: 1600.00,
      waterAmount: 80.00,
      internetAmount: 100.00,
      dueDay: 10,
      startMonth: prevMonthDate.getMonth() + 1,
      startYear: prevMonthDate.getFullYear(),
      status: 'active',
      notes: 'Contrato com caução'
    },
    {
      id: 'prop-2',
      propertyName: 'Casa 02 - Jardim das Flores',
      tenantName: 'TESTADOR 2',
      tenantPhone: '11977778888',
      tenantCpf: '987.654.321-11',
      rentAmount: 1350.00,
      waterAmount: 0,
      internetAmount: 0,
      dueDay: 15,
      startMonth: now.getMonth() + 1,
      startYear: now.getFullYear(),
      status: 'active',
      notes: 'Somente aluguel'
    }
  ];
}

// ==================== PWA OFFLINE & STATUS DE CONEXÃO ====================

function registerPWA() {
  if ('serviceWorker' in navigator && (location.protocol === 'http:' || location.protocol === 'https:')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
  window.addEventListener('online', updateOnlineStatus);
  window.addEventListener('offline', updateOnlineStatus);
}

function updateOnlineStatus() {
  const offlinePill = document.getElementById('offlineStatusPill');
  const syncPill = document.getElementById('syncStatusPill');
  const online = navigator.onLine;

  if (offlinePill) {
    offlinePill.style.display = online ? 'none' : 'inline-block';
  }
  if (syncPill) {
    syncPill.style.display = (online && cloudMode && currentUser) ? 'inline-block' : 'none';
  }
}

// ==================== REGRAS DE NEGÓCIO & DATAS ====================

function renderAllViews() {
  renderDashboard();
  renderOpenBills();
  renderProperties();
}

function getMonthIndex(year, month) {
  return (Number(year) * 12) + (Number(month) - 1);
}

function isPropertyActiveInMonth(prop, year, month) {
  const targetIdx = getMonthIndex(year, month);
  const startIdx = getMonthIndex(prop.startYear || year, prop.startMonth || month);
  if (targetIdx < startIdx) return false;

  if (prop.status === 'paused' && prop.stopYear && prop.stopMonth) {
    const stopIdx = getMonthIndex(prop.stopYear, prop.stopMonth);
    if (targetIdx >= stopIdx) return false;
  }

  return true;
}

function getBillAmounts(prop, year, month) {
  const key = `${prop.id}_${year}_${month}`;
  const override = monthlyOverrides[key];
  const paymentRecord = payments[key];

  const rent = override && override.rentAmount !== undefined
    ? Number(override.rentAmount) || 0
    : (paymentRecord && paymentRecord.rentAmount !== undefined
      ? Number(paymentRecord.rentAmount) || 0
      : Number(prop.rentAmount) || 0);

  const water = override && override.waterAmount !== undefined
    ? Number(override.waterAmount) || 0
    : (paymentRecord && paymentRecord.waterAmount !== undefined
      ? Number(paymentRecord.waterAmount) || 0
      : Number(prop.waterAmount) || 0);

  const internet = override && override.internetAmount !== undefined
    ? Number(override.internetAmount) || 0
    : (paymentRecord && paymentRecord.internetAmount !== undefined
      ? Number(paymentRecord.internetAmount) || 0
      : Number(prop.internetAmount) || 0);

  return {
    rentAmount: rent,
    waterAmount: water,
    internetAmount: internet,
    totalAmount: rent + water + internet,
    hasOverride: Boolean(override)
  };
}

function formatBillBreakdownHint(amounts) {
  const parts = [];
  if (amounts.waterAmount > 0) parts.push(`Água ${formatCurrency(amounts.waterAmount)}`);
  if (amounts.internetAmount > 0) parts.push(`Net ${formatCurrency(amounts.internetAmount)}`);
  if (amounts.hasOverride && parts.length === 0) parts.push('Ajustado no mês');
  return parts.join(' • ');
}

function getDueDateForMonth(prop, year, month) {
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  const clampedDueDay = Math.min(Math.max(1, parseInt(prop.dueDay, 10) || 1), lastDayOfMonth);
  return new Date(year, month - 1, clampedDueDay);
}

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

// ==================== SELETORES E EVENTOS ====================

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

function populateMonthYearPair(monthElId, yearElId, minOffset, maxOffset, ensureYear = null) {
  const monthSelect = document.getElementById(monthElId);
  const yearSelect = document.getElementById(yearElId);
  if (!monthSelect || !yearSelect) return;

  monthSelect.innerHTML = MONTH_NAMES.map((m, idx) =>
    `<option value="${idx + 1}">${m}</option>`
  ).join('');

  const currentYearNow = new Date().getFullYear();
  let minYear = currentYearNow - minOffset;
  let maxYear = currentYearNow + maxOffset;
  if (ensureYear && ensureYear < minYear) minYear = ensureYear;
  if (ensureYear && ensureYear > maxYear) maxYear = ensureYear;

  let yearsHtml = '';
  for (let y = minYear; y <= maxYear; y++) {
    yearsHtml += `<option value="${y}">${y}</option>`;
  }
  yearSelect.innerHTML = yearsHtml;
}

function populateStartMonthYearSelectors(selectedYear = null) {
  populateMonthYearPair('startMonth', 'startYear', 5, 2, selectedYear);
}

function populateStopMonthYearSelectors(selectedYear = null) {
  populateMonthYearPair('pcStopMonth', 'pcStopYear', 2, 2, selectedYear);
}

function switchTab(targetId) {
  document.querySelectorAll('.nav-tab-btn').forEach(b => {
    b.classList.toggle('active', b.getAttribute('data-target') === targetId);
  });
  document.querySelectorAll('.section-panel').forEach(p => {
    p.classList.toggle('active', p.id === targetId);
  });
}

function setupEventListeners() {
  document.querySelectorAll('.nav-tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      switchTab(btn.getAttribute('data-target'));
    });
  });

  const authForm = document.getElementById('authForm');
  if (authForm) {
    authForm.addEventListener('submit', handleAuthSubmit);
  }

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

      persistLandlord();
      showToast('Perfil do locador atualizado com sucesso!');
    });
  }

  const propertyForm = document.getElementById('propertyForm');
  if (propertyForm) {
    propertyForm.addEventListener('submit', handleSaveProperty);
  }

  const monthValuesForm = document.getElementById('monthValuesForm');
  if (monthValuesForm) {
    monthValuesForm.addEventListener('submit', handleSaveMonthValues);
  }

  const pauseContractForm = document.getElementById('pauseContractForm');
  if (pauseContractForm) {
    pauseContractForm.addEventListener('submit', handlePauseContract);
  }
}

// ==================== PAINEL MENSAL ====================

function renderDashboard() {
  const tableBody = document.getElementById('monthlyRentsTableBody');
  const emptyState = document.getElementById('dashboardEmptyState');
  if (!tableBody) return;

  const activeProperties = properties.filter(prop => isPropertyActiveInMonth(prop, currentYear, currentMonth));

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
    const amounts = getBillAmounts(prop, currentYear, currentMonth);
    const totalAmount = amounts.totalAmount;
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
    const breakdownHint = formatBillBreakdownHint(amounts);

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
        <td>
          <strong>${formatCurrency(totalAmount)}</strong>
          ${breakdownHint ? `<div class="sub-meta">${breakdownHint}</div>` : ''}
        </td>
        <td>${getStatusBadgeHtml(billInfo)}</td>
        <td>
          <div class="action-group">
            ${isPaid 
              ? `<button class="btn btn-secondary btn-sm" onclick="togglePaymentStatus('${prop.id}', false, ${currentYear}, ${currentMonth})" title="Desfazer pagamento">↩ Desfazer</button>`
              : `<button class="btn btn-success btn-sm" onclick="togglePaymentStatus('${prop.id}', true, ${currentYear}, ${currentMonth})" title="Marcar como pago">✓ Pagar</button>`
            }
            <button class="btn btn-secondary btn-sm" onclick="openMonthValuesModal('${prop.id}', ${currentYear}, ${currentMonth})" title="Alterar Água/Internet/Aluguel neste mês">
              ✏️ Valores
            </button>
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

function updateStats(expected, received, pending, late) {
  document.getElementById('statTotalExpected').textContent = formatCurrency(expected);
  document.getElementById('statTotalReceived').textContent = formatCurrency(received);
  document.getElementById('statTotalPending').textContent = formatCurrency(pending);
  document.getElementById('statTotalLate').textContent = formatCurrency(late);
}

// ==================== CONTAS EM ABERTO ====================

function getAllOpenBills() {
  const now = new Date();
  const currentMonthIdx = getMonthIndex(now.getFullYear(), now.getMonth() + 1);
  const openItems = [];

  properties.forEach(prop => {
    const startIdx = getMonthIndex(prop.startYear || now.getFullYear(), prop.startMonth || (now.getMonth() + 1));
    if (startIdx > currentMonthIdx) return;

    for (let idx = startIdx; idx <= currentMonthIdx; idx++) {
      const year = Math.floor(idx / 12);
      const month = (idx % 12) + 1;
      if (!isPropertyActiveInMonth(prop, year, month)) continue;

      const billInfo = getBillInfo(prop, year, month);
      if (billInfo.status !== 'paid') {
        const amounts = getBillAmounts(prop, year, month);
        openItems.push({
          prop,
          year,
          month,
          amounts,
          amount: amounts.totalAmount,
          ...billInfo
        });
      }
    }
  });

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

function renderOpenBills() {
  const allOpen = getAllOpenBills();
  const lateItems = allOpen.filter(item => item.status === 'late');
  const pendingItems = allOpen.filter(item => item.status === 'pending');

  document.getElementById('countOpenAll').textContent = allOpen.length;
  document.getElementById('countOpenLate').textContent = lateItems.length;
  document.getElementById('countOpenPending').textContent = pendingItems.length;

  const totalOpen = allOpen.reduce((sum, item) => sum + item.amount, 0);
  const totalLate = lateItems.reduce((sum, item) => sum + item.amount, 0);
  const totalPending = pendingItems.reduce((sum, item) => sum + item.amount, 0);

  document.getElementById('statOpenTotal').textContent = formatCurrency(totalOpen);
  document.getElementById('statOpenLate').textContent = formatCurrency(totalLate);
  document.getElementById('statOpenPending').textContent = formatCurrency(totalPending);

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
    const { prop, year, month, amount, amounts } = item;
    const mesAno = `${getMonthName(month)}/${year}`;
    const dueDateStr = formatDateShort(item.dueDate);
    const breakdownHint = formatBillBreakdownHint(amounts);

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
        <td>
          <strong>${formatCurrency(amount)}</strong>
          ${breakdownHint ? `<div class="sub-meta">${breakdownHint}</div>` : ''}
        </td>
        <td>${getStatusBadgeHtml(item)}</td>
        <td>
          <div class="action-group">
            <button class="btn btn-success btn-sm" onclick="togglePaymentStatus('${prop.id}', true, ${year}, ${month})" title="Marcar este mês como pago">✓ Pagar</button>
            <button class="btn btn-secondary btn-sm" onclick="openMonthValuesModal('${prop.id}', ${year}, ${month})" title="Ajustar Água/Internet deste mês">✏️ Valores</button>
            <button class="btn btn-whatsapp btn-sm" onclick="openBillingModal('${prop.id}', ${year}, ${month})" title="Gerar cobrança deste mês">💬 Cobrar</button>
            <button class="btn btn-primary btn-sm" onclick="openReceiptModal('${prop.id}', ${year}, ${month})" title="Gerar recibo deste mês">🧾 Recibo</button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

// ==================== PAGAMENTOS & AJUSTES MENSAIS ====================

function togglePaymentStatus(propId, markAsPaid, targetYear = currentYear, targetMonth = currentMonth) {
  const paymentKey = `${propId}_${targetYear}_${targetMonth}`;
  const prop = properties.find(p => p.id === propId);

  if (markAsPaid && prop) {
    const amounts = getBillAmounts(prop, targetYear, targetMonth);
    const record = {
      status: 'paid',
      paidDate: new Date().toISOString(),
      rentAmount: amounts.rentAmount,
      waterAmount: amounts.waterAmount,
      internetAmount: amounts.internetAmount
    };
    payments[paymentKey] = record;
    persistPayment(paymentKey, record);
    showToast(`Pagamento de ${getMonthName(targetMonth)}/${targetYear} registrado!`);
  } else {
    delete payments[paymentKey];
    persistPayment(paymentKey, null);
    showToast(`Pagamento de ${getMonthName(targetMonth)}/${targetYear} desfeito.`);
  }
  renderDashboard();
  renderOpenBills();
}

function openMonthValuesModal(propId, targetYear, targetMonth) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const amounts = getBillAmounts(prop, targetYear, targetMonth);
  document.getElementById('mvPropId').value = propId;
  document.getElementById('mvYear').value = targetYear;
  document.getElementById('mvMonth').value = targetMonth;
  document.getElementById('mvSubtitle').textContent = `${prop.propertyName} — ${getMonthName(targetMonth)}/${targetYear}`;
  document.getElementById('mvRentAmount').value = amounts.rentAmount;
  document.getElementById('mvWaterAmount').value = amounts.waterAmount > 0 ? amounts.waterAmount : '';
  document.getElementById('mvInternetAmount').value = amounts.internetAmount > 0 ? amounts.internetAmount : '';
  document.getElementById('mvApplyToFuture').checked = false;

  document.getElementById('monthValuesModal').classList.add('open');
}

function handleSaveMonthValues(e) {
  e.preventDefault();
  const propId = document.getElementById('mvPropId').value;
  const targetYear = parseInt(document.getElementById('mvYear').value, 10);
  const targetMonth = parseInt(document.getElementById('mvMonth').value, 10);
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const newRent = parseFloat(document.getElementById('mvRentAmount').value) || 0;
  const newWater = parseFloat(document.getElementById('mvWaterAmount').value) || 0;
  const newInternet = parseFloat(document.getElementById('mvInternetAmount').value) || 0;
  const applyToFuture = document.getElementById('mvApplyToFuture').checked;

  const key = `${propId}_${targetYear}_${targetMonth}`;
  monthlyOverrides[key] = {
    rentAmount: newRent,
    waterAmount: newWater,
    internetAmount: newInternet
  };
  const overrideKeysToPersist = [key];

  if (payments[key] && payments[key].status === 'paid') {
    payments[key] = {
      ...payments[key],
      rentAmount: newRent,
      waterAmount: newWater,
      internetAmount: newInternet
    };
    persistPayment(key, payments[key]);
  }

  if (applyToFuture) {
    const startIdx = getMonthIndex(prop.startYear || targetYear, prop.startMonth || targetMonth);
    const targetIdx = getMonthIndex(targetYear, targetMonth);

    for (let idx = startIdx; idx < targetIdx; idx++) {
      const y = Math.floor(idx / 12);
      const m = (idx % 12) + 1;
      const prevKey = `${propId}_${y}_${m}`;
      if (!monthlyOverrides[prevKey] && !payments[prevKey]) {
        monthlyOverrides[prevKey] = {
          rentAmount: Number(prop.rentAmount) || 0,
          waterAmount: Number(prop.waterAmount) || 0,
          internetAmount: Number(prop.internetAmount) || 0
        };
        overrideKeysToPersist.push(prevKey);
      }
    }

    prop.rentAmount = newRent;
    prop.waterAmount = newWater;
    prop.internetAmount = newInternet;
    persistProperty(prop);
    showToast(`Valores atualizados para ${getMonthName(targetMonth)}/${targetYear} e próximos meses!`);
  } else {
    showToast(`Valores ajustados somente para ${getMonthName(targetMonth)}/${targetYear}!`);
  }

  persistOverridesBatch(overrideKeysToPersist);
  closeModal('monthValuesModal');
  renderAllViews();
}

// ==================== CONTRATOS & IMÓVEIS ====================

function openPauseContractModal(propId) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const now = new Date();
  const defaultYear = now.getFullYear();
  const defaultMonth = now.getMonth() + 1;

  populateStopMonthYearSelectors(defaultYear);
  document.getElementById('pcPropId').value = propId;
  document.getElementById('pcSubtitle').textContent = `${prop.propertyName} (${prop.tenantName})`;
  document.getElementById('pcStopMonth').value = defaultMonth;
  document.getElementById('pcStopYear').value = defaultYear;

  document.getElementById('pauseContractModal').classList.add('open');
}

function handlePauseContract(e) {
  e.preventDefault();
  const propId = document.getElementById('pcPropId').value;
  const stopMonth = parseInt(document.getElementById('pcStopMonth').value, 10);
  const stopYear = parseInt(document.getElementById('pcStopYear').value, 10);

  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  prop.status = 'paused';
  prop.stopMonth = stopMonth;
  prop.stopYear = stopYear;

  persistProperty(prop);
  closeModal('pauseContractModal');
  renderAllViews();
  showToast(`Contrato pausado a partir de ${getMonthName(stopMonth)}/${stopYear}.`);
}

function reactivateContract(propId) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  prop.status = 'active';
  delete prop.stopMonth;
  delete prop.stopYear;

  persistProperty(prop);
  renderAllViews();
  showToast('Contrato reativado!');
}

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
            <th>Inquilino / Status</th>
            <th>Início / Venc.</th>
            <th>Aluguel Base</th>
            <th>Água / Internet</th>
            <th>Ações</th>
          </tr>
        </thead>
        <tbody>
          ${properties.map(p => {
            const startLabel = `${getMonthName(p.startMonth || 1).slice(0, 3)}/${p.startYear || currentYear}`;
            const isPaused = p.status === 'paused' && p.stopYear && p.stopMonth;
            const stopLabel = isPaused
              ? `${getMonthName(p.stopMonth).slice(0, 3)}/${p.stopYear}`
              : '';
            const statusHtml = isPaused
              ? `<span class="badge badge-paused">Encerrado (${stopLabel})</span>`
              : '<span class="badge badge-paid">Ativo</span>';

            return `
            <tr>
              <td><strong>${escapeHtml(p.propertyName)}</strong></td>
              <td>
                <div>${escapeHtml(p.tenantName)}</div>
                <div style="font-size: 0.8rem; color: var(--text-muted); margin-bottom: 0.25rem;">${escapeHtml(p.tenantCpf || 'Sem CPF')}</div>
                ${statusHtml}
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
                  ${isPaused
                    ? `<button class="btn btn-success btn-sm" onclick="reactivateContract('${p.id}')">▶️ Reativar</button>`
                    : `<button class="btn btn-secondary btn-sm" onclick="openPauseContractModal('${p.id}')">⏸️ Encerrar</button>`
                  }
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
  const existing = id ? properties.find(p => p.id === id) : null;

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
    notes: document.getElementById('propNotes').value.trim(),
    status: existing ? (existing.status || 'active') : 'active'
  };

  if (existing && existing.status === 'paused' && existing.stopMonth && existing.stopYear) {
    propData.stopMonth = existing.stopMonth;
    propData.stopYear = existing.stopYear;
  }

  if (id) {
    const idx = properties.findIndex(p => p.id === id);
    if (idx !== -1) properties[idx] = propData;
    showToast('Imóvel atualizado com sucesso!');
  } else {
    properties.push(propData);
    showToast('Imóvel cadastrado com sucesso!');
  }

  persistProperty(propData);
  closeModal('propertyModal');
  renderAllViews();
}

function editProperty(id) {
  openPropertyModal(id);
}

function deleteProperty(id) {
  if (confirm('Tem certeza que deseja excluir este imóvel? Se preferir apenas encerrar um contrato mantendo o histórico, use o botão "Encerrar".')) {
    properties = properties.filter(p => p.id !== id);
    persistDeleteProperty(id);
    renderAllViews();
    showToast('Imóvel removido.');
  }
}

function renderLandlordForm() {
  document.getElementById('landlordName').value = landlord.name || '';
  document.getElementById('landlordCpf').value = landlord.cpf || '';
  document.getElementById('landlordPhone').value = landlord.phone || '';
  document.getElementById('landlordPixType').value = landlord.pixType || 'Chave Aleatória';
  document.getElementById('landlordPixKey').value = landlord.pixKey || '';
  document.getElementById('landlordCity').value = landlord.city || 'São Paulo - SP';
  document.getElementById('landlordCustomMsg').value = landlord.customMessage || '';
}

// ==================== COBRANÇA WHATSAPP & RECIBO PDF ====================

let activeBillingProp = null;

function openBillingModal(propId, targetYear = currentYear, targetMonth = currentMonth) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;
  activeBillingProp = prop;

  const amounts = getBillAmounts(prop, targetYear, targetMonth);
  const monthName = getMonthName(targetMonth);
  const mesAno = `${monthName}/${targetYear}`;
  const dueDate = getDueDateForMonth(prop, targetYear, targetMonth);
  const dataVencimento = formatDateShort(dueDate);

  let msg = landlord.customMessage || 'Olá {inquilino}! Passando para lembrar do aluguel de {mes_ano} referente ao imóvel {imovel}. Valor: {valor}. Vencimento: dia {vencimento}. Chave Pix: {chave_pix} ({titular}).';

  msg = msg.replace(/{inquilino}/g, prop.tenantName)
           .replace(/{mes_ano}/g, mesAno)
           .replace(/{imovel}/g, prop.propertyName)
           .replace(/{valor}/g, formatCurrency(amounts.totalAmount))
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

function openReceiptModal(propId, targetYear = currentYear, targetMonth = currentMonth) {
  const prop = properties.find(p => p.id === propId);
  if (!prop) return;

  const amounts = getBillAmounts(prop, targetYear, targetMonth);
  const waterVal = amounts.waterAmount;
  const internetVal = amounts.internetAmount;
  const totalAmount = amounts.totalAmount;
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
        <td>${formatCurrency(amounts.rentAmount)}</td>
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

function closeModal(modalId) {
  document.getElementById(modalId).classList.remove('open');
}

// ==================== BACKUP & RESTAURAÇÃO ====================

function exportBackup() {
  const backupData = {
    version: '1.3',
    date: new Date().toISOString(),
    landlord,
    properties,
    payments,
    monthlyOverrides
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
  reader.onload = async function(e) {
    try {
      const data = JSON.parse(e.target.result);
      if (data.properties && Array.isArray(data.properties)) {
        const restoredProps = data.properties.map(normalizeProperty);
        const restoredLandlord = data.landlord ? { ...getDefaultLandlord(), ...data.landlord } : getDefaultLandlord();
        const restoredPayments = data.payments || {};
        const restoredOverrides = data.monthlyOverrides || {};

        const userRef = getUserRootRef();
        if (cloudMode && userRef) {
          const ops = [
            { ref: userRef.collection('appData').doc('landlord'), data: cleanUndefined(restoredLandlord) },
            { ref: userRef.collection('appData').doc('meta'), data: { seeded: true } },
            ...restoredProps.map(p => ({ ref: userRef.collection('properties').doc(p.id), data: cleanUndefined(p) })),
            ...Object.entries(restoredPayments).map(([k, v]) => ({ ref: userRef.collection('payments').doc(k), data: cleanUndefined(v) })),
            ...Object.entries(restoredOverrides).map(([k, v]) => ({ ref: userRef.collection('overrides').doc(k), data: cleanUndefined(v) }))
          ];
          await commitBatchOps(ops);
        } else {
          properties = restoredProps;
          landlord = restoredLandlord;
          payments = restoredPayments;
          monthlyOverrides = restoredOverrides;
          saveLocalData();
          renderAllViews();
          renderLandlordForm();
        }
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

// ==================== UTILITÁRIOS DE FORMATAÇÃO ====================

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
