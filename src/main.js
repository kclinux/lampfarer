// The entry point (ARCHITECTURE 1.2 and 2.3): starts the platform and the canvas, installs the save module and the
// other kernels, locks the registry, opens the first scene and starts the loop. The `lf:` imports are virtual modules
// that the build makes: the content index, the kernel list and, in the debug build only, the debug API.
import 'lf:content'; // every content file, imported for its define calls (ARCHITECTURE 1.5)
import { KERNELS } from 'lf:kernels';
import { Debug, gameDebug } from 'lf:debug';
import { VIEW_WIDTH, VIEW_HEIGHT, START_ROOM } from './core/const.js';
import { Registry } from './core/registry.js';
import { Events } from './core/events.js';
import { Log, messageOf } from './core/errors.js';
import { Loop } from './core/loop.js';
import { Scenes } from './core/scenes.js';
import { Input } from './core/input.js';
import { Cue } from './core/cue.js';
import { Platform } from './core/platform/platform.js';
import { Renderer } from './gfx/renderer.js';
import { TextDraw } from './gfx/text.js';
import { Strings } from './core/strings.js';
import { Game, State } from './game/state.js';
import { Play } from './game/play.js';
import { installSave } from './game/savewire.js';

const TITLE = { size: 40, color: '#d9b26a', align: 'center', baseline: 'middle' };
const SMALL = { size: 16, color: '#b9a888', align: 'center', baseline: 'middle' };

// The first room of a new game: hg_01, or in a build without the levels the first room there is.
function firstRoom() {
  if (Registry.has('room', START_ROOM)) return START_ROOM;
  const ids = Registry.ids('room');
  return ids.length ? ids[0] : null;
}

// The game pauses when the page is hidden or loses focus (ARCHITECTURE 2.1): in play, the pause screen opens as the
// pause key opens it. A cutscene, a dialogue, a menu, a room change and the death screen are left as they are.
function pauseOnLeave() {
  if (Scenes.current === 'play' && Play.mode === 'playing') Cue.screen('pause');
}

// Starts the game once the page has loaded the script. Each kernel installs inside its own try, so one that fails is
// logged and the rest still start.
function boot() {
  const canvas = /** @type {HTMLElement} */ (document.getElementById('game')); // the page template (tools/template.html) has it
  Renderer.init(canvas);
  Platform.window.blockDrops();
  Platform.input.attach(canvas);
  Platform.input.setKeyHook(function (code) {
    if (code === 'KeyF' && Input.context !== 'text') Platform.window.fullscreen(!Platform.window.isFullscreen());
  });
  // Tab moves the focus off the page wherever the game does not read it (a dialogue, a cutscene, the name field).
  Platform.input.setKeyUsed(Input.uses);
  // Saves first: the title screen reads the slots, and Save.init runs the storage check. Then the later kernels
  // (audio, UI, dialogue, cutscenes) bind themselves to the Cue seam.
  try {
    installSave();
  } catch (error) {
    Log.error('the save module failed to start: ' + messageOf(error), error);
  }
  for (let i = 0; i < KERNELS.length; i++) {
    try {
      KERNELS[i].install();
    } catch (error) {
      Log.error('a kernel failed to install: ' + messageOf(error), error);
    }
  }
  Registry.lock();
  // The plain title, until the UI kernel opens its own on this scene.
  Scenes.define('title', {
    enter() {
      Input.setContext('menu');
      Cue.screen('title');
    },
    step() {
      Input.poll();
      Cue.run('ui.step');
      if (!Cue.bound('screen') && Input.pressed('confirm')) {
        const room = firstRoom();
        if (room) {
          State.newGame({});
          Game.pos.room = room;
          Play.start();
        }
      }
      Cue.run('audio.update');
      Input.endStep();
    },
    render(alpha) {
      Renderer.clear('#14110f');
      if (Cue.bound('ui.draw')) {
        Cue.run('ui.draw', Renderer.context, alpha);
        return;
      }
      // The game's name is ui.title.name, the UI's own string: a build without the UI set has neither its screens
      // nor its strings, so there it draws nothing and only the prompt shows.
      TextDraw.draw(
        Renderer.context,
        Strings.resolve('ui.title.name', ''),
        VIEW_WIDTH / 2,
        VIEW_HEIGHT / 2 - 20,
        TITLE,
      );
      // The confirm key's label for the device in use, as every other prompt names a key.
      TextDraw.draw(Renderer.context, Input.hint('confirm').label, VIEW_WIDTH / 2, VIEW_HEIGHT / 2 + 40, SMALL);
    },
  });
  Scenes.define('play', { step: Play.step, render: Play.render });
  Platform.window.onBlur(pauseOnLeave);
  Platform.window.onHidden(pauseOnLeave);
  Scenes.go('title');
  if (Debug) Debug.install(gameDebug ? gameDebug() : {});
  Loop.start();
  Events.emit('boot:ready', {});
}
boot();
