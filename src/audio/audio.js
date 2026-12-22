// The audio kernel's boot (ARCHITECTURE 3.10 and 1.5): binds the players to the Cue seam, so spine code reaches
// them through Cue.sfx, Cue.run('music') and the rest without importing them. The engine (src/audio/engine.js)
// imports no player; this file imports the engine and all four, so it is the one place they meet.
import { Options } from '../core/options.js';
import { Input } from '../core/input.js';
import { Cue } from '../core/cue.js';
import { Scenes } from '../core/scenes.js';
import { Registry } from '../core/registry.js';
import { Camera } from '../gfx/camera.js';
import { AudioSystem } from './engine.js';
import { Sfx } from './sfx.js';
import { Music } from './music.js';
import { Ambience } from './ambience.js';
import './voice.js';

/**
 * Boot: arms the unlock for the first raw input event and binds the audio cues of src/core/cue.js.
 * The build joins this file to the kernel list (tools/content-plugin.mjs) because it exports `install`;
 * main.js runs it after Platform.input.attach and before Registry.lock.
 * @returns {void}
 */
export function install() {
  AudioSystem.init();
  Cue.bind('sfx', function (id, x, y) {
    if (typeof x === 'number' && typeof y === 'number') Sfx.play(id, { x, y });
    else Sfx.play(id);
  });
  Cue.bind('music', function (trackId) {
    Music.play(trackId === undefined ? null : trackId);
  });
  Cue.bind('ambience', function (id) {
    Ambience.set(id === undefined || id === null ? 'none' : id);
  });
  // Once per step, in every scene, after Camera.update and before Input.endStep.
  Cue.bind('audio.update', function () {
    if (Input.pressed('mute') && Input.context !== 'text') AudioSystem.mute(!Options.get('muted'));
    // The title's own track. On first boot nothing else asks for it (Play.quitToTitle does on the way back). It
    // waits for the key or click that unlocks sound, so no file is asked for earlier; a build without the
    // title score (a kernel-only test build) stays silent.
    if (
      AudioSystem.unlocked &&
      Music.current === null &&
      Scenes.current === 'title' &&
      Registry.has('track', 'title')
    ) {
      Music.play('title');
    }
    AudioSystem.setListener(Camera.x, Camera.y);
    Music.update();
    Ambience.update();
  });
}
