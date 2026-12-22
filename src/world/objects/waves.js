// waves. An invisible zone (`trigger: [x,y,w,h]`): the hero stepping in starts the room's enemy
// waves (room.runWaves: exits seal unless `lock: false`, each enemy after a 0.6 s marker, `group`
// turns active when the last wave is cleared). Finished waves are saved (flag <objectKey>) and do not
// repeat. Same behavior as the kernel's plain default; the sealed exits draw themselves (exit.js).
import { defineObject } from '../../core/registry.js';

defineObject('waves', {
  zone: true,
  init(zone, room) {
    if (room.saved(zone)) zone.state = 'done';
  },
  onEnter(zone, room) {
    if (zone.state !== '') return;
    zone.state = 'running';
    room.runWaves(Array.isArray(zone.params.waves) ? zone.params.waves : [], {
      lock: zone.params.lock !== false,
      group: zone.params.group,
      onDone() {
        zone.state = 'done';
        room.save(zone);
      },
    });
  },
});
