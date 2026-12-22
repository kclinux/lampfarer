// Talents. DESIGN 4.4, ARCHITECTURE 3.14: 8 per class, a pick of one of two at levels 3, 6, 9 and 12.
// Id scheme <ew|gw|sw>_<3|6|9|12><a|b>. `mods` add to the stat sums of computeStats; `flags` are read by
// classes.js from Hero.stats.t. Names and descriptions: talent.<id>.name / .desc (strings/gameplay.js).
import { defineTalent } from '../../core/registry.js';

// Emberwright: hotter bolts, a bigger Nova, more blazes.
defineTalent('ew_3a', { mods: { damage: 0.12 } }); // Hot Coals
defineTalent('ew_3b', { mods: { rate: 0.12 } }); // Quick Wick
defineTalent('ew_6a', { flags: ['nova_burns'] }); // Scorching Nova
defineTalent('ew_6b', { mods: { skillCost: 0.2 } }); // Easy Breath
defineTalent('ew_9a', { flags: ['blaze_4'] }); // Short Fuse
defineTalent('ew_9b', { flags: ['blaze_burst'] }); // Bursting Blaze
defineTalent('ew_12a', { flags: ['nova_twice'] }); // Second Nova
defineTalent('ew_12b', { mods: { critical: 0.1, criticalMultiplier: 0.5 } }); // White Heat

// Gladewatch: harder arrows, a wider Volley, quicker feet.
defineTalent('gw_3a', { mods: { damage: 0.12 } }); // Heavy Draw
defineTalent('gw_3b', { mods: { move: 0.08, dashCd: 0.1 } }); // Light Step
defineTalent('gw_6a', { flags: ['volley_7'] }); // Seven Arrows
defineTalent('gw_6b', { mods: { skillCost: 0.2 } }); // Steady Hands
defineTalent('gw_9a', { mods: { pierce: 1 } }); // Through and Through
defineTalent('gw_9b', { flags: ['dash_reload'] }); // Roll and Loose
defineTalent('gw_12a', { flags: ['volley_slow'] }); // Pinning Volley
defineTalent('gw_12b', { mods: { dashCharges: 1 } }); // Third Wind

// Stonewarden: tougher, a longer Bulwark, a harder charge.
defineTalent('sw_3a', { mods: { maxHp: 25 } }); // Stout
defineTalent('sw_3b', { mods: { damage: 0.12 } }); // Rune-cut Shards
defineTalent('sw_6a', { flags: ['bulwark_long'] }); // Long Watch
defineTalent('sw_6b', { mods: { skillCost: 0.2 } }); // Quick Ward
defineTalent('sw_9a', { flags: ['ram'] }); // Battering Ram
defineTalent('sw_9b', { mods: { resist: 0.1 } }); // Stone Skin
defineTalent('sw_12a', { flags: ['bulwark_heal'] }); // Warm Ward
defineTalent('sw_12b', { mods: { range: 0.2, shotSpeed: 0.15 } }); // Long Reach
