import { RESOURCES } from './config.js';
import { isValidAmount } from './engine.js';

// Na razie cena jest stała. Dynamiczne ceny i ich historia trafią tutaj.
export function getPrice(resourceId) {
  return RESOURCES[resourceId].basePrice;
}

// Sprzedawane są tylko pełne jednostki, ułamek zostaje w magazynie.
export function getSaleQuote(state, resourceId) {
  const quantity = Math.floor(state.resources[resourceId]);
  return { quantity, value: quantity * getPrice(resourceId) };
}

// Sprzedaje cały zapas surowca. Zwraca rozliczenie albo null, gdy nic nie sprzedano.
export function sellResource(state, resourceId) {
  const quote = getSaleQuote(state, resourceId);
  const nextCredits = state.credits + quote.value;
  if (quote.quantity <= 0 || !isValidAmount(nextCredits)) return null;
  state.resources[resourceId] -= quote.quantity;
  state.credits = nextCredits;
  return quote;
}
