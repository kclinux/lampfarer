# Lampfarer look guide

One page for anyone who paints, so a thing drawn in play matches the same thing in a
cutscene panel. Reference code: `src/gfx/panels/_kit.js`
(`greatLantern`, `oathstone`, `eyeNiche`, `flame`, `ember`, `figure`, `spirit`); it is private to the
panels, so read it and draw your own.

Colors by palette key: `hg`, `tw`, `gd`, `cf`, `ho` = `Palette.region` of hearthglade, thornwood,
glimmerdeep, cinderforge, hollow; `hero` = `Palette.hero`; `look` = `Palette.look`; `mix` = `Paint.mix`.
Sizes are fractions of the thing's full height, measured up from the middle of its foot.

## Paint style (the note at the top of `src/gfx/paint.js`; that file is the source)

1. Light comes from the upper left. Shade with Paint.blob and Paint.poly, not with gradients of your own.
2. Never black or white: Paint.darken and Paint.lighten. Outline = Paint.outlineOf(fill), 2 px.
3. Colors only from Pal. Hero gold, ember and flame belong to the player's own light, nothing else.
4. Solid things sit on Paint.shadow. Lights get Paint.glow at about three times the visible radius.
5. Finish static art with one Paint.grain (0.5 smooth, 1 standard, 1.5 rough). Never per frame.

On rule 3: the player's light is the Everwick's, so `hero` colors are also right for the Everwick,
the Kindlings, lamps lit from it, and Oathstone's eye, heart and runes. Nothing else.

## The Great Lantern

A great lantern on the hilltop, a landmark over the village. Never a tower, never a lighthouse:
no tapering shaft, no gallery, no beam. Bottom to top:

- **Steps and plinth** (0 to 0.215): three stone steps, half-widths 0.37, 0.31, 0.25, each 0.035
  high; then a plinth, half-width 0.2, with one small arched door (0.06 wide) for scale. Stone
  `mix(hg.light, hg.alternate, 0.3)`. On it a **brass foot** (to 0.275), a little wider than the glass.
- **Glass body** (0.275 to 0.775): four-sided, half-width 0.155 at the bottom widening to 0.188 at
  the top. Brass corner ribs, two thinner upright ribs inside, two cross bars at 1/3 and 2/3: a
  face of nine panes. Brass is `cf.alternate`.
- **Collar and cap** (0.775 to 0.945): a peaked brass cap with eaves that overhang to 0.27, its
  top cut flat (0.08 wide). On it a **carrying ring**, radius 0.03, center at 0.968.
- **The Everwick** hangs inside: a chain from the cap to a brass cradle at 0.44; the flame, 0.25 high, stands in it.
- **Lit**: glass filled top to bottom `hero.gold` > `hero.flame` > `hero.ember`, a glow at three
  times the body, thin rays. **Dark**: a cold lamp. Glass `mix(gd.base, gd.midtone, 0.35)` with two
  slanted sheen bars, brass `mix(cf.alternate, gd.base, 0.55)`, chain and empty cradle still visible.

## Oathstone and the Hollow Colossus (one being)

A standing stone that learned to stand guard, hewn from the hill by the Lampwrights: old,
weathered, gentle. Never a robot or a suit of armor: no hinged joints, no plates, no symmetry, no
machined edge, no neck, no mouth, no second eye. It stands right of the Lantern, about as tall.

- **Base** (0 to 0.25): no legs. One mass growing out of the rock, half-width 0.33 at the ground
  narrowing to 0.2, with a dark cleft up its middle (to 0.27) and two loose rocks at its foot.
- **Trunk and chest** (0.23 to 0.81): fitted blocks, half-width 0.3 at 0.56. Seams run out from the
  heart like the joints of an arch.
- **Heart**: a five-sided keystone, point down, 0.15 wide, center at 0.63, of a paler stone
  (`mix` toward `gd.light`). It has one hairline flaw. Hollowed: the Gloam's crack runs through it.
  Freed: the crack glows `hero.gold`.
- **Shoulders**: two boulders, not a pair. The one on our left is bigger and higher (top 0.9,
  out to 0.49); the one on our right is smaller and lower (top 0.83, out to 0.42).
- **Head**: one leaning capstone, 0.28 wide and 0.22 high, sunk between the shoulders, tilted
  about 4 degrees. In it the **lantern-eye**: one arched niche (0.064 wide, 0.085 high, dark
  inside, a sill line under it) with one small flame-shaped light, `hero.gold` with a `hero.flame`
  core. When the head is bowed the light sits low in the niche.
- **Arms**: long, of stacked stones: upper arm, a heavier forearm that widens to the wrist, then a
  **big hand** (a block 0.25 wide, three finger stones and a thumb) that hangs to just above the
  ground. The arm on our right hangs 0.03 lower. The hands matter most: the story ends in them.
- **Runes**: short carved strokes, one per Lampwright. Two columns of four down the chest, three
  under the heart, one larger on the keystone, **three on the back of each hand**. Whole: they
  glow `hero.gold`. Hollowed: dark cuts, no light.
- **Stone** `mix(hg.alternate, hg.light, 0.45)`. Wear: chips, lichen specks, moss `tw.midtone` on every
  upper face, grass tufts on shoulders and head (snow instead in winter).

States. _Whole_: upright, eye and runes lit. _Hollowed_: head and the bigger shoulder sunk toward
the Lantern, runes dark, eye at a third, a jagged crack in `darken(ho.alternate, 0.7)` from the upper
left of the chest down across the heart. _Holding the flame_: bowed over the Lantern, both hands closed round the glass,
light between the fingers. _Freed_: hands open upward, hand runes and heart gold.

**The boss.** The Colossus is this being, hollowed, seen from the arena floor: the same
capstone head with the one niche eye (the eye-beam comes from the niche), the two unequal boulder
shoulders, the keystone heart, the same hands with three runes on the back (the weak point after
a slam). Phase 2: the chest blocks around the keystone part like fingers uncurling and show the
Everwick behind a Gloam veil. Gloam on it is `darken(ho.alternate, 0.7)` with a lip of
`mix(ho.alternate, ho.accent, 0.4)`, soft and wet, like damp, never spikes or teeth.

## The three Wardens

In the panels they are seen from behind, walking away, each with a Kindling held ahead.

| Warden         | Shape                                | Cloak           | Hair           | Kindling color                    |
| -------------- | ------------------------------------ | --------------- | -------------- | --------------------------------- |
| Orla (Root)    | hood up                              | `look.cloak[1]` | hidden         | `mix(hero.gold, tw.accent, 0.55)` |
| Neve (Glass)   | bare head, hair to the shoulders     | `look.cloak[2]` | `look.hair[5]` | `mix(hero.flame, gd.accent, 0.5)` |
| Ewart (Cinder) | bare head, the broadest of the three | `look.cloak[5]` | `look.hair[1]` | `mix(hero.ember, cf.accent, 0.5)` |

Released (the `kindling_*` panels), each is a **shape of light** in their Kindling's color: a small
oval head, sloped shoulders, a gown that flares to the ground and fades out before it gets there.
No face, no outline, drawn additively. Ewart's is 1.5 times as wide.

## Maren and the hero

Both are the small cloaked figure of `src/gfx/art/_figure.js`; this is how it reads.

- **Silhouette**: a bell. A large round head, nearly half the figure's height (the figures are
  small and big-headed so a face reads at game size), on sloped shoulders, a cloak that widens to
  a hem at the shins and trails a little behind, short legs, one arm out with what it carries.
  Enemies and bosses with a face keep to the same idea: the head and the eyes are drawn large.
- **The hero**: the player chooses cloak, skin and hair (`look`), so a panel never fixes them.
  In `dark_lantern` the hero is a small dark shape, hood up, cloak `look.cloak[6]` mixed into the
  night, and a **hand lantern** in `hero.gold` held forward, with a pool of gold on the ground.
  The lantern is what says "hero". In play the hero carries it at the side by its ring, because
  the forward hand has the weapon; it shows from behind too.
- **Elder Maren** (`npc:maren`): white hair `look.hair[6]` up in a knot, a long shawl
  `mix(hg.detail, hg.base, 0.35)`, her lantern on a **staff**. It holds the last spark of
  the Everwick (STORY 3.8), so its flame is `hero.gold`, small and low; the hero's lantern is
  lit from it. The village's lamps were lit from the Everwick's last sparks too and burn lower
  every winter: the same flame, dimmer and nearer `hero.ember`. No panel shows her: she is the
  voice telling them.

## Flame and ember

- **Flame** (the Everwick, the Kindlings, any lamp lit from it): a teardrop, point up, widest a
  quarter of the way up, a little over half as wide as tall. Body `hero.gold` running to
  `hero.ember` at the foot. Inside it, standing on the foot, a second teardrop 0.62 as tall, in
  `hero.flame`. It may lean; it never forks. Around it a glow in the body color, a fainter wide one in ember.
- **Kindling**: the same flame, body in its own color (table above), foot mixed halfway to
  `hero.ember`; the core stays `hero.flame`, so all three still read as the Everwick's.
- **Ember in the air**: a small flame, a soft glow nine times its height, and a thread of about
  fourteen sparks below it, each smaller than the last, swaying wider as they fall.
- **Gloam** is the opposite: no core, no edge, no glow. Soft sheets and slow tendrils, `darken(ho.alternate, 0.7)`.
