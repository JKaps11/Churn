const INITIAL_ITEMS = [
  { id: 'mug', name: 'Ceramic mug', price: 12, quantity: 1 },
  { id: 'tee', name: 'Organic cotton t-shirt', price: 24, quantity: 2 },
  { id: 'cap', name: 'Canvas cap', price: 18, quantity: 1 },
];

const MAX_QUANTITY = 5;

let items = structuredClone(INITIAL_ITEMS);
let discountPercent = 0;

const cartList = document.getElementById('cart');
const totalLabel = document.getElementById('total');
const banner = document.getElementById('banner');
const checkoutButton = document.getElementById('checkout');
const clearButton = document.getElementById('clear');
const restoreButton = document.getElementById('restore');
const promoDialog = document.getElementById('promo-dialog');
const promoForm = document.getElementById('promo-form');
const promoInput = document.getElementById('promo-input');
const promoHint = document.getElementById('promo-hint');

function formatPrice(amount) {
  return `$${amount.toFixed(2)}`;
}

function cartTotal() {
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  return subtotal * (1 - discountPercent / 100);
}

function showBanner(message, tone) {
  banner.textContent = message;
  banner.dataset.tone = tone;
  banner.hidden = false;
}

function renderItem(item) {
  const row = document.createElement('li');
  row.className = 'cart-item';
  row.innerHTML = `
    <span class="item-name">${item.name}</span>
    <span class="item-price">${formatPrice(item.price * item.quantity)}</span>
    <div class="stepper">
      <button type="button" data-action="decrement" data-id="${item.id}" aria-label="Decrease ${item.name}">-</button>
      <span class="quantity">${item.quantity}</span>
      <button type="button" data-action="increment" data-id="${item.id}" aria-label="Increase ${item.name}">+</button>
    </div>
    <button type="button" class="remove" data-action="remove" data-id="${item.id}">Remove</button>
  `;
  row.querySelector('[data-action="decrement"]').disabled = item.quantity <= 1;
  row.querySelector('[data-action="increment"]').disabled = item.quantity >= MAX_QUANTITY;
  return row;
}

function render() {
  cartList.replaceChildren(...items.map(renderItem));
  if (items.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'cart-empty';
    empty.textContent = 'Your cart is empty.';
    cartList.append(empty);
  }
  totalLabel.textContent = formatPrice(cartTotal());
  checkoutButton.disabled = items.length === 0;
  clearButton.hidden = items.length === 0;
  restoreButton.hidden = items.length !== 0;
  document.body.classList.toggle('wide-summary', items.some((item) => item.quantity >= 4));
}

cartList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const item = items.find((candidate) => candidate.id === button.dataset.id);
  if (button.dataset.action === 'increment') item.quantity = Math.min(MAX_QUANTITY, item.quantity + 1);
  if (button.dataset.action === 'decrement') item.quantity = Math.max(1, item.quantity - 1);
  if (button.dataset.action === 'remove') items = items.filter((candidate) => candidate !== item);
  banner.hidden = true;
  render();
});

clearButton.addEventListener('click', () => {
  items = [];
  banner.hidden = true;
  render();
});

restoreButton.addEventListener('click', () => {
  items = structuredClone(INITIAL_ITEMS);
  render();
});

checkoutButton.addEventListener('click', () => {
  showBanner(`Order placed for ${formatPrice(cartTotal())}.`, 'success');
});

document.getElementById('open-promo').addEventListener('click', () => {
  promoDialog.hidden = false;
  promoInput.focus();
});

document.getElementById('close-promo').addEventListener('click', () => {
  promoDialog.hidden = true;
});

promoForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const code = promoInput.value.trim().toUpperCase();
  if (code === 'SAVE10') {
    discountPercent = 10;
    promoHint.textContent = '';
    promoDialog.hidden = true;
    showBanner('Promo applied: 10% off.', 'success');
    render();
    return;
  }
  promoHint.textContent = code ? `"${code}" is not a valid code.` : 'Enter a code.';
});

render();
