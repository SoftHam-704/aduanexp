/* ===========================================================
   AduanExp — Dashboard (Chart.js)
   Paleta: verde #1BC57A · azul #38B8FF · ciano #4DD8FF
=========================================================== */

(function () {
  if (typeof Chart === 'undefined') return;

  Chart.defaults.font.family = "'IBM Plex Sans', sans-serif";
  Chart.defaults.font.size = 10;
  Chart.defaults.color = '#9FB6C6';

  // ---- Exportações: linha de tendência (sparkline) ----
  var elE = document.getElementById('chartExportacoes');
  if (elE) {
    new Chart(elE, {
      type: 'line',
      data: {
        labels: ['', '', '', '', '', '', ''],
        datasets: [{
          data: [14, 19, 16, 23, 20, 27, 31],
          borderColor: '#1BC57A',
          backgroundColor: 'rgba(27,197,122,.15)',
          fill: true,
          tension: .4,
          borderWidth: 2,
          pointRadius: 0,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: { x: { display: false }, y: { display: false } },
      },
    });
  }

  // ---- Fretes: barras semanais ----
  var elF = document.getElementById('chartFretes');
  if (elF) {
    new Chart(elF, {
      type: 'bar',
      data: {
        labels: ['S38', 'S39', 'S40', 'S41', 'S42', 'S43', 'S44'],
        datasets: [{
          data: [55, 78, 48, 92, 64, 83, 70],
          backgroundColor: 'rgba(56,184,255,.65)',
          hoverBackgroundColor: '#4DD8FF',
          borderRadius: 4,
          borderSkipped: false,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: { legend: { display: false }, tooltip: { enabled: false } },
        scales: {
          x: { grid: { display: false }, ticks: { color: '#9FB6C6', font: { size: 9 } } },
          y: { display: false, beginAtZero: true },
        },
      },
    });
  }
})();
