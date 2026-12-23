const API_URL = 'https://script.google.com/macros/s/AKfycbwXDuz1vsyDGJGz_AksZmpoyawW-Xn0jvNH6ZELEgKZwXLsJ1S00Irw18pJ78FsQ7Y0/exec';
const STORAGE_KEY = 'finanzas_corp_movimientos_v3';

let todosLosMovimientos = [];
let porcentajesTarjeta = {};
let chartInstance = null;

// Ícono asignado a cada variable de "Tipo de movimiento"
const ICONOS_TIPO = {
  'Gasto': '↓',
  'Ingreso': '↑',
  'Tarjeta de Crédito': '💳',
  'Crédito': '🏦',
  'Préstamo': '🤝',
  'Suscripción': '🔁',
  'Transferencia': '⇄',
  'Ahorro': '🏛'
};

const TIPOS_DEUDA = ['Crédito', 'Tarjeta de Crédito', 'Préstamo', 'Suscripción'];

const formatCOP = (num) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num || 0);

document.addEventListener('DOMContentLoaded', () => {
  const hoy = new Date();
  const fechaEl = document.getElementById('fecha');
  const filtroMesEl = document.getElementById('filtro-mes');

  if (fechaEl) fechaEl.valueAsDate = hoy;
  if (filtroMesEl) filtroMesEl.value = hoy.toISOString().slice(0, 7);

  const cacheLocal = localStorage.getItem(STORAGE_KEY);
  if (cacheLocal) {
    try {
      todosLosMovimientos = JSON.parse(cacheLocal);
      filtrarYRenderizar();
    } catch (_) {}
  }

  cargarDatos();

  document.getElementById('btn-sync')?.addEventListener('click', cargarDatos);
  document.getElementById('filtro-mes')?.addEventListener('change', filtrarYRenderizar);
  document.getElementById('btn-ver-todo')?.addEventListener('click', () => {
    if (filtroMesEl) filtroMesEl.value = '';
    filtrarYRenderizar();
  });
  document.getElementById('tx-form')?.addEventListener('submit', registrarMovimiento);
  document.getElementById('abono-deuda-form')?.addEventListener('submit', procesarAbonoDeuda);
  document.getElementById('eliminar-deuda-form')?.addEventListener('submit', procesarEliminarDeuda);
  document.getElementById('tipo')?.addEventListener('change', ajustarFormularioPorTipo);
  document.getElementById('btn-quick-salary')?.addEventListener('click', prepararSalarioRapido);
  document.getElementById('btn-pdf')?.addEventListener('click', generarInformePDF);
});

function ajustarFormularioPorTipo() {
  const tipo = document.getElementById('tipo')?.value;
  const grupoDestino = document.getElementById('grupo-destino');
  const labelCuenta = document.getElementById('label-cuenta');
  const categoria = document.getElementById('categoria');
  const cuentaInput = document.getElementById('cuenta');
  const destinoInput = document.getElementById('cuentaDestino');

  if (!tipo || !categoria || !cuentaInput) return;

  if (tipo === 'Transferencia') {
    grupoDestino?.classList.remove('hidden');
    if (labelCuenta) labelCuenta.textContent = 'Cuenta Origen';
    categoria.value = 'Transferencia Interna';
  } else {
    grupoDestino?.classList.add('hidden');
    if (destinoInput) destinoInput.value = '';
    if (labelCuenta) {
      labelCuenta.textContent = TIPOS_DEUDA.includes(tipo)
        ? `Nombre / Referencia (${tipo})`
        : 'Cuenta';
    }
  }

  if (tipo === 'Tarjeta de Crédito' && !cuentaInput.value.toLowerCase().includes('tarjeta')) {
    cuentaInput.placeholder = 'Ej: Tarjeta Crédito Nu / Visa';
  } else if (tipo === 'Crédito' || tipo === 'Préstamo') {
    cuentaInput.placeholder = 'Ej: Crédito Moto, Préstamo Personal';
  } else if (tipo === 'Suscripción') {
    categoria.value = 'Suscripciones Digitales';
    cuentaInput.placeholder = 'Ej: Plan Anual / Suscripción';
  }
  if (tipo === 'Crédito') categoria.value = 'Pago de Crédito/Deuda';
  if (tipo === 'Ahorro') categoria.value = 'Ahorro/Inversión';
}

function prepararSalarioRapido() {
  const tipoEl = document.getElementById('tipo');
  if (!tipoEl) return;
  tipoEl.value = 'Ingreso';
  ajustarFormularioPorTipo();
  document.getElementById('categoria').value = 'Salario';
  document.getElementById('cuenta').value = 'Bancolombia';
  document.getElementById('estado').value = 'Recibido';
  document.getElementById('descripcion').value = 'Pago de salario';
  document.getElementById('monto')?.focus();
}

function cargarDatosJSONP() {
  return new Promise((resolve, reject) => {
    const callbackName = 'cb_sheets_' + Date.now() + '_' + Math.floor(Math.random() * 1000);
    const script = document.createElement('script');
    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error('Tiempo de espera agotado en JSONP'));
    }, 10000);

    function cleanup() {
      clearTimeout(timeout);
      delete window[callbackName];
      if (script.parentNode) script.parentNode.removeChild(script);
    }

    window[callbackName] = (json) => {
      cleanup();
      resolve(json);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error('Error cargando script JSONP'));
    };

    const sep = API_URL.includes('?') ? '&' : '?';
    script.src = `${API_URL}${sep}callback=${callbackName}&_=${Date.now()}`;
    document.body.appendChild(script);
  });
}

async function cargarDatos() {
  const statusEl = document.getElementById('sync-status');
  if (statusEl) statusEl.textContent = 'Sincronizando...';

  try {
    let json = null;

    try {
      const res = await fetch(API_URL, { cache: 'no-store' });
      if (res.ok) json = await res.json();
    } catch (_) {
      json = await cargarDatosJSONP();
    }

    if (json && json.status === 'ok' && Array.isArray(json.data)) {
      todosLosMovimientos = json.data;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
      filtrarYRenderizar();
      if (statusEl) statusEl.textContent = 'En línea con Sheets';
    } else {
      throw new Error('Respuesta inválida');
    }
  } catch (err) {
    console.warn('Error de conexión con Apps Script:', err);
    if (statusEl) statusEl.textContent = 'Modo local (revisa permisos Apps Script)';
    filtrarYRenderizar();
  }
}

async function enviarPayloadANube(payload) {
  try {
    await fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
  } catch (_) {}
}

async function registrarMovimiento(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit');
  const statusEl = document.getElementById('sync-status');

  const nuevoMov = {
    ID: 'LOCAL-' + Date.now().toString().slice(-4),
    Fecha: document.getElementById('fecha').value,
    Tipo: document.getElementById('tipo').value,
    Categoría: document.getElementById('categoria').value,
    Cuenta: document.getElementById('cuenta').value.trim(),
    'Cuenta Destino': document.getElementById('cuentaDestino').value,
    Monto: Number(document.getElementById('monto').value) || 0,
    'Estado / Cuotas': document.getElementById('estado').value.trim(),
    Descripción: document.getElementById('descripcion').value.trim()
  };

  todosLosMovimientos.push(nuevoMov);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));

  const filtroMesEl = document.getElementById('filtro-mes');
  if (filtroMesEl && nuevoMov.Fecha && nuevoMov.Fecha.length >= 7) {
    filtroMesEl.value = nuevoMov.Fecha.slice(0, 7);
  }
  filtrarYRenderizar();

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Guardando en Sheets...';
  }
  if (statusEl) statusEl.textContent = 'Enviando a la nube...';

  await enviarPayloadANube({
    fecha: nuevoMov.Fecha,
    tipo: nuevoMov.Tipo,
    categoria: nuevoMov.Categoría,
    cuenta: nuevoMov.Cuenta,
    cuentaDestino: nuevoMov['Cuenta Destino'],
    monto: nuevoMov.Monto,
    estado: nuevoMov['Estado / Cuotas'],
    descripcion: nuevoMov.Descripción
  });

  document.getElementById('tx-form')?.reset();
  const fechaEl = document.getElementById('fecha');
  if (fechaEl) fechaEl.valueAsDate = new Date();
  ajustarFormularioPorTipo();

  if (btn) {
    btn.disabled = false;
    btn.textContent = 'Guardar y actualizar';
  }
  if (statusEl) statusEl.textContent = 'Actualizado en pantalla';
}

function calcularDeudasYFacturas(todos) {
  const saldosTarjetas = {};
  const deudasPorClave = {};

  todos.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const tipo = m.Tipo;
    const nombre = (m.Cuenta || 'Sin nombre').trim();
    const estado = String(m['Estado / Cuotas'] || '').toLowerCase();
    const desc = m.Descripción || '';

    if (tipo === 'Tarjeta de Crédito') {
      if (estado.includes('abono') || estado.includes('pago')) {
        saldosTarjetas[nombre] = Math.max(0, (saldosTarjetas[nombre] || 0) - monto);
      } else {
        saldosTarjetas[nombre] = (saldosTarjetas[nombre] || 0) + monto;
      }
    }

    if (TIPOS_DEUDA.includes(tipo) && tipo !== 'Tarjeta de Crédito') {
      const clave = `${tipo}::${nombre}`;
      const esAbono =
        estado.includes('abono') ||
        (m.Categoría === 'Pago de Crédito/Deuda' && Boolean(deudasPorClave[clave]));

      if (esAbono && deudasPorClave[clave]) {
        deudasPorClave[clave].saldo = Math.max(0, deudasPorClave[clave].saldo - monto);
      } else if (!esAbono) {
        if (!deudasPorClave[clave]) {
          deudasPorClave[clave] = {
            clave,
            tipo,
            nombre,
            saldo: 0,
            descripcion: desc || estado || tipo
          };
        }
        deudasPorClave[clave].saldo += monto;
        if (desc) deudasPorClave[clave].descripcion = desc;
      }
    }
  });

  const deudasActivas = Object.values(deudasPorClave).filter(d => d.saldo > 0);
  return { saldosTarjetas, deudasActivas };
}

async function procesarAbonoDeuda(e) {
  e.preventDefault();
  const selectDeuda = document.getElementById('deuda-select');
  const clave = selectDeuda?.value;
  const montoAbono = Number(document.getElementById('abono-monto')?.value) || 0;
  const cuentaOrigen = document.getElementById('abono-cuenta')?.value || 'Efectivo';

  if (!clave || montoAbono <= 0) {
    alert('Selecciona una deuda válida y un monto mayor a 0.');
    return;
  }

  const [tipoDeuda, nombreDeuda] = clave.split('::');
  const hoyStr = new Date().toISOString().slice(0, 10);

  const abonoMov = {
    ID: 'LOCAL-' + Date.now().toString().slice(-4),
    Fecha: hoyStr,
    Tipo: tipoDeuda,
    Categoría: 'Pago de Crédito/Deuda',
    Cuenta: nombreDeuda,
    'Cuenta Destino': '',
    Monto: montoAbono,
    'Estado / Cuotas': `Abono desde ${cuentaOrigen}`,
    Descripción: `Abono a ${nombreDeuda} (${cuentaOrigen})`
  };

  todosLosMovimientos.push(abonoMov);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
  filtrarYRenderizar();

  const abonoMontoEl = document.getElementById('abono-monto');
  if (abonoMontoEl) abonoMontoEl.value = '';
  const statusEl = document.getElementById('sync-status');
  if (statusEl) statusEl.textContent = 'Abono aplicado';

  await enviarPayloadANube({
    fecha: abonoMov.Fecha,
    tipo: abonoMov.Tipo,
    categoria: abonoMov.Categoría,
    cuenta: abonoMov.Cuenta,
    cuentaDestino: '',
    monto: abonoMov.Monto,
    estado: abonoMov['Estado / Cuotas'],
    descripcion: abonoMov.Descripción
  });
}

async function procesarEliminarDeuda(e) {
  e.preventDefault();
  const selectEliminar = document.getElementById('eliminar-deuda-select');
  const clave = selectEliminar?.value;

  if (!clave) {
    alert('No hay ninguna deuda seleccionada para eliminar.');
    return;
  }

  const [tipoDeuda, nombreDeuda] = clave.split('::');

  todosLosMovimientos = todosLosMovimientos.filter(m => {
    const mismoTipo = m.Tipo === tipoDeuda;
    const mismoNombre = String(m.Cuenta || '').trim() === nombreDeuda;
    return !(mismoTipo && mismoNombre);
  });

  localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
  filtrarYRenderizar();
  const statusEl = document.getElementById('sync-status');
  if (statusEl) statusEl.textContent = `Deuda "${nombreDeuda}" eliminada`;

  await enviarPayloadANube({
    action: 'delete_debt',
    tipo: tipoDeuda,
    cuenta: nombreDeuda
  });
}

function filtrarYRenderizar() {
  const mesSeleccionado = document.getElementById('filtro-mes')?.value;
  const filtrados = mesSeleccionado
    ? todosLosMovimientos.filter(m => String(m.Fecha || '').startsWith(mesSeleccionado))
    : todosLosMovimientos;

  actualizarUI(filtrados, todosLosMovimientos);
}

function actualizarUI(movimientosMes, todos) {
  let ingresos = 0, gastosMes = 0, ahorrosMes = 0;
  const gastosPorCategoria = {};
  const listaGastosMes = [];

  movimientosMes.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const tipo = m.Tipo;

    if (tipo === 'Ingreso') {
      ingresos += monto;
    } else if (tipo === 'Ahorro') {
      ahorrosMes += monto;
    } else if (['Gasto', 'Suscripción', 'Tarjeta de Crédito', 'Crédito', 'Préstamo'].includes(tipo)) {
      gastosMes += monto;
      const cat = m.Categoría || tipo;
      gastosPorCategoria[cat] = (gastosPorCategoria[cat] || 0) + monto;
      listaGastosMes.push(m);
    }
  });

  const { saldosTarjetas, deudasActivas } = calcularDeudasYFacturas(todos);
  const totalTarjetas = Object.values(saldosTarjetas).reduce((a, b) => a + b, 0);
  const totalDeudas = deudasActivas.reduce((a, b) => a + b.saldo, 0);
  const deudasGenerales = totalDeudas + totalTarjetas;

  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  };

  setText('icon-total-ingresos', formatCOP(ingresos));
  setText('icon-total-gastos', formatCOP(gastosMes));
  setText('kpi-deudas', formatCOP(deudasGenerales));
  setText('kpi-balance', formatCOP(ingresos - gastosMes - ahorrosMes));
  setText('tabla-total', formatCOP(gastosMes));
  setText('deudas-total', formatCOP(totalDeudas));

  renderTableroTipos(movimientosMes);
  renderTarjetasCredito(saldosTarjetas);
  renderDeudasConIconoYSelectores(deudasActivas);
  renderTablaGastos(listaGastosMes);
  renderListaGeneral(movimientosMes);
  renderGrafico(gastosPorCategoria);
}

function renderTableroTipos(movimientosMes) {
  const board = document.getElementById('type-icons-board');
  if (!board) return;

  const totalesPorTipo = {};
  Object.keys(ICONOS_TIPO).forEach(t => {
    totalesPorTipo[t] = 0;
  });

  movimientosMes.forEach(m => {
    const tipo = m.Tipo;
    const monto = Number(m.Monto) || 0;
    if (Object.prototype.hasOwnProperty.call(totalesPorTipo, tipo)) {
      totalesPorTipo[tipo] += monto;
    }
  });

  board.innerHTML = '';
  Object.entries(ICONOS_TIPO).forEach(([tipo, icono]) => {
    const card = document.createElement('div');
    card.className = 'type-icon-card';
    card.innerHTML = `
      <div class="type-badge-symbol" aria-hidden="true">${icono}</div>
      <div class="type-icon-meta">
        <span>${tipo}</span>
        <strong>${formatCOP(totalesPorTipo[tipo])}</strong>
      </div>
    `;
    board.appendChild(card);
  });
}

function renderTarjetasCredito(saldosTarjetas) {
  const container = document.getElementById('credit-cards-container');
  if (!container) return;
  container.innerHTML = '';

  const tarjetas = Object.entries(saldosTarjetas).filter(([_, saldo]) => saldo > 0);
  if (tarjetas.length === 0) {
    container.innerHTML = '<p><small>No tienes saldo pendiente en tarjetas de crédito. Selecciona <strong>Tarjeta de Crédito</strong> en Nuevo Movimiento para agregar una.</small></p>';
    return;
  }

  tarjetas.forEach(([nombreTarjeta, saldoPendiente], idx) => {
    const pct = porcentajesTarjeta[nombreTarjeta] ?? 100;
    const montoAPagar = Math.round((saldoPendiente * pct) / 100);

    const cardEl = document.createElement('div');
    cardEl.className = 'cc-visual';
    cardEl.innerHTML = `
      <div class="cc-top">
        <span class="cc-chip"></span>
        <strong>${nombreTarjeta}</strong>
        <span>•••• ${String(1000 + idx * 1234).slice(-4)}</span>
      </div>
      <div class="cc-amount-box">
        <small>Valor a pagar (${pct}% seleccionado)</small>
        <strong id="cc-pay-val-${idx}">${formatCOP(montoAPagar)}</strong>
        <small>Deuda total en tarjeta: ${formatCOP(saldoPendiente)}</small>
      </div>
      <div class="cc-slider-box" data-html2canvas-ignore="true">
        <div class="cc-slider-header">
          <span>Porcentaje a pagar:</span>
          <strong id="cc-pct-label-${idx}">${pct}%</strong>
        </div>
        <input type="range" min="0" max="100" step="5" value="${pct}" id="cc-range-${idx}" />
      </div>
      <button type="button" class="btn-pay-cc" id="cc-btn-${idx}" data-html2canvas-ignore="true">
        Abonar ${formatCOP(montoAPagar)} (${pct}%)
      </button>
    `;

    container.appendChild(cardEl);

    const rangeEl = document.getElementById(`cc-range-${idx}`);
    rangeEl?.addEventListener('input', (ev) => {
      const nuevoPct = Number(ev.target.value);
      porcentajesTarjeta[nombreTarjeta] = nuevoPct;
      const nuevoMonto = Math.round((saldoPendiente * nuevoPct) / 100);
      document.getElementById(`cc-pct-label-${idx}`).textContent = `${nuevoPct}%`;
      document.getElementById(`cc-pay-val-${idx}`).textContent = formatCOP(nuevoMonto);
      const btnPay = document.getElementById(`cc-btn-${idx}`);
      if (btnPay) {
        btnPay.textContent = `Abonar ${formatCOP(nuevoMonto)} (${nuevoPct}%)`;
        btnPay.onclick = () => registrarAbonoTarjeta(nombreTarjeta, nuevoMonto, nuevoPct);
      }
    });

    const btnPayInit = document.getElementById(`cc-btn-${idx}`);
    if (btnPayInit) {
      btnPayInit.onclick = () => registrarAbonoTarjeta(nombreTarjeta, montoAPagar, pct);
    }
  });
}

function renderDeudasConIconoYSelectores(deudasActivas) {
  const grid = document.getElementById('debt-icons-grid');
  const selectAbono = document.getElementById('deuda-select');
  const selectEliminar = document.getElementById('eliminar-deuda-select');
  if (!grid || !selectAbono || !selectEliminar) return;

  const prevAbono = selectAbono.value;
  const prevEliminar = selectEliminar.value;

  grid.innerHTML = '';
  selectAbono.innerHTML = '';
  selectEliminar.innerHTML = '';

  if (deudasActivas.length === 0) {
    grid.innerHTML = '<p><small>No hay deudas activas registradas. Registra un <strong>Crédito</strong>, <strong>Préstamo</strong> o <strong>Suscripción</strong> arriba para ver su ícono de deuda.</small></p>';
    selectAbono.innerHTML = '<option value="">No hay deudas pendientes</option>';
    selectEliminar.innerHTML = '<option value="">No hay deudas para eliminar</option>';
    return;
  }

  deudasActivas.forEach((deuda) => {
    const icono = ICONOS_TIPO[deuda.tipo] || '⚖';
    const card = document.createElement('div');
    card.className = 'debt-visual-card';
    card.innerHTML = `
      <div class="debt-icon-badge" aria-hidden="true">${icono}</div>
      <div class="debt-meta">
        <strong>[${deuda.tipo}] ${deuda.nombre}</strong>
        <span>${formatCOP(deuda.saldo)}</span>
        <small>${deuda.descripcion}</small>
      </div>
    `;
    grid.appendChild(card);

    const optA = document.createElement('option');
    optA.value = deuda.clave;
    optA.textContent = `${icono} [${deuda.tipo}] ${deuda.nombre} — ${formatCOP(deuda.saldo)}`;
    selectAbono.appendChild(optA);

    const optE = document.createElement('option');
    optE.value = deuda.clave;
    optE.textContent = `${icono} [${deuda.tipo}] ${deuda.nombre} — ${formatCOP(deuda.saldo)}`;
    selectEliminar.appendChild(optE);
  });

  if (prevAbono && Array.from(selectAbono.options).some(o => o.value === prevAbono)) {
    selectAbono.value = prevAbono;
  }
  if (prevEliminar && Array.from(selectEliminar.options).some(o => o.value === prevEliminar)) {
    selectEliminar.value = prevEliminar;
  }
}

async function registrarAbonoTarjeta(nombreTarjeta, montoAbono, pct) {
  if (montoAbono <= 0) {
    alert('Selecciona un porcentaje mayor a 0% para abonar.');
    return;
  }

  const hoyStr = new Date().toISOString().slice(0, 10);
  const abonoMov = {
    ID: 'LOCAL-' + Date.now().toString().slice(-4),
    Fecha: hoyStr,
    Tipo: 'Tarjeta de Crédito',
    Categoría: 'Pago de Crédito/Deuda',
    Cuenta: nombreTarjeta,
    'Cuenta Destino': '',
    Monto: montoAbono,
    'Estado / Cuotas': `Abono ${pct}%`,
    Descripción: `Pago del ${pct}% a ${nombreTarjeta}`
  };

  todosLosMovimientos.push(abonoMov);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
  filtrarYRenderizar();

  await enviarPayloadANube({
    fecha: abonoMov.Fecha,
    tipo: abonoMov.Tipo,
    categoria: abonoMov.Categoría,
    cuenta: abonoMov.Cuenta,
    cuentaDestino: '',
    monto: abonoMov.Monto,
    estado: abonoMov['Estado / Cuotas'],
    descripcion: abonoMov.Descripción
  });
}

function renderTablaGastos(gastos) {
  const tbody = document.getElementById('gastos-tbody');
  if (!tbody) return;
  tbody.innerHTML = '';

  if (gastos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">No hay gastos registrados en este mes.</td></tr>';
    return;
  }

  [...gastos].reverse().forEach(g => {
    const icono = ICONOS_TIPO[g.Tipo] || '•';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${g.Fecha}</td>
      <td>${icono} <strong>${g.Tipo}</strong> · ${g.Categoría}${g.Descripción ? '<br><small>' + g.Descripción + '</small>' : ''}</td>
      <td>${g.Cuenta}</td>
      <td>${g['Estado / Cuotas'] || '-'}</td>
      <td><strong>${formatCOP(g.Monto)}</strong></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderListaGeneral(movimientos) {
  const list = document.getElementById('tx-list');
  if (!list) return;
  list.innerHTML = '';

  if (movimientos.length === 0) {
    list.innerHTML = '<li><small>Sin movimientos registrados en el mes seleccionado.</small></li>';
    return;
  }

  [...movimientos].reverse().forEach(m => {
    const icono = ICONOS_TIPO[m.Tipo] || '•';
    const li = document.createElement('li');
    li.className = 'tx-item';
    const signo = m.Tipo === 'Ingreso' ? '+' : (m.Tipo === 'Transferencia' ? '⇄ ' : '-');
    const rutaCuenta = m.Tipo === 'Transferencia' && m['Cuenta Destino']
      ? `${m.Cuenta} → ${m['Cuenta Destino']}`
      : m.Cuenta;

    li.innerHTML = `
      <div class="tx-info">
        <strong>${icono} [${m.Tipo}] ${m.Categoría} ${m.Descripción ? '· ' + m.Descripción : ''}</strong>
        <small>${m.Fecha} · ${rutaCuenta} ${m['Estado / Cuotas'] ? '· ' + m['Estado / Cuotas'] : ''}</small>
      </div>
      <span class="tx-amount ${m.Tipo}">${signo}${formatCOP(m.Monto)}</span>
    `;
    list.appendChild(li);
  });
}

function renderGrafico(categorias) {
  const canvas = document.getElementById('expenseChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (chartInstance) chartInstance.destroy();

  chartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: Object.keys(categorias),
      datasets: [{
        data: Object.values(categorias),
        backgroundColor: ['#0f2942', '#b91c1c', '#0369a1', '#1b6b51', '#6d28d9', '#d97706', '#475569']
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'right' } }
    }
  });
}

function generarInformePDF() {
  const mes = document.getElementById('filtro-mes')?.value || 'general';
  const elemento = document.getElementById('report-area');
  if (!elemento || typeof html2pdf === 'undefined') return;

  const opciones = {
    margin: 0.4,
    filename: `Informe_Finanzas_${mes}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
  };

  html2pdf().set(opciones).from(elemento).save();
}
