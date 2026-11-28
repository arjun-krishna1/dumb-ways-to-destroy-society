# Review round 1 — visual, UX, devices (triaged)

Reviewer: independent art director / UX lead. Tested at 1280×720, 844×390,
667×375, 390×844 (portrait), 1024×768, 1920×800. The stage is a fixed
1280×720 canvas, so on-screen size = logical size × scale (0.54 on a
landscape phone, 0.305 on a portrait phone). All items ACCEPTED unless noted.

## P0

1. **Portrait phones are unusable** (stage is 390×219 px with huge bars; the
   rotate hint fades after 9 s). Fix in two parts:
   a. Non-play scenes (title/menu, prompt/lesson/result cards, interstitials,
      endings, closing, log, town, settings, results) get a real portrait
      layout that uses the full screen height.
   b. During play in portrait: the 16:9 stage is shown as large as it fits,
      with the HUD (verb, tokens, fuse) moved into the bars at readable size,
      and a persistent (non-fading) "Rotate for a bigger view" strip. Never
      block play.
2. **Lesson/result card on landscape phones**: buttons render 35 px tall,
   sub-labels ~6.5 px, title line grey #9AA1B8 at 2.4:1 contrast. Fix:
   buttons ≥ 84 logical px high, text floor 24 logical on cards, secondary
   grey ≥ #5A6280.

## P1

3. **No pause on touch.** Add a pause button (≥ 88 logical px hit area) in
   the HUD; the pause card gets Resume / Restart / Quit to title.
4. **Small touch targets** (visual at 844×390): Settings 65×33, Back 87×33,
   motion segments 57×34, log "Open ↗" 59×22, log arrows 28 wide, literal
   chips 30 tall, balance defenders 41. Rule: every tappable thing has a hit
   area ≥ 84 logical px in its smaller dimension; grow art where it is also
   visually too small.
5. **Minimum font**: anything the player must read is ≥ 22 logical px
   (≈ 12 px on a landscape phone). Remove decorative micro-text (several
   games draw 8–12 logical px text: keyring, sweetspot, rubberstamp,
   copypaste, shipit, partyhats, balance). Town name labels and log source
   URLs are also too small. Sabotage's documents turn to noise on a phone:
   enlarge the reports and simplify their detail.
6. **Closing screen**: Dot's speech bubble overlaps "Play Overtime"; button
   says "by aisafety.info" but the copy field shows a lesswrong.com URL —
   make label and link agree ("hosted on LessWrong"); enlarge the copy label.
7. **Figure/ground**: coral props on the coral Act 3 wall (sweetspot
   capabilities wheel and SPICY zone, keyring's coral Margo), yellow cheese
   on the yellow Act 2 wall, yellow tokens on yellow. Fix: stronger backdrop
   wash behind play (the town is also busy behind the action in most games),
   a soft paper-white halo/backing or contact shadow for interactive props,
   and per-act tint swaps where a prop matches the wall.
8. **Static loss gags**: offswitch lose (~1.4 s of only a thought bubble),
   partyhats lose (~1.3 s near-static). Every loss gag needs anticipation →
   consequence → settle with Otto and the Tabs acting.
9. **Otto's size doesn't track capability during play.** In Act 3 Otto is
   often a small corner bust. In Act 3 (ottoVersion 3) Otto should read as
   huge: a partial body entering from a frame edge wherever the layout
   allows, with the gameplay prop in front. Act 2 Ottos person-sized.
10. **Screen readers get nothing.** Mirror lesson-card, log-detail, closing
    and results text into a visually hidden DOM region with aria-live.
    (A separate "large text" setting is NOT planned: the size floor covers it.)
11. **Bundle weight**: assets.js is 4.55 MB (3.4 MB gzipped). Convert sprites
    and backdrops to WebP in the artifact build (keep PNG/JPEG sources), aim
    for < 1.8 MB total.

## P2

12. Ultrawide/tablet letterbox bars are flat navy: extend the act wall/desk
    colour and paper texture into the bars.
13. Title: the floating "(unread)" text next to the warranty card reads as
    debug text; print it on the card.
14. Sweetspot: the needle splits the "SWEET SPOT" label; move zone labels
    outside the arc.
15. Town on phones: sprites/confetti overlap name labels; welcome banner
    covers the house row.
16. Copypaste loss: add a clear "64" reveal beat so the flood reads.
17. Colour-blind safety: sweetspot's green vs coral zones collapse to the
    same khaki — add patterns (hatching) and unobstructed labels; give the
    rogue Otto in balance a shape cue (jagged visor edge) as well as the red
    eye.
18. Contrast: "Tap when you're ready" white at 75% over the dim scene ≈ 2.9:1.
19. Reduced motion is honoured by the shell but only 3 microgames reference
    it: remove shake/floods/rapid pulses inside games under reduced motion.
20. Cache the static backdrop to an offscreen canvas (frame cost under 4×
    CPU throttle was ~50 ms, mostly fill).
21. NOT planned now: unifying outline weight between painted backdrops and
    code-drawn props (a stronger backdrop wash, item 7, covers most of it).

## Protect (do not change)

Palette and act theming; Tabs and Otto designs; the title unbox; prompt-card
letter pop; paper-tear transitions; stamp slams; v2/v3 install cutscenes;
the balance catapult and copypaste escalation gags; the no-scroll, resize-safe
layout.

## Measured

60 fps locked on desktop (0.5–1.1 ms main-thread per frame). No page scroll
at any size down to 320×480. Keyboard navigation inside the log and town was
not verified by the reviewer.
