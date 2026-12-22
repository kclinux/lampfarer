# Playing Lampfarer

A short guide for the player. It has no spoilers. For the keys, see the table in `README.md`; the same keys are repeated here where they matter.

## Make a Warden

Choose **New Game**. The game uses the first free slot. If all three slots are in use, it asks which one to replace. You set:

- **Name.** Up to 14 letters, digits, spaces or dashes. A gamepad cannot type, so the name stays "Warden".
- **Class.** Emberwright (fast bolts, skill Nova), Gladewatch (slow, hard, long shots, skill Volley), or Stonewarden (a short spread of shards, the most health, skill Bulwark). Each class has its own weapon, skill and passive. The screen shows them as you choose.
- **Boon.** One small gift: Kindled Heart, Fleetfoot, Deadeye, Scavenger, Aether-touched or Second Wind.
- **Attributes.** You get 4 points to spend on Might, Vigor, Swiftness, Focus and Luck. Unspent points keep until later. Each level gives one more point, spent on the Warden page of the journal.
- **Looks.** Cloak, skin, hair and hair style. They change nothing else.
- **Difficulty.** Story (foes hit half as hard and fall sooner), Adventure (the game as made), or Heroic (foes hit harder and take more to put down). You can change it later in Options while you play.

## Moving, aiming, shooting

Move with W A S D or the arrow keys. Aim with the mouse and hold the left button to shoot. With a gamepad, use the left stick to move, the right stick to aim and the right trigger to shoot. In Options you can turn "Hold to fire" off (one press starts firing, the next stops it) and turn the aim line on or off.

## The dash and the class skill

**Dash** with Space or Shift. You cannot be hurt during the dash, and it has a short cooldown. The **class skill** (right mouse button or Q) costs aether, which refills over time. The class skill differs by class.

## Relics

Three relics are found in the world. Each changes what your shots or your dash can do, and each opens a way that was shut. The game tells you when you find one.

## Gear and the smith

You carry four pieces of gear. Brannoch, the smith in Hearthglade, tempers them with Glim and with materials gathered in the wild. The Gear page of the journal shows the next upgrade for each piece and what you still lack.

## Bounties and the Ember Ring

The notice board in Hearthglade posts bounties for materials. More appear as you travel. The **Ember Ring** in Hearthglade is a repeatable trial against waves of foes. Its tiers open as you go on, and the first win of the last tier pays a rare prize.

## Waystones and travel

Stand at a Waystone and press E to heal and save. Lit Waystones also let you travel between them. You can use the Map page of the journal to travel while standing at a lit Waystone. If you fall, you wake at the entrance of the room where you fell, at full health, with a little of your Glim lost. Only a fall in a Warden's arena or the giant's arena sends you back to the last Waystone. Pause, Return to Waystone takes you back to your Waystone. It is grayed out when foes are near, or when your Waystone is in the room you are in.

## Hints and the reset rune

Puzzles never trap you. In a puzzle room, press H (or Y on a gamepad) for a hint, one step at a time, from a nudge to the full answer in words. A reset rune stands in each puzzle room: press E on it, or hold R, or use Pause, Reset puzzle. It puts the room back as it was.

## The journal

Press Tab or I (View on a gamepad). It has pages for the Warden (attributes and talents), Gear, Tasks, Notes (the tablets you have read and what the story has told you) and the Map. At certain levels you choose a talent from a pair.

The lore page fills in two ways: a tablet you read is copied into it, and the other entries come with the story (meeting a person, reaching a place, defeating a Warden). The game tells you each time with "Written in the journal", one after another when several come together.

## Saving

- **Three slots.** The game saves on its own when you enter a room (not the first room after a load), at a Waystone, after a boss's defeat scene (a game saved there loads in that boss's arena), after a gear upgrade at the smith, after a quest reward, after an Ember Ring trial win, before an Export and when you quit to the title (both only if something changed, and quitting only when no foes are near), and when the page is hidden or closed (if something changed). Pause, Save saves by hand (not while foes are near). If a save cannot be written, the game shows "Not saved". Before the first save, the pause card says "Not saved yet".
- **Where saves live.** The browser keeps them for the page. It writes them to disk a few seconds after the game saves. If the browser crashes (not a normal close) in that time, the last few seconds of saves can be lost. A slot is never damaged by this. Export is the lasting backup, so export a save file now and then.
- **A file opened from disk shares its saves with other files.** In Chromium, the browser Chrome is built on, every local file you open gets one shared storage area. Any other HTML file you open from your disk can read, change or erase the game's saves, and all of those files share one storage quota. The automated checks confirmed this in Chromium; other browsers were not checked and may differ. Keep other files you do not trust out of the same browser, and use Export as your backup.
- **Export.** Pause, Export writes a file such as `lampfarer-slot1-20261217-1430.wick.json` to your downloads.
- **Import.** On the title screen choose Import, pick a slot, then choose the file. If the slot already holds a game, the game asks first ("Replace `<name>`, level N, saved ...?" with Export first, Replace and Cancel), and asks again once the file is read (Yes or No). It checks the file and says if it had to correct anything. While the game waits for the file, the screen shows Back. If you close the file window without choosing a file and the game keeps waiting, press Back. A gamepad cannot open the file picker: use the keyboard or mouse.

### If a "Not saved" warning shows

It means the browser is not keeping the game. You can play on, but your progress lives only in this window.

1. Open Pause and choose **Export** now. Keep the file.
2. Free some space, or try another browser, then save again. "Saving works again" shows when it succeeds.
3. Do not close the tab before you export. To go on later, use Import with the file.

## Options

| Tab    | Settings                                                                                   |
| ------ | ------------------------------------------------------------------------------------------ |
| Sound  | All sound, Music, Effects, Voices, Mute, Music from (Recorded or Made live)                |
| Play   | Difficulty (in play), Hold to fire, Aim line, Text speed, Button prompts, Export reminders |
| Screen | Screen shake, Flashes, Detail                                                              |

Comfort settings: set **Screen shake** to zero to turn it off, set **Flashes** to Reduced to keep bright flashes small and soft, and set **Text speed** to All at once. **Button prompts** can show keyboard keys, gamepad buttons, or whichever you used last. **Detail** can be lowered on a slow machine.
