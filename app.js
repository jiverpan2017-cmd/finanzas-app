const API_URL = 'https://script.google.com/macros/s/AKfycbzVlw4FtoxEGapnqyFjGoKvBPx6fVuuMIwHTI9gTu6zm1R0ym1QjDQE45l8LYFy-HBY/exec';
const STORAGE_KEY = 'finanzas_pro_movimientos_v1';

let todosLosMovimientos = [];
let porcentajesTarjeta = {};
let chartInstance = null;

const formatCOP = (num) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num || 0);

document.addEventListener('DOMContentLoaded', () => {
  const hoy = new Date();
  document.getElementById('fecha').valueAsDate = hoy;
  document.getElementById('filtro-mes').value = hoy.toISOString().slice(0, 7);

  // Cargar respaldo local primero para respuesta inmediata
  const cacheLocal = localStorage.getItem(STORAGE_KEY);
  if (cacheLocal) {
    try {
      todosLosMovimientos = JSON.parse(cacheLocal);
      filtrarYRenderizar();
    } catch (_) {}
  }

  cargarDatos();

  document.getElementById('btn-sync').addEventListener('click', cargarDatos);
  document.getElementById('filtro-mes').addEventListener('change', filtrarYRenderizar);
  document.getElementById('tx-form').addEventListener('submit', registrarMovimiento);
  document.getElementById('tipo').addEventListener('change', ajustarFormularioPorTipo);
  document.getElementById('btn-quick-salary').addEventListener('click', prepararSalarioRapido);
  document.getElementById('btn-pdf').addEventListener('click', generarInformePDF);
});

function ajustarFormularioPorTipo() {
  const tipo = document.getElementById('tipo').value;
  const grupoDestino = document.getElementById('grupo-destino');
  const labelCuenta = document.getElementById('label-cuenta');
  const categoria = document.getElementById('categoria');
  const cuentaInput = document.getElementById('cuenta');

  if (tipo === 'Transferencia') {
    grupoDestino.classList.remove('hidden');
    labelCuenta.textContent = 'Cuenta Origen';
    categoria.value = 'Transferencia Interna';
  } else {
    grupoDestino.classList.add('hidden');
    document.getElementById('cuentaDestino').value = '';
    labelCuenta.textContent = tipo === 'Tarjeta de Crédito' ? 'Nombre de Tarjeta' : 'Cuenta';
  }

  if (tipo === 'Tarjeta de Crédito' && !cuentaInput.value.toLowerCase().includes('tarjeta')) {
    cuentaInput.placeholder = 'Ej: Tarjeta Crédito Nu / Visa';
  }
  if (tipo === 'Suscripción') categoria.value = 'Suscripciones Digitales';
  if (tipo === 'Crédito') categoria.value = 'Pago de Crédito/Deuda';
  if (tipo === 'Ahorro') categoria.value = 'Ahorro/Inversión';
}

function prepararSalarioRapido() {
  document.getElementById('tipo').value = 'Ingreso';
  ajustarFormularioPorTipo();
  document.getElementById('categoria').value = 'Salario';
  document.getElementById('cuenta').value = 'Bancolombia';
  document.getElementById('estado').value = 'Recibido';
  document.getElementById('descripcion').value = 'Pago de salario';
  document.getElementById('monto').focus();
}

async function cargarDatos() {
  const statusEl = document.getElementById('sync-status');
  statusEl.textContent = 'Sincronizando...';

  try {
    const res = await fetch(API_URL, { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const json = await res.json();

    if (json.status === 'ok' && Array.isArray(json.data)) {
      todosLosMovimientos = json.data;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
      filtrarYRenderizar();
      statusEl.textContent = 'En línea con Sheets';
    } else {
      throw new Error('Respuesta inválida');
    }
  } catch (err) {
    console.warn('Error de conexión con Apps Script:', err);
    statusEl.textContent = 'Modo local (revisa permisos Apps Script)';
    filtrarYRenderizar();
  }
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

  // 1. Actualizar interfaz y caché al instante
  todosLosMovimientos.push(nuevoMov);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(todosLosMovimientos));
  filtrarYRenderizar();

  // Seleccionar automáticamente el mes del movimiento registrado para que se vea ahí mismo
  if (nuevoMov.Fecha && nuevoMov.Fecha.length >= 7) {
    document.getElementById('filtro-mes').value = nuevoMov.Fecha.slice(0, 7);
    filtrarYRenderizar();
  }

  btn.disabled = true;
  btn.textContent = 'Guardando en Sheets...';
  statusEl.textContent = 'Enviando a la nube...';

  const payload = {
    fecha: nuevoMov.Fecha,
    tipo: nuevoMov.Tipo,
    categoria: nuevoMov.Categoría,
    cuenta: nuevoMov.Cuenta,
    cuentaDestino: nuevoMov['Cuenta Destino'],
    monto: nuevoMov.Monto,
    estado: nuevoMov['Estado / Cuotas'],
    descripcion: nuevoMov.Descripción
  };

  try {
    await fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });
    statusEl.textContent = 'Guardado (verificando hoja...)';
    setTimeout(cargarDatos, 2000);
  } catch (err) {
    statusEl.textContent = 'Guardado local (error de red)';
  } finally {
    document.getElementById('tx-form').reset();
    document.getElementById('fecha').valueAsDate = new Date();
    ajustarFormularioPorTipo();
    btn.disabled = false;
    btn.textContent = 'Guardar y actualizar';
  }
}

function filtrarYRenderizar() {
  const mesSeleccionado = document.getElementById('filtro-mes').value;
  const filtrados = mesSeleccionado
    ? todosLosMovimientos.filter(m => String(m.Fecha || '').startsWith(mesSeleccionado))
    : todosLosMovimientos;

  actualizarUI(filtrados, todosLosMovimientos);
}

function actualizarUI(movimientosMes, todos) {
  let ingresos = 0, salidas = 0, ahorros = 0;
  const gastosPorCategoria = {};
  const listaGastosMes = [];

  movimientosMes.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const tipo = m.Tipo;

    if (tipo === 'Ingreso') {
      ingresos += monto;
    } else if (tipo === 'Ahorro') {
      ahorros += monto;
    } else if (['Gasto', 'Suscripción', 'Tarjeta de Crédito', 'Crédito'].includes(tipo)) {
      salidas += monto;
      const cat = m.Categoría || tipo;
      gastosPorCategoria[cat] = (gastosPorCategoria[cat] || 0) + monto;
      listaGastosMes.push(m);
    }
  });

  // Calcular deudas y tarjetas de crédito sobre el historial acumulado
  const saldosTarjetas = {};
  const deudasLista = [];
  let totalDeudasActivas = 0;

  todos.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const tipo = m.Tipo;
    const cuenta = m.Cuenta || 'Tarjeta sin nombre';
    const estado = String(m['Estado / Cuotas'] || '').toLowerCase();

    if (tipo === 'Tarjeta de Crédito') {
      if (estado.includes('abono') || estado.includes('pago')) {
        saldosTarjetas[cuenta] = Math.max(0, (saldosTarjetas[cuenta] || 0) - monto);
      } else {
        saldosTarjetas[cuenta] = (saldosTarjetas[cuenta] || 0) + monto;
      }
    }

    if (['Crédito', 'Tarjeta de Crédito'].includes(tipo) && !estado.includes('pagado')) {
      deudasLista.push(m);
      if (tipo === 'Crédito') totalDeudasActivas += monto;
    }
  });

  const totalSaldoTarjetas = Object.values(saldosTarjetas).reduce((a, b) => a + b, 0);
  const deudasGenerales = totalDeudasActivas + totalSaldoTarjetas;

  document.getElementById('kpi-ingresos').textContent = formatCOP(ingresos);
  document.getElementById('kpi-gastos').textContent = formatCOP(salidas);
  document.getElementById('kpi-deudas').textContent = formatCOP(deudasGenerales);
  document.getElementById('kpi-balance').textContent = formatCOP(ingresos - salidas - ahorros);
  document.getElementById('tabla-total').textContent = formatCOP(salidas);
  document.getElementById('deudas-total').textContent = formatCOP(deudasGenerales);

  renderTarjetasCredito(saldosTarjetas);
  renderDeudas(deudasLista);
  renderTablaGastos(listaGastosMes);
  renderListaGeneral(movimientosMes);
  renderGrafico(gastosPorCategoria);
}

function renderTarjetasCredito(saldosTarjetas) {
  const container = document.getElementById('credit-cards-container');
  container.innerHTML = '';

  const tarjetas = Object.entries(saldosTarjetas).filter(([_, saldo]) => saldo > 0);
  if (tarjetas.length === 0) {
    container.innerHTML = '<p><small>No tienes saldo pendiente en tarjetas de crédito. Selecciona el tipo <strong>Tarjeta de Crédito</strong> en Nuevo Movimiento para agregar una.</small></p>';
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
    rangeEl.addEventListener('input', (ev) => {
      const nuevoPct = Number(ev.target.value);
      porcentajesTarjeta[nombreTarjeta] = nuevoPct;
      const nuevoMonto = Math.round((saldoPendiente * nuevoPct) / 100);
      document.getElementById(`cc-pct-label-${idx}`).textContent = `${nuevoPct}%`;
      document.getElementById(`cc-pay-val-${idx}`).textContent = formatCOP(nuevoMonto);
      const btnPay = document.getElementById(`cc-btn-${idx}`);
      btnPay.textContent = `Abonar ${formatCOP(nuevoMonto)} (${nuevoPct}%)`;
      btnPay.onclick = () => registrarAbonoTarjeta(nombreTarjeta, nuevoMonto, nuevoPct);
    });

    document.getElementById(`cc-btn-${idx}`).onclick = () =>
      registrarAbonoTarjeta(nombreTarjeta, montoAPagar, pct);
  });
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

  try {
    await fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({
        fecha: abonoMov.Fecha,
        tipo: abonoMov.Tipo,
        categoria: abonoMov.Categoría,
        cuenta: abonoMov.Cuenta,
        cuentaDestino: '',
        monto: abonoMov.Monto,
        estado: abonoMov['Estado / Cuotas'],
        descripcion: abonoMov.Descripción
      })
    });
    setTimeout(cargarDatos, 2000);
  } catch (_) {}
}

function renderDeudas(deudas) {
  const list = document.getElementById('debts-list');
  list.innerHTML = '';

  if (deudas.length === 0) {
    list.innerHTML = '<li><small>No hay deudas o créditos activos registrados.</small></li>';
    return;
  }

  [...deudas].reverse().forEach(d => {
    const li = document.createElement('li');
    li.className = 'tx-item';
    li.innerHTML = `
      <div class="tx-info">
        <strong>[${d.Tipo}] ${d.Cuenta} ${d.Descripción ? '· ' + d.Descripción : ''}</strong>
        <small>${d.Fecha} · ${d['Estado / Cuotas'] || 'Activa'}</small>
      </div>
      <span class="tx-amount Crédito">${formatCOP(d.Monto)}</span>
    `;
    list.appendChild(li);
  });
}

function renderTablaGastos(gastos) {
  const tbody = document.getElementById('gastos-tbody');
  tbody.innerHTML = '';

  if (gastos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">No hay gastos registrados en este mes.</td></tr>';
    return;
  }

  [...gastos].reverse().forEach(g => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${g.Fecha}</td>
      <td><strong>${g.Tipo}</strong> · ${g.Categoría}${g.Descripción ? '<br><small>' + g.Descripción + '</small>' : ''}</td>
      <td>${g.Cuenta}</td>
      <td>${g['Estado / Cuotas'] || '-'}</td>
      <td><strong>${formatCOP(g.Monto)}</strong></td>
    `;
    tbody.appendChild(tr);
  });
}

function renderListaGeneral(movimientos) {
  const list = document.getElementById('tx-list');
  list.innerHTML = '';

  if (movimientos.length === 0) {
    list.innerHTML = '<li><small>Sin movimientos registrados en el mes seleccionado.</small></li>';
    return;
  }

  [...movimientos].reverse().forEach(m => {
    const li = document.createElement('li');
    li.className = 'tx-item';
    const signo = m.Tipo === 'Ingreso' ? '+' : (m.Tipo === 'Transferencia' ? '⇄ ' : '-');
    const rutaCuenta = m.Tipo === 'Transferencia' && m['Cuenta Destino']
      ? `${m.Cuenta} → ${m['Cuenta Destino']}`
      : m.Cuenta;

    li.innerHTML = `
      <div class="tx-info">
        <strong>[${m.Tipo}] ${m.Categoría} ${m.Descripción ? '· ' + m.Descripción : ''}</strong>
        <small>${m.Fecha} · ${rutaCuenta} ${m['Estado / Cuotas'] ? '· ' + m['Estado / Cuotas'] : ''}</small>
      </div>
      <span class="tx-amount ${m.Tipo}">${signo}${formatCOP(m.Monto)}</span>
    `;
    list.appendChild(li);
  });
}

function renderGrafico(categorias) {
  const ctx = document.getElementById('expenseChart').getContext('2d');
  if (chartInstance) chartInstance.destroy();

  chartInstance = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: Object.keys(categorias),
      datasets: [{
        data: Object.values(categorias),
        backgroundColor: ['#1b6b51', '#dc2626', '#0284c7', '#f59e0b', '#7c3aed', '#64748b', '#0d9488']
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
  const mes = document.getElementById('filtro-mes').value || 'general';
  const elemento = document.getElementById('report-area');
  const opciones = {
    margin: 0.4,
    filename: `Informe_Finanzas_${mes}.pdf`,
    image: { type: 'jpeg', quality: 0.98 },
    html2canvas: { scale: 2, useCORS: true },
    jsPDF: { unit: 'in', format: 'letter', orientation: 'portrait' }
  };

  html2pdf().set(opciones).from(elemento).save();
}
