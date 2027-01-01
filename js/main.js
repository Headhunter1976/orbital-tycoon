// Punkt startowy: łączy stan, pętlę, zapis i interfejs. Bez własnej logiki gry.
import { AUTOSAVE_INTERVAL_MS } from './config.js';
import { buyBuilding, createInitialState, startLoop, tick } from './engine.js';
import { sellResource } from './market.js';
import { createSaveSession } from './storage.js';
import { createUI } from './ui.js';

const session = createSaveSession();
let state = createInitialState();
// Tylko aktywna karta gra i zapisuje.
let active = false;
let lastSaveResult = 'saved';

const render = () => ui.render(state, active);

// Wczytuje aktualny zapis i uruchamia grę w tej karcie.
function start() {
  const loaded = session.load();
  state = loaded.state;
  active = true;
  lastSaveResult = loaded.status === 'unavailable' ? 'failed' : 'saved';

  ui.hideNotice();
  ui.logLoad(loaded);
  if (session.isOriginalProtected()) {
    ui.showProtectedNotice(loaded.backedUp, () => {
      session.allowOverwrite();
      ui.hideNotice();
      save({ manual: true });
    });
  }
  render();
}

// Karta z nieaktualnym stanem przestaje grać do czasu wczytania nowego zapisu.
function pauseAsStale() {
  active = false;
  ui.logSave('stale');
  ui.showStaleNotice(start);
  render();
}

// Zapis w tle zgłasza tylko pierwszy z serii takich samych problemów,
// żeby nie zalać dziennika.
function save({ manual }) {
  if (!active) return;
  const result = session.save(state);
  if (result === 'stale') {
    pauseAsStale();
    return;
  }
  if (manual || (result !== 'saved' && result !== lastSaveResult)) ui.logSave(result);
  lastSaveResult = result;
}

const autosave = () => save({ manual: false });

const ui = createUI({
  onBuy(id) {
    if (active && buyBuilding(state, id)) ui.logPurchase(id);
    render();
  },
  onSell(id) {
    const sale = active && sellResource(state, id);
    if (sale) ui.logSale(id, sale);
    render();
  },
  onSave: () => save({ manual: true }),
  onReset() {
    if (!active) return;
    const result = session.reset();
    if (result === 'stale') {
      pauseAsStale();
      return;
    }
    if (result === 'reset') {
      state = createInitialState();
      ui.hideNotice();
    }
    ui.logReset(result);
    render();
  },
});

// Karta bez prawa do zapisu pokazuje ostatni zapis, ale nie gra.
function showReadOnly(showNotice) {
  active = false;
  state = session.peek();
  showNotice();
  render();
}

session.claimWriter({
  onActive: start,
  onWaiting: () => showReadOnly(ui.showWaitingNotice),
  onUnavailable: () => showReadOnly(ui.showUnavailableNotice),
});

startLoop((deltaSeconds) => {
  if (!active) return;
  tick(state, deltaSeconds);
  render();
});
setInterval(autosave, AUTOSAVE_INTERVAL_MS);

// Zdarzenie przychodzi tylko wtedy, gdy pamięć zmieniła inna karta.
window.addEventListener('storage', () => {
  if (active && session.isStale()) pauseAsStale();
});
// Na telefonach ukrycie karty bywa ostatnim zdarzeniem przed jej zamknięciem.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autosave();
});
window.addEventListener('pagehide', autosave);
// Strona przywrócona z pamięci przeglądarki mogła stracić blokadę i mieć stary stan.
window.addEventListener('pageshow', (event) => {
  if (!event.persisted) return;
  active = false;
  window.location.reload();
});
