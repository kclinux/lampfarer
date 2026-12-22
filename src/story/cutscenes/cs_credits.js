// cs_credits: the credits over credits_bg. Lines come from ../_credits.js, the one
// source shared with the credits.lNN strings.
import { defineCutscene } from '../../core/registry.js';
import { CREDITS } from '../_credits.js';

const STEP = 3.0;

defineCutscene({
  id: 'cs_credits',
  kind: 'panels',
  music: 'ending',
  panels: [
    {
      art: 'credits_bg',
      duration: 1 + CREDITS.length * STEP,
      pan: { from: [0.5, 0.55, 1.06], to: [0.5, 0.45, 1.0] },
      lines: CREDITS.map((credit, i) => ({ text: credit, at: 0.5 + i * STEP })),
    },
  ],
});
