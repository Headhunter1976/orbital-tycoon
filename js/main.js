// Punkt startowy: łączy stan, pętlę, zapis i interfejs. Bez własnej logiki gry.
import { AUTOSAVE_INTERVAL_MS } from './config.js';
import { buyBuilding, startLoop, tick } from './engine.js';
import { sellResource } from './market.js';
import { loadGame, resetGame, saveGame } from './storage.js';
import { createUI } from './ui.js';

const loaded = loadGame();
let { state } = loaded;
let lastSaveOk = loaded.status !== 'unavailable';

// Zapis w tle zgłasza tylko pierwszą z serii awarii, żeby nie zalać dziennika.
function autosave() {
  const ok = saveGame(state);
  if (!ok && lastSaveOk) ui.logSave(false);
  lastSaveOk = ok;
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
  onSave() {
    lastSaveOk = saveGame(state);
    ui.logSave(lastSaveOk);
  },
  onReset() {
    state = resetGame();
    ui.logReset();
    ui.render(state);
  },
});

ui.logLoad(loaded.status);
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
