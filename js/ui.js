import {
  BUILDINGS,
  COMPACT_NUMBER_FROM,
  LOCALE,
  LOG_MAX_ENTRIES,
  RESOURCES,
  SCIENTIFIC_NUMBER_FROM,
} from './config.js';
import {
  canAffordBuilding,
  getBuildingCost,
  getProductionRates,
  isBuildingMaxed,
} from './engine.js';
import { getPrice, getSaleQuote } from './market.js';

// Zasoby zaokrąglamy w dół, a koszty w górę, żeby ekran nigdy nie sugerował,
// że gracza stać na coś, na co jeszcze go nie stać.
function createFormatter(roundingMode, maximumFractionDigits) {
  const full = new Intl.NumberFormat(LOCALE, { maximumFractionDigits, roundingMode });
  const compact = new Intl.NumberFormat(LOCALE, {
    notation: 'compact',
    maximumFractionDigits: 2,
    roundingMode,
  });
  const scientific = new Intl.NumberFormat(LOCALE, {
    notation: 'scientific',
    maximumFractionDigits: 2,
    roundingMode,
  });
  return (value) => {
    if (value >= SCIENTIFIC_NUMBER_FROM) return scientific.format(value);
    if (value >= COMPACT_NUMBER_FROM) return compact.format(value);
    return full.format(value);
  };
}

const formatAmount = createFormatter('trunc', 0);
const formatCost = createFormatter('ceil', 0);
const formatRate = createFormatter('trunc', 2);

const byId = (id) => document.getElementById(id);

function setText(element, text) {
  if (element.textContent !== text) element.textContent = text;
}

// Klonuje szablon wiersza i zwraca jego elementy oznaczone data-field.
function createRow(templateId, container) {
  const row = byId(templateId).content.firstElementChild.cloneNode(true);
  container.append(row);
  return Object.fromEntries(
    [...row.querySelectorAll('[data-field]')].map((el) => [el.dataset.field, el]),
  );
}

export function createUI({ onBuy, onSell, onSave, onReset }) {
  const credits = byId('credits');
  const log = byId('log');
  const resourceRows = {};
  const buildingRows = {};

  for (const [id, resource] of Object.entries(RESOURCES)) {
    const row = createRow('resource-template', byId('resources'));
    row.name.textContent = resource.name;
    row.sell.addEventListener('click', () => onSell(id));
    resourceRows[id] = row;
  }

  for (const [id, building] of Object.entries(BUILDINGS)) {
    const row = createRow('building-template', byId('buildings'));
    row.name.textContent = building.name;
    row.output.textContent =
      `+${formatRate(building.ratePerSecond)}/s ${RESOURCES[building.produces].name}`;
    row.buy.addEventListener('click', () => onBuy(id));
    buildingRows[id] = row;
  }

  byId('save').addEventListener('click', onSave);
  byId('reset').addEventListener('click', () => {
    if (window.confirm('Usunąć zapis i zacząć od nowa? Tego nie da się cofnąć.')) onReset();
  });

  function render(state) {
    setText(credits, formatAmount(state.credits));

    const rates = getProductionRates(state);
    for (const [id, row] of Object.entries(resourceRows)) {
      const { quantity, value } = getSaleQuote(state, id);
      setText(row.amount, formatAmount(quantity));
      setText(row.rate, `+${formatRate(rates[id])}/s`);
      setText(row.price, `${formatRate(getPrice(id))} kr/szt.`);
      setText(row.sell, `Sprzedaj za ${formatAmount(value)} kr`);
      row.sell.disabled = quantity === 0;
    }

    for (const [id, row] of Object.entries(buildingRows)) {
      setText(row.count, `×${formatAmount(state.buildings[id])}`);
      setText(
        row.buy,
        isBuildingMaxed(state, id)
          ? 'Maksymalna liczba'
          : `Kup za ${formatCost(getBuildingCost(state, id))} kr`,
      );
      row.buy.disabled = !canAffordBuilding(state, id);
    }
  }

  function addLog(message, level = 'info') {
    const entry = document.createElement('li');
    const time = document.createElement('time');
    time.textContent = new Date().toLocaleTimeString(LOCALE);
    entry.dataset.level = level;
    entry.append(time, ` ${message}`);
    log.prepend(entry);
    while (log.children.length > LOG_MAX_ENTRIES) log.lastElementChild.remove();
  }

  return {
    render,
    logLoad(status) {
      const messages = {
        new: ['Stacja gotowa. Kup pierwszą wiertnicę.'],
        loaded: ['Zapis wczytany.'],
        repaired: ['Zapis zawierał błędne dane. Naprawiono go, oryginał jest w kopii.', 'warn'],
        corrupted: ['Zapis jest uszkodzony. Nowa gra, oryginał jest w kopii.', 'error'],
        newer: ['Zapis pochodzi z nowszej wersji gry. Nowa gra, oryginał jest w kopii.', 'error'],
        unavailable: ['Przeglądarka blokuje zapis. Postęp zniknie po zamknięciu karty.', 'error'],
      };
      addLog(...messages[status]);
    },
    logPurchase: (id) => addLog(`Kupiono: ${BUILDINGS[id].name}.`),
    logSale: (id, { quantity, value }) =>
      addLog(
        `Sprzedano: ${RESOURCES[id].name}, ${formatAmount(quantity)} szt. za ${formatAmount(value)} kr.`,
      ),
    logSave(ok) {
      if (ok) addLog('Gra zapisana.');
      else addLog('Nie udało się zapisać gry.', 'error');
    },
    logReset: () => addLog('Zapis usunięty. Nowa gra.'),
  };
}
