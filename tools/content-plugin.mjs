// The build's esbuild plugin (ARCHITECTURE 1.5, 3.23): resolves the virtual modules `lf:content` (every chosen content
// file), `lf:debug` (the debug interface, or nulls in a release build) and `lf:kernels` (the later kernels) to
// module text made in memory.
import { ROOT } from './lib/util.mjs';

/**
 * The later kernels (ARCHITECTURE 1.5), in boot order. Each exports `install`, which binds it to the Cue seam.
 * The generated module imports `install` from each by name, so a kernel that stops exporting it fails the build
 * (esbuild: no matching export). Saves are not among them: src/main.js installs them itself (installSave).
 */
export const KERNEL_FILES = Object.freeze([
  'src/audio/audio.js',
  'src/ui/ui.js',
  'src/game/dialogue.js',
  'src/game/cutscene.js',
]);

/**
 * Makes the plugin for one build.
 * @param {{ files: { relativePath: string, room: boolean }[], debug: boolean, kernels?: readonly string[] }} opts the
 *   content files to import (from listContent; rooms are also defined in the registry), whether this is the debug
 *   build, and the kernel files relative to the root, in boot order (KERNEL_FILES unless given)
 * @returns {import('esbuild').Plugin} the plugin
 */
export function contentPlugin({ files, debug, kernels = KERNEL_FILES }) {
  return {
    name: 'lf-content',
    setup(build) {
      build.onResolve({ filter: /^lf:(content|debug|kernels)$/ }, (args) => ({ path: args.path, namespace: 'lf' }));
      build.onLoad({ filter: /^lf:content$/, namespace: 'lf' }, () => {
        const lines = ["import { defineRoom } from './src/core/registry.js';"];
        let roomIndex = 0;
        for (const file of files) {
          if (file.room) {
            lines.push(
              'import r' + roomIndex + " from './" + file.relativePath + "';",
              'defineRoom(r' + roomIndex + ');',
            );
            roomIndex++;
          } else lines.push("import './" + file.relativePath + "';");
        }
        return { contents: lines.join('\n'), resolveDir: ROOT, loader: 'js' };
      });
      build.onLoad({ filter: /^lf:debug$/, namespace: 'lf' }, () => {
        if (debug) {
          return {
            contents:
              "export { Debug } from './src/core/debug.js';\nexport { gameDebug } from './src/game/play.debug.js';",
            resolveDir: ROOT,
            loader: 'js',
          };
        }
        return {
          contents: 'export const Debug = null;\nexport const gameDebug = null;',
          resolveDir: ROOT,
          loader: 'js',
        };
      });
      build.onLoad({ filter: /^lf:kernels$/, namespace: 'lf' }, () => {
        const lines = kernels.map(
          (relativePath, i) => 'import { install as k' + i + " } from './" + relativePath + "';",
        );
        lines.push(
          'export const KERNELS = [' + kernels.map((_kernel, i) => '{ install: k' + i + ' }').join(', ') + '];',
        );
        return { contents: lines.join('\n'), resolveDir: ROOT, loader: 'js' };
      });
    },
  };
}
