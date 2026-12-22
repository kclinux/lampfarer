// Story flags. Every flag a story line or cutscene sets is declared here.
// The kernel's automatic flags (visited.*, cs.*, boss.*, kindlings.*, moths.*, ...) are not.
// What each one means: docs/STORY.md, sections 7 and 8.
import { defineFlags } from '../core/registry.js';

defineFlags([
  'met_maren', // Maren lit the hero's lantern (cs_arrival)
  'maren_root', // the hero gave Maren Orla's message
  'maren_glass', // the hero gave Maren Neve's message
  'maren_end', // Maren's first epilogue talk
  'brannoch_met', // first talk with Brannoch; starts q_first_temper
  'brannoch_asked', // Brannoch asked the hero to look for Ewart
  'brannoch_ewart', // the hero gave Brannoch Ewart's message
  'tindra_met', // first talk with Tindra; starts q_moths
  'tindra_gran', // the hero gave Tindra Neve's message
  'tindra_three', // Tindra rewarded the first three moths (q_moths step 0)
  'tindra_six', // ... six moths (q_moths step 1)
  'tindra_nine', // ... nine moths (q_moths step 2)
  'fenn_met', // first talk with Fenn; starts q_ring
  'fenn_root', // Fenn's reaction to the first Warden freed
  'fenn_champ', // Fenn's reaction to Ember Ring tier 3
  'fenn_end', // Fenn's first epilogue talk
  'hollow_open', // the Hollow door is open (set by cs_hollow_open)
]);
