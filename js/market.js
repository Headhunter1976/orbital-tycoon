import { BUILDINGS, MAX_CREDITS, MAX_RESOURCE_AMOUNT, RESOURCES } from './config.js';
import {
  getBuildingCost,
  getProductionRates,
  isValidAmount,
  isValidCredits,
} from './engine.js';

const NO_SALE = { quantity: 0, value: 0 };

// Na razie cena jest stała. Dynamiczne ceny i ich historia trafią tutaj.
export function getPrice(resourceId) {
  return RESOURCES[resourceId].basePrice;
}

// Oferta obejmuje pełne jednostki (ułamek zostaje w magazynie), najwyżej tyle,
// ile zmieści się w limicie kredytów. Każdą niepustą ofertę da się wykonać.
export function getSaleQuote(state, resourceId) {
  const amount = state.resources[resourceId];
  const price = getPrice(resourceId);
  if (!isValidAmount(amount) || !isValidAmount(price) || price === 0) return NO_SALE;
  if (!isValidCredits(state.credits)) return NO_SALE;

  const quantity = Math.min(
    Math.floor(amount),
    MAX_RESOURCE_AMOUNT,
    Math.floor((MAX_CREDITS - state.credits) / price),
  );
  const value = Math.floor(quantity * price);
  if (value <= 0 || !isValidCredits(state.credits + value)) return NO_SALE;
  return { quantity, value };
}

// Sprzedaje surowiec zgodnie z ofertą. Zwraca rozliczenie albo null, gdy nic nie sprzedano.
export function sellResource(state, resourceId) {
  const quote = getSaleQuote(state, resourceId);
  if (quote.quantity === 0) return null;
  state.resources[resourceId] -= quote.quantity;
  state.credits += quote.value;
  return quote;
}

// Gracz utknął, gdy nic nie produkuje, a saldo wraz ze sprzedażą całego zapasu
// nie wystarcza na najtańszy budynek.
export function isStuck(state) {
  if (Object.values(getProductionRates(state)).some((rate) => rate > 0)) return false;
  const stockValue = Object.keys(RESOURCES).reduce(
    (sum, id) => sum + getSaleQuote(state, id).value,
    0,
  );
  const cheapest = Math.min(...Object.keys(BUILDINGS).map((id) => getBuildingCost(state, id)));
  return state.credits + stockValue < cheapest;
}
