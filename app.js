const API_URL = 'https://script.google.com/macros/s/AKfycbywai6cEsh2-b30mdZKMa_QzXQxNiVscUpXaTnKm8Y4KEnU09kMpI0DOKp6POJp6bRd/exec';

let todosLosMovimientos = [];
let chartInstance = null;

const formatCOP = (num) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num);

document.addEventListener('DOMContentLoaded', () => {
  const hoy = new Date();
  document.getElementById('fecha').valueAsDate = hoy;
  document.getElementById('filtro-mes').value = hoy.toISOString().slice(0, 7);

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

  if (tipo === 'Transferencia') {
    grupoDestino.classList.remove('hidden');
    labelCuenta.textContent = 'Cuenta Origen';
    categoria.value = 'Transferencia Interna';
  } else {
    grupoDestino.classList.add('hidden');
    document.getElementById('cuentaDestino').value = '';
    labelCuenta.textContent = 'Cuenta';
  }

  if (tipo === 'Suscripción') categoria.value = 'Suscripciones Digitales';
  if (tipo === 'Crédito') categoria.value = 'Pago de Crédito/Deuda';
  if (tipo === 'Préstamo') categoria.value = 'Préstamo Otorgado';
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
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status === 'ok') {
      todosLosMovimientos = json.data;
      filtrarYRenderizar();
      statusEl.textContent = 'Sincronizado';
    }
  } catch (err) {
    console.error('Error al sincronizar:', err);
    statusEl.textContent = 'Error de conexión';
  }
}

async function registrarMovimiento(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit');
  const statusEl = document.getElementById('sync-status');
  btn.disabled = true;
  btn.textContent = 'Guardando en Sheets...';
  statusEl.textContent = 'Enviando...';

  const payload = {
    fecha: document.getElementById('fecha').value,
    tipo: document.getElementById('tipo').value,
    categoria: document.getElementById('categoria').value,
    cuenta: document.getElementById('cuenta').value,
    cuentaDestino: document.getElementById('cuentaDestino').value,
    monto: document.getElementById('monto').value,
    estado: document.getElementById('estado').value,
    descripcion: document.getElementById('descripcion').value
  };

  try {
    await fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload)
    });

    document.getElementById('tx-form').reset();
    document.getElementById('fecha').valueAsDate = new Date();
    ajustarFormularioPorTipo();

    setTimeout(cargarDatos, 1800);
  } catch (err) {
    alert('Error al guardar el registro: ' + err.message);
    statusEl.textContent = 'Error al guardar';
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar en la nube';
  }
}

function filtrarYRenderizar() {
  const mesSeleccionado = document.getElementById('filtro-mes').value;
  const filtrados = mesSeleccionado
    ? todosLosMovimientos.filter(m => String(m.Fecha).startsWith(mesSeleccionado))
    : todosLosMovimientos;

  actualizarUI(filtrados);
}

function actualizarUI(movimientos) {
  let ingresos = 0, salidas = 0, ahorros = 0;
  const gastosPorCategoria = {};
  const listaGastosMes = [];

  movimientos.forEach(m => {
    const monto = Number(m.Monto) || 0;
    const tipo = m.Tipo;

    if (tipo === 'Ingreso') {
      ingresos += monto;
    } else if (tipo === 'Ahorro') {
      ahorros += monto;
    } else if (['Gasto', 'Crédito', 'Suscripción', 'Préstamo'].includes(tipo)) {
      salidas += monto;
      const cat = m.Categoría || tipo;
      gastosPorCategoria[cat] = (gastosPorCategoria[cat] || 0) + monto;
      listaGastosMes.push(m);
    }
  });

  document.getElementById('kpi-ingresos').textContent = formatCOP(ingresos);
  document.getElementById('kpi-gastos').textContent = formatCOP(salidas);
  document.getElementById('kpi-ahorros').textContent = formatCOP(ahorros);
  document.getElementById('kpi-balance').textContent = formatCOP(ingresos - salidas - ahorros);
  document.getElementById('tabla-total').textContent = formatCOP(salidas);

  renderTablaGastos(listaGastosMes);
  renderListaGeneral(movimientos);
  renderGrafico(gastosPorCategoria);
}

function renderTablaGastos(gastos) {
  const tbody = document.getElementById('gastos-tbody');
  tbody.innerHTML = '';

  if (gastos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">No hay gastos, créditos o suscripciones en este mes.</td></tr>';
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
