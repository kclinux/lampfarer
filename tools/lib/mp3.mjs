// MP3 checks for the music and narration files the build copies (ARCHITECTURE 6, build step 5), and the silent
// stand-in file the tests use. A file must be a bare MPEG audio stream: no tag of any kind, which could carry text
// or pictures nobody reviewed. Node only.
import fs from 'node:fs';

/** The largest music file the build accepts, in bytes. */
export const MUSIC_MAX = 12 * 1024 * 1024;
/** The largest narration file the build accepts, in bytes. */
export const VOICE_MAX = 2 * 1024 * 1024;

/**
 * Checks one MP3 file.
 * @param {string} file the file's path
 * @param {number} maxBytes the size cap (MUSIC_MAX or VOICE_MAX)
 * @returns {string | null} null when the file is fine, else the reason, worded to follow the file's name
 * @throws {Error} when the file cannot be read
 */
export function checkMp3(file, maxBytes) {
  const stats = fs.lstatSync(file);
  if (stats.isSymbolicLink() || !stats.isFile()) return 'is not a regular file';
  if (stats.size > maxBytes) return 'is ' + stats.size + ' bytes, over the cap of ' + maxBytes;
  if (stats.size < 4) return 'is too short to be an MP3';
  const bytes = fs.readFileSync(file);
  if (bytes.slice(0, 3).toString('latin1') === 'ID3') return 'starts with an ID3v2 tag (strip tags first)';
  const ok =
    bytes[0] === 0xff &&
    (bytes[1] & 0xe0) === 0xe0 &&
    ((bytes[1] >> 3) & 3) !== 1 &&
    ((bytes[1] >> 1) & 3) !== 0 &&
    bytes[2] >> 4 !== 15 &&
    ((bytes[2] >> 2) & 3) !== 3;
  if (!ok) return 'does not start with an MPEG audio frame';
  if (bytes.length >= 128 && bytes.slice(bytes.length - 128, bytes.length - 125).toString('latin1') === 'TAG') {
    return 'ends with an ID3v1 tag (strip tags first)';
  }
  if (id3v1Near(bytes)) return 'carries an ID3v1 tag near its end (strip tags first)';
  const head = bytes.slice(0, 64).toString('latin1'),
    tail = bytes.slice(Math.max(0, bytes.length - 256)).toString('latin1');
  if (head.includes('APETAGEX') || tail.includes('APETAGEX')) return 'carries an APE tag (strip tags first)';
  if (findTag(bytes) !== null) return 'carries a tag inside the file (strip tags first)';
  return null;
}

const TAG_MARKS = ['LYRICSBEGIN', 'LYRICS200', 'LYRICSEND', 'APETAGEX'];
/**
 * The 10-byte ID3v2 header (`ID3`) or footer (`3DI`) shape: version 2 to 4, a revision below 255, a flags byte,
 * four size bytes each below 128.
 * @param {Uint8Array} bytes the file
 * @param {number} offset where the three marker bytes start
 * @returns {boolean} true when the ten bytes from offset have that shape
 */
function id3Shape(bytes, offset) {
  return (
    offset + 10 <= bytes.length &&
    bytes[offset + 3] >= 2 &&
    bytes[offset + 3] <= 4 &&
    bytes[offset + 4] < 255 &&
    bytes[offset + 6] < 128 &&
    bytes[offset + 7] < 128 &&
    bytes[offset + 8] < 128 &&
    bytes[offset + 9] < 128
  );
}
/**
 * Looks for a tag anywhere in the file, not only at the two ends: one appended after the sound with a footer, one
 * put after the first frame, or a Lyrics3 block. The whole buffer is searched; it is at most MUSIC_MAX bytes.
 * @param {Buffer} bytes the file's bytes
 * @returns {string | null} the mark found (such as 'APETAGEX' or 'ID3'), or null
 */
export function findTag(bytes) {
  for (const mark of TAG_MARKS) if (bytes.indexOf(mark, 0, 'latin1') >= 0) return mark;
  for (const mark of ['ID3', '3DI']) {
    for (let at = bytes.indexOf(mark, 0, 'latin1'); at >= 0; at = bytes.indexOf(mark, at + 1, 'latin1')) {
      if (id3Shape(bytes, at)) return mark;
    }
  }
  return null;
}

/**
 * Finds an ID3v1 tag that is not exactly 128 bytes from the end, because more bytes follow it: `TAG` in the last
 * 1,024 bytes whose next 125 bytes are at least 120 printable-or-zero bytes, at least 3 of them printable. ID3v1
 * fields are short text padded with zeros or spaces (plus a year, a track and a genre byte); sound data does not
 * look like that. Fewer than 125 bytes after `TAG` cannot reach 120.
 * @param {Buffer} bytes the file's bytes
 * @returns {boolean} true when such a tag is there
 */
export function id3v1Near(bytes) {
  const from = Math.max(0, bytes.length - 1024);
  for (let at = bytes.indexOf('TAG', from, 'latin1'); at >= 0; at = bytes.indexOf('TAG', at + 1, 'latin1')) {
    let text = 0,
      zero = 0;
    for (let i = at + 3, end = Math.min(bytes.length, at + 128); i < end; i++) {
      if (bytes[i] >= 0x20 && bytes[i] <= 0x7e) text++;
      else if (bytes[i] === 0) zero++;
    }
    if (text + zero >= 120 && text >= 3) return true;
  }
  return false;
}

/**
 * Makes a short silent MPEG-1 Layer III file: 128 kbit/s, 44.1 kHz, mono, no tags. 60 frames last about 1.5 s.
 * @param {number} [frames] how many frames
 * @returns {Buffer} the file's bytes
 */
export function silentMp3(frames = 60) {
  const FRAME = 417;
  const bytes = Buffer.alloc(FRAME * frames);
  for (let i = 0; i < frames; i++) {
    const offset = i * FRAME;
    bytes[offset] = 0xff;
    bytes[offset + 1] = 0xfb;
    bytes[offset + 2] = 0x90;
    bytes[offset + 3] = 0xc4;
  }
  return bytes;
}
