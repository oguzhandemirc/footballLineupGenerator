import { BIB_BY_ID, ROWS, ROW_LABELS } from './constants.js';
import { teamStats } from './lineup.js';

const fmt = (n) => n.toLocaleString('tr-TR', { maximumFractionDigits: 1 });

/**
 * WhatsApp grubuna yapıştırılacak düz metin kadro.
 * Puanlar varsayılan olarak gizli: arkadaş grubunda kimse puanını görmek istemeyebilir.
 */
export function lineupText(lineup, playersById, { withScores = false, title = 'Halısaha kadrosu' } = {}) {
  const blocks = lineup.teams.map((team) => {
    const color = BIB_BY_ID[team.color];
    const stats = teamStats(team, playersById);
    const head = withScores
      ? `${color?.emoji ?? ''} ${team.name} (toplam ${stats.total}, ort. ${fmt(stats.average)})`
      : `${color?.emoji ?? ''} ${team.name}`;
    const lines = ROWS.filter((row) => team.slots[row].length).map((row) => {
      const names = team.slots[row]
        .map((id) => playersById[id])
        .filter(Boolean)
        .map((p) => (withScores ? `${p.name} ${p.score}` : p.name));
      return `${ROW_LABELS[row]}: ${names.join(', ')}`;
    });
    return [head.trim(), ...lines].join('\n');
  });
  return [`⚽ ${title}`, ...blocks].join('\n\n');
}
