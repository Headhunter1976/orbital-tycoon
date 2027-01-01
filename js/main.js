// Punkt startowy: łączy stan, pętlę, zapis i interfejs. Bez własnej logiki gry.
import { AUTOSAVE_INTERVAL_MS } from './config.js';
import { buyBuilding, createInitialState, startLoop, tick } from './engine.js';
import { sellResource } from './market.js';
import { createSaveSession } from './storage.js';
import { createUI } from './ui.js';

const session = createSaveSession();
const loaded = session.load();
let { state } = loaded;
let lastSaveResult = loaded.status === 'unavailable' ? 'failed' : 'saved';

// Zapis w tle zgłasza tylko pierwszy z serii takich samych problemów,
// żeby nie zalać dziennika.
function autosave() {
  const result = session.save(state);
  if (result !== 'saved' && result !== lastSaveResult) ui.logSave(result);
  lastSaveResult = result;
}

function saveNow() {
  lastSaveResult = session.save(state);
  ui.logSave(lastSaveResult);
}

const ui = createUI({
  onBuy(id) {
    if (buyBuilding(state, id)) ui.logPurchase(id);
    ui.render(state);
  },
  onSell(id) {
    const sale = sellResource(state, id);
    if (sale) ui.logSale(id, sale);
    ui.render(state);
  },
  onSave: saveNow,
  onReset() {
    const result = session.reset();
    if (result === 'reset') {
      state = createInitialState();
      ui.hideNotice();
    }
    ui.logReset(result);
    ui.render(state);
  },
});

ui.logLoad(loaded);
if (session.isOriginalProtected()) {
  ui.showProtectedNotice(loaded.backedUp, () => {
    session.allowOverwrite();
    ui.hideNotice();
    saveNow();
  });
}
ui.render(state);

startLoop((deltaSeconds) => {
  tick(state, deltaSeconds);
  ui.render(state);
});
setInterval(autosave, AUTOSAVE_INTERVAL_MS);
// Na telefonach ukrycie karty bywa ostatnim zdarzeniem przed jej zamknięciem.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') autosave();
});
window.addEventListener('pagehide', autosave);
