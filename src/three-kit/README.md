# three-kit

Small modules that measure or tune three.js for this game without forking it. three.js stays a plain dependency pinned in `package.json`; everything here is ours, and an upgrade either keeps working or fails a test here.

The same approach, and the program-change meter, come from Movement Lab's `src/three-kit/`. When one side improves a shared module, port it to the other.

## Rules

- Public seams only: fields on the renderer instance (`renderBufferDirect`, `properties`, `info`), object hooks (`updateMatrixWorld` on a subclass, `customDepthMaterial`, `onBeforeCompile`), methods on objects we own (a skeleton's `update`, a bone rotation's `setFromQuaternion`), and the strings in `ShaderChunk`. Nothing here edits files in `node_modules` or copies three.js source.
- One module per file, with its test next to it.
- Every module that depends on how three.js works inside has an anchor test: it reads the lines it depends on from `node_modules/three/src` (`test/three-source-support.ts`) or from `ShaderChunk`, and fails when they are gone. A three.js upgrade then fails a test instead of silently undoing a patch. To upgrade, bump `three`, run `npm test`, and fix or drop each module whose anchor fails.
- A module that changes behaviour is measured before and after with the fight bench (`node tools/fight-bench.ts`), and the pull request carries the numbers. Counts (draws, program changes) are preferred over milliseconds, because they do not move with the load on the machine.
- A measuring module costs nothing in play: it is installed only while the fight bench measures.

## Modules

### program-changes.ts

Counts the draws for which three re-derives a shader program. Its `setProgram` does that when the material's compiled state does not match the draw (`needsProgramChange`). Nothing is compiled, but each such draw runs `getProgram`, `getParameters` and `getProgramCacheKey`, which was about a tenth of frame script time in Movement Lab before it was fixed there.

`watchProgramChanges(renderer)` wraps the renderer instance's `renderBufferDirect`, which the main pass and the shadow pass both draw through, and compares `renderer.properties.get(material)` with what the draw needs. Overlapping watches share one wrapper, and the last one to stop puts the method back. The fight bench watches its measured window and prints the result on the `programs` line, with the largest rows under it.

| Reason | The material was compiled for | Usual cause |
|---|---|---|
| `version` | an older `material.version` | `needsUpdate = true` set every frame, or a material that is `transparent` and `DoubleSide` without `forceSinglePass` |
| `batching`, `instancing`, `skinning` | a different kind of mesh | one material shared by plain, instanced, batched and skinned meshes |
| `batchingColor`, `instancingColor` | a mesh with or without per-instance colours | one material shared by tinted and untinted batches |
| `fog`, `environment` | another scene's fog or environment | one material drawn in two scenes, such as the game and the item pictures |
| `vertexAlphas`, `vertexTangents`, `morphTargets`, `morphTargetsCount` | a geometry with different attributes | one material over geometries with and without those attributes |
| `toneMapping` | the other kind of draw surface | a tone-mapped material drawn to the canvas and to a render target |
| `lights` | another light state | the scene drawn twice a frame with different lights in view |
| `unknown` | something three checks that this module does not mirror | output colour space, instanced morphs, morph normals or colours, clipping planes, light probe grids |

The fix is nearly always to stop sharing: give each kind of draw its own material, so each keeps its own program.

### dry-draw.ts

Compiles what a draw would draw, without drawing it. `compileWhatDraws(renderer, skip, draw)` runs `draw` with the renderer instance's `render` field swapped for `compileAsync` and its `clear` field made a no-op, then puts both back. A post-processing chain run this way compiles each pass's program in the background, for the render target that pass really draws into and with the defines the pass sets on its first render, so nothing reaches the screen and nothing links on the main thread later. The stage uses it before the title's one real draw (`compileFrame`), skipping the world scene, which its warm-up already compiled. A step that draws once and then remembers that it is done, such as a shade baked for a whole area, asks `isDryRun(renderer)` and stays undone when it was only rehearsed. The picture studio bakes its reflections through the same helper (`src/render/baked-in-steps.ts`). The anchor test checks that `render`, `clear` and `compileAsync` are still fields of the renderer and that a full-screen pass still draws through `render`.

### shadow-pass.ts

Counts what the shadow map costs each frame. `watchShadowPass(renderer)` wraps the shadow map's `render` (an instance field) to mark the pass, and `renderBufferDirect` to read `renderer.info.render` around every draw, so its numbers are three's own. It reports shadow passes, draws and triangles per frame beside every draw of the frame, how often a light's shadow view moved between passes (a cached map would have to be redrawn that often), and the split by caster:

| Kind | The caster |
|---|---|
| `still` | a plain mesh with the same world matrix as at its last shadow draw |
| `moved` | a plain mesh whose world matrix changed since its last shadow draw |
| `skinned` | a skinned mesh, which changes shape every frame it animates |
| `instanced` | an instanced or batched mesh |

The fight bench watches its measured window and prints the `shadows` line. Each watch puts the methods back only while it is still the outermost wrapper, so the bench stops it before the program-change meter.

### steady-shadows.ts

Gives every shadow caster a shared depth material fixed for its kind (skinned or rigid, instanced, morphs, map, side), so the shadow pass never changes a depth program because of draw order. three dresses whichever depth material it uses from the caster's material on every draw, so the shadow does not change. A caster whose material three would give a depth material of its own (alpha-tested map, alpha map, displacement, alpha to coverage, clipping planes) is left to three.

The stage gives casters their material in a sweep over 1,500 objects a frame, so on a big floor a new object could cast its shadow for several frames before its turn. three never copies `customDepthMaterial`, so every dropped item starts without one, and until the sweep came it drew with three's own shared depth material, still holding the program of whatever used it last. The graphics driver had never seen that program with that item's shape and could stop to build it: 100 ms for a skull staff and 133 ms for a heavy crossbow, both in the frame they dropped. `watch(scene, active)` listens for what is added to the scene and `sweep` settles those objects first, before they are drawn.

### seen-shadows.ts

Leaves a caster out of the shadow map when its shadow cannot reach the picture. The map covers 60 x 60 m around the hero, the camera sees a much smaller piece of it, and all light comes from one direction, so about half of the casters shaded only what nobody saw. three asks the light's shadow for a frustum (`getFrustum`) and draws the casters whose bounding sphere meets it. `seenShadows(light)` answers with a frustum that also moves the sphere along the light and keeps the caster only if it meets the view of the camera at a point still inside the shadow camera's box. The sphere is widened by `SEEN_SHADOWS.spare`, more than the blur of a shadow edge on the smallest map, so nothing in the picture changes.

It works only inside `during(camera, draw)`, which the stage wraps around the draw of a frame. A warm-up draw still draws every caster, so the first use of a program stays off the frames in play. The mean number of draws in the shadow pass, props only, before and after: `lava_depths` 61 to 34, `ledger_hall` 29 to 15, `under_hall` 83 to 46.

### seen-instances.ts

Draws every standing copy of one prop in one call, and only the copies in view. The zone used to keep one instanced batch per kind of prop and 20 m square of the map, so a rock whose copies stood in five squares was five draws, each with every copy in its square. `SeenInstances` gathers all batches that share a shape, a material and their shadow flags. Each frame it writes the copies that can be seen, or whose shadow can reach the view, into one buffer. Copies are kept nearest first (farthest first for a see-through material), so near rocks hide the ground behind them early. A copy's place in that order never changes, and only the part of the buffer that changed is sent.

While a wet floor mirrors the scene, a copy that can only be seen in the mirror counts as in view: its bounding sphere is flipped over the floor and tried again. A prop whose copies in view all end less than `SEEN_INSTANCES.leastMirrored` above the water moves, for that frame, to the layer the mirror's camera does not see (`MirrorSight.unseen`, `RAIN_MIRROR.unreflectedLayer` in the game), because its reflection would cover no more than that much floor right in front of it. While the light casts shadows a prop that throws one stays in the mirror: three draws the shadow map once a frame, in the first drawing of the scene, which is the mirror's, and asks there which layers that camera sees.

`StillCells` (`src/render/still-cells.ts`) joins what it holds. A batch with moving copies, with colours or values of its own per copy, or that is never culled keeps its own draw (`joinsAlike`). The gathered batches leave the scene but stay the data the cut-away asks.

Measured standing at the same spots on the low level at 1152x546, mean of seven spots in the Hall of Time and seven in the Hideout, and at every fourth cell each way of the generated levels:

| | Prop draws before | after | Prop triangles before | after |
|---|---|---|---|---|
| Hall of Time | 76 | 29 | 373,000 | 171,000 |
| Hideout | 86 | 46 | 367,000 | 213,000 |
| Lava depths, three levels | 38 | 20 | | |
| Ledger halls, three levels | 12 | 4 | | |

Compared with drawing every copy in the zone, at 86 spots on low and high: 77 are the same picture in every pixel, and at nine between 4 and 28 single pixels of 629,000 differ. The anchor test checks that three uploads an instance buffer by range, frees it when the mesh is disposed and skips a draw of no copies.

### resting-group.ts

A `Group` whose `updateMatrixWorld` does nothing while it rests and is hidden. A monster's rig root is one: every rig is in the scene from the zone's load, and three updates the matrices of hidden objects too, which in the first cave was 11,837 of 14,019 scene objects and 1.84 ms a frame.

### still-group.ts

A group that makes the matrices of what stands in it once. three makes the matrices of every object under a scene anew in each frame, because a scene marks its own matrix as changed each time and that forces every one below it. In a level most objects never move. `buildZoneView` puts the ground, the walls, the prop batches and the caches into one `StillGroup` (`StillCells` in `src/render/still-cells.ts`, which also leaves out the cells far from the view while a frame is drawn); it skips the update until something is added. Never put a thing in it that moves, and add ground that drifts with `addStanding`, which leaves it outside. The objects whose matrices were made in every frame of `lava_depths`, without monsters: 2,619 before, 23 after.

### pose-once.ts

three poses a skeleton once per value of its frame counter, and it bumps that counter between walking the scene and drawing the shadow pass, so every skeleton that casts a shadow computed its bone matrices twice a frame. `poseOncePerTick` holds a skeleton to one pose per stage render, and `nextPoseTick`, which the stage calls at the start of each render, starts the next one.

### quiet-bones.ts

An animated bone's quaternion changes every frame, and three rebuilds its Euler `rotation` from it every time. Nothing in the game reads a bone's Euler angles, so `quietBones` makes that rebuild do nothing. Setting a bone by its angles still turns it.

### held-programs.ts

Keeps built-in shader programs with stable keys for the rest of the session. Custom shader keys start with two numeric stage IDs. Three.js drops these IDs when the last material using the source is disposed. Holding the old program would leave it unreachable under the fresh IDs assigned on the next visit. three deletes a program when the last material using it is disposed, and a zone change disposes the old zone's materials before the new zone is built, so programs the two zones share were deleted and linked again under the loading mark a few seconds later. `holdPrograms(renderer)` adds one use to each built-in program in `renderer.info.programs` the first time it sees it, so three never reaches zero and reuses the program for the same key. The stage holds after every render, except on a tier that releases other zones to save memory. The item studio holds after each compile, so a hovered item's preview does not link the hero's programs again for every item. The programs and the draws are unchanged; only fewer programs are linked.

### program-prime.ts

Moves the first use of each new shader program off the frames that draw. With three's check for shader errors on (see `shader-checks.ts`), the first time three reads a program's uniforms (`getUniforms`, on its first draw) costs 5 to 25 ms of waiting for the GPU process in Chrome, even when the parallel compile reported the program complete long before. A warm-up draw that met several new programs in one frame dropped that frame. `primeNextProgram(renderer)` reads the uniforms of one ready program the renderer has not used yet, and the warm-up calls it, up to its time in the frame, for the programs that are ready before it draws with them. `programsLeft(renderer)` counts the programs that are still compiling and the ones not used yet, which is what the loading cover shows as progress. The programs, the draws and the picture are unchanged; only the frame each first use lands on moves.

### shader-checks.ts

Turns three's check for shader errors off in the released game. three has it on by default (`renderer.debug.checkShaderErrors`), and then reads the program's log and the logs of both its shaders when a program is used for the first time. Chrome keeps the program's answers on the page's side, but not the two shader logs: each of those reads stops the page until the graphics process has worked through everything it was given before. In a recording of the first 35 seconds in play, drawn in software, 222 of the page's 253 waits were these reads, and they took 98% of the time of all first uses. `checkShaders(renderer, wanted)` sets the switch. The stage and the item studio want the check only in a development build, so a broken shader is still named there with its log. The programs, the draws and the picture are unchanged.

### compile-ready.ts

Says when everything a target draws with is compiled. three keeps every version of a material it has compiled (solid, see-through, back faces first), but its own `compileAsync` waits only for the last one, so a draw could start with a version still in the queue and block the graphics process until the queue emptied: 2 to 3 seconds for a player whose shaders are not stored yet. `compileUntilReady(renderer, target, camera, scene, timers)` compiles in the same way and resolves once every kept version is ready. The programs, the draws and the picture are unchanged.

### link-ready.ts

Says when a program is linked in a browser without `KHR_parallel_shader_compile`, such as Firefox. three then calls every program ready at once, and the first read of its uniforms blocks until the browser has linked it and everything asked for before it. `installLinkReady(context)` leaves a browser with the extension alone and returns `null`. In any other it puts one fence after each burst of `linkProgram` calls and answers three's question from those fences without blocking: a program is ready once nothing is left to link. It returns how many links are still open. Firefox runs WebGL in another process through one queue. A command buffer goes there on every `flush`, on every image upload and after 100 KB of commands, and after 70 of them with no answer the next one blocks the page until the whole queue is done (`FlushPendingCmds` in Firefox's `WebGLChild.cpp`), so a freeze is as long as the queue. The warm-up therefore reads the count and hands over about `WARM_UP.linksAtOnce` programs, waits until they are linked, uses them for the first time while the queue is empty and then sends the next portion. The programs, the draws and the picture are unchanged.

### drawn-programs.ts

Knows which shader programs have been drawn with. The first draw with a program makes the graphics card build a pipeline for it, 30 to 200 ms of work on a first visit, while every later draw is almost free. `createDrawnPrograms(renderer)` reads the programs three keeps for a material (through `programsOf` in `compile-ready.ts`) and says which material of a load is the first to bring a program nothing was drawn with yet. The loading cover paces only those materials and counts them as the work that is left. The programs, the draws and the picture are unchanged.

### strip-upload.ts

Uploads a big loaded image a strip of rows per frame instead of all at once. In Chrome a whole 2048² sRGB `ImageBitmap` upload took 27 to 50 ms in one `texSubImage2D`, one dropped frame for each of the hero and gear textures the title warms, while the same image written 512 rows a frame took about 1 ms a strip. `stripUpload(renderer, texture)` lets three allocate the texture with `source.dataReady` false, so `uploadTexture` runs `texStorage2D` and skips the pixels, then each `next()` writes one strip through the renderer's `state` and the last builds the mipmaps. The warm-up's texture uploads call it, a strip a frame, after the textures that upload whole.

A texture is only ever drawn complete: while any texture is being striped the module wraps the renderer state's `bindTexture`, and binding a texture whose strips are not all written writes the rest in one call first. With nothing being striped the renderer binds through its own method. A second texture on the same image (a clone, which shares its GL texture) joins the job already writing it instead of starting another. A texture changed (`needsUpdate`) or disposed while it is being striped is left to three. Only a plain RGBA `ImageBitmap` that three would upload whole, with no mipmaps of its own and `flipY` off, is striped; the pixels and mipmaps are the same as a whole upload, which was checked by reading every mip level back.

### embedded-images.ts

Decodes a picture embedded in several glTF files once. The body and clothing files each carry their own copy of the same skin, hair, brows and outfit pictures, so one Descent floor decoded 68 pictures two to four times: about 130 MB of decoded pictures, and as much again on the graphics card. `createEmbeddedImages(sha256Hex).plugin` is a loader plugin; in `beforeRoot` it hashes each PNG, JPEG or WebP picture stored inside the file and, for one already decoded, seeds the parser's own picture cache (`sourceCache`) with a texture on the same `Source`. three then hands out clones of it, as it does inside one file, and uploads the shared picture once per sampler. A picture is kept only through a `WeakRef` to its `Source`, so it is freed with its last user, and one that failed is decoded afresh by the next file. Pictures by URI and KTX2 pictures are left to three. The anchor test checks the cache lookup, the clone, `beforeRoot` running before the scene loads, and that a texture copy shares its source.

### real-numbers.ts

Hands the graphics card floats where a model file stores joints or packed positions as whole numbers. three declares `attribute vec4 skinIndex`, so a whole number that does not stand for a share (`normalized`) has to become a float on its way into the shader. Direct3D 11 cannot do that while it reads the vertex, so in every browser on Windows ANGLE compiles a second vertex shader that does it. That happens inside the first draw call (`Context11::triggerDrawCallProgramRecompilation`), after the parallel compile has reported the program ready, and it blocks the graphics process. `realNumbers` is a loader plugin: in `afterRoot` it copies every such attribute of the loaded scenes into a `Float32Array`, and meshes that share an attribute go on sharing it. The joints the game writes itself (fitted clothes, shadow casters, hanging cloth, jewelry) are floats too. The values are exact, so the picture is unchanged.

Vertex shaders built a second time while drawing, counted by applying ANGLE's rule to every draw call, before and after: a new game's first 20 seconds 67 to 0 (49 of them in play), Hall of Time 65 to 0, Hourfall Caves 3 107 to 0, Lava Depths 62 to 0, Hideout 54 to 0. The joints of one area take 2 to 6 MB more. The time each build takes was not measured on a Windows machine. The anchor test fails when three stops declaring the joints as floats or converts whole numbers itself.

### anisotropy-limit.ts

Asks for the largest anisotropy a renderer supports as soon as the renderer exists. three asks the driver the first time it uploads a texture with anisotropy and keeps the answer for that renderer. The question is a blocking `getParameter`, so it waits for all graphics work already queued: for the item-picture studio, whose first such upload was often the first loot after a kill, that was 34 and 76 ms. The anchor test fails when three stops remembering the answer.

### dark-lights.ts

Edits `lights_fragment_begin` so the shader skips the direct-light maths for a point or spot light that adds nothing to the pixel: a light at zero intensity, or a pixel past its cutoff distance. three already marks such a light not visible, and every term of the skipped call is scaled by its colour, so the picture does not change. The number of lights and the programs are unchanged.

### point-light-loop.ts

Edits `lights_fragment_begin` so point lights without shadows are read in one real loop instead of one copy of the light maths per light, and a light with no colour is passed over before its struct is read. The scene keeps a fixed set of point lights so that no program is linked in play, and most of them are off at any moment; unrolled, each still cost its distance maths on every lit pixel. A light that is off adds nothing, so the picture does not change: the same frozen frame is identical in every pixel. The loop three unrolls stays for point lights that cast shadows, because a shadow map can only be picked by a constant index. `dark-lights.ts` has to be installed first.

Frame time on an M2, the two versions taking turns in one scene, before and after: Hideout 25.9 to 24.0 ms, Bleeding Street fight 33.9 to 32.4 ms, Holding Vault fight 42.1 to 39.1 ms.

### quiet-lamps.ts

Stops three sending the place of a lamp that is off. The scene keeps a fixed set of point lights so that no program is linked in play (18 on low, 20 on medium), and in play 11 to 13 of them are dark. three still works out where each stands as the camera sees it, so every camera move changed all of them, and every lit shader (about 41) was sent every one again. `quietLamps(renderer, scene)` runs after the draw. It finds the list of lamps the renderer keeps for the scene, and gives each lamp's place its own `applyMatrix4`: a lamp with no colour always stands at the same point, so three finds nothing new to send, and a lit lamp is placed exactly as before. No shader reads the place of a lamp with no colour (`point-light-loop.ts` passes it over), so the picture does not change. Nothing is switched off through `visible`, which would change the number of lamps every program is built for.

Commands per frame sent to the graphics card, before and after, with `shadow-only.ts`, the empty pools hidden and the camera's rounding noise held: hero running in the Hideout on low 3,216 to 2,474 and on medium 4,145 to 3,283, for the same number of draws. The anchor test fails when three places lamps another way or stops keeping one list for the scene.

### lit-lamps-first.ts

Ends the lamp loop of `point-light-loop.ts` at the first lamp that is off. The scene keeps a fixed set of point lights so that no program is linked in play (18 on low, 20 on medium), and 11 to 13 of them are dark at any moment. The loop passed over a dark lamp quickly, but every lit pixel still read the colour of each one. `installLitLampsFirst()` makes three put the lit lamps in front, so the loop can stop at the first dark one instead. three already sorts the lights of a scene and puts those that carry a `map` first; only a spot light has one, so `PointLight` gets a `map` that answers with the lamp itself while it is lit. The number of lamps stays what it was, so no program is built when one lights up or goes out, and a lamp that casts a shadow still comes before all others. For that reason no `PointLight` may cast one: while it is dark it would stand in front of the lit lamps and end the loop. None in the game does; the shadows come from the directional light.

A lamp counts as off at or below `LIT_LAMPS.faintest`. The light of a flash loses a share of itself every frame and never quite reaches zero, so it used to keep its place in the loop for about ten seconds after anybody could see it. The loop reads a lamp once and tests what it has read, because some graphics chips wait again for every read of a list by a changing index.

Frame time on an M4 Max on low at 2560x1330, the two versions taking turns inside one frozen frame, middle of the pairs: Hideout 6.00 ms, 0.43 ms less; Hall of Time 3.97 ms, 0.23 ms less. The anchor test runs three's own `WebGLLights` and fails when three sorts lights another way or starts reading a point light's `map`.

### packed-lamps.ts

Sends the lit lamps to a shader as one short list of numbers. three keeps a lamp as a struct of four values: the shader waits for each of them, and three sends each changed one with a command of its own, to every lit shader. `withPackedLamps(material)`, or `packLamps(shader)` inside a material's own `onBeforeCompile`, gives the shader a list of two rows a lamp: colour and falloff, then place and reach. The list is made from three's own at the moment three sends it, holds only the lamps that are lit, and ends with a row that stops the loop. The loop reads both rows of a lamp before it asks whether the list has ended, so the chip waits once for them and not twice; the row after the last one is inside the list and is not used. A material that does not ask reads three's list as before, and the light is the same. The colour stands first in the list because three only passes a flat list on as it is when its first number is a real one.

One lamp can be told from the others. `markLamp(lamp)` has its reach sent with the sign turned round, and a shader asks `PACKED_LAMPS.marked` inside the loop; the reach itself is read without the sign, so the light does not change. The game marks the lamp that follows the hero, whose glint is dulled. Without the mark every surface had to hold the place of that lamp through the whole loop only to compare it with each lamp in turn. three's list does not say which light a row came from, so the marked lamp is found by its own colour, strength, reach and falloff at the moment the list is sent.

### no-metal.ts

Tells the shader of a surface without metal that it has none. `withoutMetal(material)` turns the `metalness` uniform into a constant 0 for a material whose metalness is 0 and that has no metalness picture, so the compiler drops the sums that only metal needs. It runs once the paint of the material has settled. A material with metal is left alone.

An older graphics chip in an Intel processor works out 8 or 16 pixels of a shader at a time, and it only takes 16 when the shader keeps few enough numbers at once. The floors were too big for that. With both of these, with the reflection in a puddle worked out before the lamps instead of after them (`src/render/rain-coat.ts`), with the place of a pixel read back from the view after the lamps instead of carried through them (`src/render/lit-place.ts`), and with no lamp asked whether it is a far one in the areas that have none (`src/render/far-light.ts`), most of them fit. Estimated by the open Intel shader compiler from the shaders two versions of the running game built on low, in clock steps for each pixel; every loop is counted ten times, so only the two columns of a chip compare:

| | UHD 620 before | after | Iris Xe before | after |
|---|---|---|---|---|
| Hall of Time ground, lower layer | 7,207, 8 at a time | 3,705, 16 at a time | 3,215, 8 at a time | 2,199, 16 at a time |
| Hall of Time paved ground | 6,686, 8 at a time | 4,908, 8 at a time | 5,322, 8 at a time | 5,103, 8 at a time |
| Hall of Time low stones | 4,545, 8 at a time | 1,960, 16 at a time | 3,138, 8 at a time | 2,110, 16 at a time |
| Hall of Time tall stones | 4,554, 8 at a time | 2,022, 16 at a time | 3,161, 8 at a time | 2,149, 16 at a time |
| Planks and hall stone | 4,668, 8 at a time | 2,349, 16 at a time | 3,365, 8 at a time | 2,536, 16 at a time |
| Hideout wet ground | 6,171, 8 at a time | 3,246, 16 at a time | 4,866, 8 at a time | 3,641, 16 at a time |
| Hideout floor of many layers | 10,870, 8 at a time | 8,123, 8 at a time | 8,134, 8 at a time | 7,798, 8 at a time |

The anchor test of `packed-lamps.ts` runs three's own `WebGLLights` and fails when three keeps other values for a lamp or stops passing a flat list on as it is; that of `no-metal.ts` fails when three's shader names the metalness another way.

### without-depth.ts

Lets a shader read the depth of a picture while it draws onto that same picture. Light that lies on the ground (`src/render/ground-decal.ts`) finds the floor from the depth of the world that was just drawn. WebGL refuses to draw onto a picture whose own depth texture is being read, so the whole frame used to be copied into a second picture first, and the light went onto the copy. `drawWithoutDepth(renderer, target, draw)` takes the depth texture off the target, draws, and puts it back, so the light goes straight onto the world. It uses the texture handle three keeps for the depth texture and leaves three's own record of the target alone, so three finds its framebuffer as it left it. A target with several samples per pixel, or one three has not made yet, is drawn onto as it is.

On low, after the world is drawn, a frame takes two full-screen steps instead of three. With the picture the edge smoothing reads kept at 8 bits a channel instead of 16 (`src/render/smoothed-output.ts`), a pixel moves 20 bytes of colour instead of 44, counting one read of each picture. An M4 Max shows no difference in time at 7.7 and 13.7 megapixels; its memory is many times faster than that of a laptop whose graphics share the processor's. The anchor test fails when three attaches a depth texture another way, keeps its handle elsewhere or starts attaching it again on every bind.

### shadow-only.ts

Draws a material into the shadow map and nowhere else. Every person and monster has one simple shape that throws its whole shadow. It must not show in the picture, but three has no way to say so: the shape was drawn a second time with the picture, by a shader that throws every point away, and still cost a shader switch, its joints and a draw call. `shadowOnly(renderer.shadowMap, material)` wraps the shadow map's `render` so the material is visible for that pass only, and `during(draw)` hides it for the rest of the frame. three picks what the picture shows before it draws the shadow map and asks the material again for each shadow, so the shadows are the same. A draw outside `during`, such as the warm-up, sees the material as before. The anchor test fails when three changes that order.

### safe-normals.ts

Edits `normal_fragment_begin` and `normal_fragment_maps` so `normalize( vNormal )` and `normalize( tbn * mapN )` fall back to a finite normal instead of producing `NaN` when opposite vertex normals interpolate through zero or a degenerate UV collapses a tangent frame. On every well-formed triangle the length is near 1 and the result is identical.

### bounce-light/

Synced runtime copy of the private `marginsystems/bounce-light` module (`VERSION.json` records version and source commit). Bakes static zone lights and one diffuse bounce into a paged 2.5D `Data3DTexture` probe volume in a Web Worker, and splices a uniform-gated diffuse and wet-specular lookup into `MeshStandardMaterial` right before `vec3 totalDiffuse = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse;` under one stable `|bounce-light` cache key so enabling or swapping a zone's bounce volume never recompiles shaders.
