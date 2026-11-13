(() => {
  const container = document.getElementById('boolContainer');
  if (!container) return;

  const value = container.textContent.trim().toUpperCase();
  container.style.color = value === 'TRUE' ? 'green' : value === 'FALSE' ? 'red' : '';
  container.style.fontWeight = 'normal';
})();
