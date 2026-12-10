// Pega aquí la URL de tu implementación de Google Apps Script
const API_URL ='https://script.google.com/macros/s/AKfycbzVlw4FtoxEGapnqyFjGoKvBPx6fVuuMIwHTI9gTu6zm1R0ym1QjDQE45l8LYFy-HBY/exec';

let chartInstance = null;

const formatCOP = (num) =>
  new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(num);

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('fecha').valueAsDate = new Date();
  cargarDatos();

  document.getElementById('btn-sync').addEventListener('click', cargarDatos);
  document.getElementById('tx-form').addEventListener('submit', registrarMovimiento);
});

async function cargarDatos() {
  if (API_URL.includes('PEGA_AQUI')) return;
  try {
    const res = await fetch(API_URL);
    const json = await res.json();
    if (json.status === 'ok') {
      actualizarUI(json.data);
    }
  } catch (err) {
    console.error('Error al sincronizar:', err);
  }
}

async function registrarMovimiento(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit');
  btn.disabled = true;
  btn.textContent = 'Guardando...';

  const payload = {
    fecha: document.getElementById('fecha').value,
    tipo: document.getElementById('tipo').value,
    categoria: document.getElementById('categoria').value,
    cuenta: document.getElementById('cuenta').value,
    monto: document.getElementById('monto').value,
    descripcion: document.getElementById('descripcion').value
  };

  try {
    await fetch(API_URL, {
      method: 'POST',
      mode: 'no-cors',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    document.getElementById('tx-form').reset();
    document.getElementById('fecha').valueAsDate = new Date();
    setTimeout(cargarDatos, 1200);
  } catch (err) {
    alert('Error al guardar el registro');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar en la nube';
  }
}

function actualizarUI(movimientos) {
  let ingresos = 0, gastos = 0, ahorros = 0;
  const gastosPorCategoria = {};

  movimientos.forEach(m => {
    const monto = Number(m.Monto) || 0;
    if (m.Tipo === 'Ingreso') ingresos += monto;
    if (m.Tipo === 'Gasto') {
      gastos += monto;
      gastosPorCategoria[m.Categoría] = (gastosPorCategoria[m.Categoría] || 0) + monto;
    }
    if (m.Tipo === 'Ahorro') ahorros += monto;
  });

  document.getElementById('kpi-ingresos').textContent = formatCOP(ingresos);
  document.getElementById('kpi-gastos').textContent = formatCOP(gastos);
  document.getElementById('kpi-ahorros').textContent = formatCOP(ahorros);
  document.getElementById('kpi-balance').textContent = formatCOP(ingresos - gastos - ahorros);

  renderLista(movimientos);
  renderGrafico(gastosPorCategoria);
}

function renderLista(movimientos) {
  const list = document.getElementById('tx-list');
  list.innerHTML = '';
  const recientes = [...movimientos].reverse().slice(0, 10);

  recientes.forEach(m => {
    const li = document.createElement('li');
    li.className = 'tx-item';
    const signo = m.Tipo === 'Ingreso' ? '+' : '-';
    li.innerHTML = `
      <div class="tx-info">
        <strong>${m.Categoría} ${m.Descripción ? '· ' + m.Descripción : ''}</strong>
        <small>${m.Fecha} · ${m.Cuenta}</small>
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
        backgroundColor: ['#1b6b51', '#0284c7', '#f59e0b', '#dc2626', '#8b5cf6', '#64748b']
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { position: 'right' } }
    }
  });
}