// Level flags. Every flag a room sets through a trigger `flag` param is declared here.
// Story flags are in src/story/flags.js; automatic flags (visited.*, <room>.solved, boss.*,
// kindlings.*, moths.*, ring.tier*, gear.upgraded, object keys) are not declared anywhere.
import { defineFlags } from '../../core/registry.js';

defineFlags([
  'seen.hollow_door', // hg_01: walked up to the Hollow door before it opens (journal hint)
  'seen.bramble_road', // hg_02: saw the Gloam-bramble on the Glimmerdeep road (needs Kindle)
  'seen.broken_bridge', // hg_02: saw the broken bridge on the Cinderforge road (needs Windstep)
]);
