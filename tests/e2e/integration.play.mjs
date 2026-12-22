// The playthrough bot as a gate scenario.
// One hero (Emberwright by default; LF_IB_CLS=gladewatch or stonewarden picks another) is made on the real title and
// character screens and played with the virtual controls of the debug API: every room of Hearthglade and the Thornwood
// on the main path, each puzzle by its stored action list, the cutscenes and dialogues watched, the Briarmother by the
// scripted boss bot with no healing, a level-up and a talent, a temper at the smith, the bounties, and a save, a page
// reload and a load that must give back the same room and the same numbers. It ends with no error and nothing
// missing. The bot is tests/e2e/integration/bot.mjs (Node) and inpage.js (page); tools/play.mjs runs it with pictures.
// The bot prints its own wall time. The rest of the main path is added to slices.mjs as it is proved.
// It needs all content; a build without it reports a skip.
import { makeBot, CLASSES } from './integration/bot.mjs';
import { sliceOne } from './integration/slices.mjs';
import { notRun, ran, read } from './lib/scenario.mjs';

/**
 * Runs the scenario on the page with the debug build (tools/e2e.mjs).
 * @param {import('playwright').Page} page the page with the debug build
 * @param {import('./lib/scenario.mjs').Evaluator} evaluate evaluates an expression in the page, with `LF` the debug API
 * @returns {Promise<import('./lib/scenario.mjs').ScenarioOutcome | undefined>} the parts that did not run, when some did not
 */
export async function run(page, evaluate) {
  const asked = process.env.LF_IB_CLS || '';
  const classId = CLASSES.includes(asked) ? asked : 'emberwright';
  /** @type {import('./lib/scenario.mjs').Registry} */
  const registry = await read(evaluate, 'LF.registry()');
  const need = [
    ['room', 'tw_08'],
    ['screen', 'create'],
    ['boss', 'briarmother'],
    ['cutscene', 'cs_arrival'],
    ['enemy', 'thornling'],
    ['object', 'waystone'],
  ];
  const lacks = need.filter(([type, id]) => !(registry[type] || []).includes(id)).map(([type, id]) => type + ':' + id);
  if (lacks.length) return notRun('integration.play: this build lacks ' + lacks.join(' ') + ' (it needs all content)');
  /** @type {string[]} */
  const lines = [];
  const bot = await makeBot(page, evaluate, { heroClass: classId, log: (line) => lines.push(line) });
  try {
    await sliceOne(bot);
  } catch (error) {
    for (const line of lines.slice(-12)) console.log('  play[' + classId + ']: ' + line);
    throw error;
  }
  if (bot.eased.length) console.log('e2e: integration.play: eased: ' + bot.eased.join('; '));
  console.log(
    'e2e: integration.play: ' +
      classId +
      ' played ' +
      bot.rooms.length +
      ' rooms, ' +
      bot.solved.length +
      ' puzzles, ' +
      bot.fights.length +
      ' fights, falls ' +
      (bot.deaths || 0),
  );
  return ran([]);
}
