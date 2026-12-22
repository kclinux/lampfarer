// Narration file ids. ARCHITECTURE 3.10. One narrator voice for every narrated line: the
// cutscene captions and the narrated panel lines, named nar_<cutscene without cs_>_<NN>. The
// freed Wardens' quoted lines, the name cards, the dialogue and the credits are not voiced.
// Each id plays voice/<id>.mp3 beside the HTML (assets/voice/<id>.mp3 in the project). A missing
// file is silent in play, and the browser tests accept a missing file for an id in this list only.
import { defineVoiceIds } from '../core/registry.js';

defineVoiceIds([
  // cs_intro (panels)
  'nar_intro_01',
  'nar_intro_02',
  'nar_intro_03',
  'nar_intro_04',
  'nar_intro_05',
  'nar_intro_06',
  'nar_intro_07',
  'nar_intro_08',
  'nar_intro_09',
  'nar_intro_10',
  'nar_intro_11',
  'nar_intro_12',
  'nar_intro_13',
  'nar_intro_14',
  // scene captions and narrated panel lines, in story order
  'nar_arrival_01',
  'nar_relic_kindle_01',
  'nar_briarmother_intro_01',
  'nar_briarmother_defeat_01',
  'nar_relic_windstep_01',
  'nar_glasswarden_intro_01',
  'nar_glasswarden_defeat_01',
  'nar_relic_prism_01',
  'nar_bellowsking_intro_01',
  'nar_bellowsking_defeat_01',
  'nar_hollow_open_01',
  'nar_colossus_intro_01',
  'nar_colossus_phase2_01',
  'nar_colossus_phase2_02',
  'nar_colossus_phase3_01',
  'nar_colossus_phase3_02',
  // cs_ending (panels)
  'nar_ending_01',
  'nar_ending_02',
  'nar_ending_03',
  'nar_ending_04',
  'nar_ending_05',
  'nar_ending_06',
  'nar_ending_07',
  'nar_ending_08',
  'nar_ending_09',
  'nar_ending_10',
  'nar_ending_11',
  'nar_ending_12',
]);
