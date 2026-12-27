# Step 12 proof: old file against new file

Run once at the switch (2026-12-27), against the copies each site had before step 12. They need those old copies, so they are not part of the normal test run.

1. `input_equiv.js` - plays one seeded random stream of 30,000 events (keys, typing in a text box, touch joystick, look-drag, pinch, mouse, wheel, every on-screen button, blur, enable/disable, invert, zoom, `collect()`) into the old `js/input.js` and the shared `ui/input.js` with the site's own keys. After every event: camera, `collect()` result, listener calls, joystick drawing, button classes and preventDefault calls must be identical.
2. `avatar_equiv.js` - builds every look (default, every option of every part, 60 random, the gift pieces, the robber's stripes, a given material) with the old `js/avatar.js` and the shared `game/avatar.js`, each with the site's own `core.js`, then gear, swing, emotes and walking. Every node's name, parent, on/off, position, rotation, scale, vertex positions and colours are hashed and compared.

How to run again: get the old copies with `git show 02cc7e0:js/input.js` (cutesy-town) and `git show 336715b:js/input.js` (emberlight-hollow), the same for `avatar.js` and `core.js`, into two folders, then

    node avatar_equiv.js <family-shared> <old town folder> <old emberlight folder>
    TOWN_APP=<town>/js/app.js EMBER_MAIN=<emberlight>/js/main.js node input_equiv.js <family-shared> <old town folder> <old emberlight folder> 30000

The results are in `../RESULTS.txt`.
