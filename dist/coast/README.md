# Alder Inlet

See the [repository guide](https://github.com/shelbeeely/The-Night) for local startup and the [engineering guide](https://github.com/shelbeeely/The-Night/blob/main/ALDER-INLET.md) for module responsibilities and release checks. From the repository root, run `python3 -m http.server 3000 --directory dist`. The desktop path uses WebGPU and Pixel defaults to WebGL2.

## Explore

Drive the 447 m loop around a fictional Washington coast inlet. On touchscreens, the left stick steers and the right stick controls acceleration, braking and reverse. On foot, move with the left stick and aim the flashlight with the right. On a keyboard hold W to accelerate. A/D steer the four-wheel Ammo.js raycast vehicle with lane assist, S brakes and reverses. E switches to walking, F operates the lights, B switches between low and high beams, and R resets the approach to the first bend. On foot, WASD moves relative to the view and the arrow keys look around. Open Lighting lab to edit the moon, puddles, fog, bloom and exposure.

## Night drive

Choose **Start night drive** to leave the marked bay in drizzle. Follow the road to the Public Dock sign, park in the right-side bay, and choose **Walk**. Aim the flashlight at the white border, then return to the lit door. The HUD shows distance to the boarding point. The parked body and timber rails stop the walking player. Follow the loop forward and stop at the original bay. The Reference Bend and Photometry controls return to free exploration.

## Rendering guide

| Module | Responsibility |
| --- | --- |
| main.mjs | WebGPU device lifecycle, resize budget, lights, PMREM capture and debug controls |
| pipeline.mjs | HDR color, view normals and depth, half-resolution GTAO, selective bloom, FXAA and AgX output |
| sky.mjs | Twilight gradient, angular star cells, lunar disc and analytic halo |
| materials.mjs | Three noise scales define puddle basins. A grain term, roughness and clearcoat distinguish the dry aggregate from water. A low-resolution planar capture adds reflected buildings and fixtures |
| world.mjs | Instanced spruce trees, cedar-sided harbor buildings, dock timbers, basalt sea stacks, shoreline and exponential height-dependent haze |
| optics.mjs | Textured traffic signs and painted lane stripes with separate light-source and observer vectors |
| course.mjs | Closed route geometry and view-relative walking |
| vehicle.mjs | Bullet rigid chassis, four suspension rays, speed-sensitive steering, rear-wheel drive, four-wheel brakes and static verge colliders. Simulation steps at 60 Hz independently of display cadence |
| loaders.mjs | KTX2 transcoding and meshopt-compressed glTF loading |

The moon starts at 0.095 lux. Hemisphere fill is an artistic approximation to ambient bounce. All 20 shielded streetlights use broad 1,250 cd spot beams aimed toward the pavement and the headlights sample the shared asymmetric candela chart per lamp, with inverse-square decay and finite influence distances. These example values and beam shapes are editable. AgX compresses the HDR highlights after bloom. The sky and lunar halo approximate scattering analytically. Puddle reflections assume a flat road. Reflective film uses an angular lobe with illustrative widths and gains. The walkthrough is constrained to the road and shoulders.

For a replacement asset, call `const {gltf}=assetLoaders(renderer)` after renderer initialization, then `scene.add((await gltf.loadAsync('./assets/hotel.glb')).scene)`. Keep new assets on the same origin. Procedural geometry and materials work without any replacement assets.

Graphics profiles change drawing-buffer size, ambient occlusion, puddle reflection resolution and airborne particle count. The scene keeps one shadow-casting moon and instanced scenery. The HUD shows achieved FPS and the current resolution scale. Profile names identify tuning targets. Each device still needs a measured run.

The bundled Ammo.js WebAssembly build comes from the Three.js r180 examples distribution. Its upstream project is https://github.com/kripken/ammo.js/. Walking parks the vehicle and Drive returns to that position. The road crown, ruts, gravel shoulders, and verge rails have physics colliders. The road and shoulder meshes share their vertices with the rendered surface. Buildings, foliage and the dock are scenery. Suspension and grip are tuned for this demo.

## Rain

The Seattle-inspired default uses fine, slow-falling drizzle, a low cloud deck and small impact rings. Drops show most clearly around lights. Raising intensity lengthens the streaks and increases their fall speed and ripple amplitude.

Lighting lab → Rain (mm/h) sets precipitation independently from wind speed and heading. Walk up to a green sign with the flashlight on to inspect the clearcoat highlights. Vertical faces have pinned beads and intermittent sliding drops. In puddles, expanding impact rings perturb the clearcoat normal and the planar reflection lookup. The existing Puddle coverage control adjusts the water footprint independently.

The effects in `rain.mjs` use a shared instanced precipitation draw for precipitation and procedural surface shaders. The camera frustum determines where particles are recycled. Active particles fall in world space. The headlamp beam and nearby streetlight beams modulate streak visibility. Droplet geometry and impact timing are visual approximations rather than a fluid simulation. Shader derivatives fade subpixel detail at a distance.

Rain wets each solid scenery material. Timber, mineral, foliage and sealed surfaces have separate darkening, roughness and clearcoat settings. Smooth finishes also carry close-range beads. Surface orientation approximates exposure and runoff. The model does not trace overhead shelter. Switching off rain stops impacts immediately, while the accumulated wet film dries with a 52-second time constant. Puddle coverage remains independently adjustable.

Coastal fog adjusts the density of slowly drifting, ground-hugging harbor fog independently of rain. Streetlight scattering uses a local approximation around the four nearest fixtures. The road surface receives direct lighting from all twenty fixtures.

## Weather controls

Open Lighting lab → Weather to choose Clear, Drizzle (0.5 mm/h), Rain (4 mm/h), Storm (20 mm/h), or Snow. Drizzle is the initial setting. Storm drives the same particle pool harder and adds directional lightning, denser fog and thunder delayed by strike distance. Enable Weather audio to hear it. Lightning flashes have a separate switch and start disabled when the browser requests reduced motion.

Snow begins calm, builds over six seconds, blows for fifteen and eases over eight, following a twelve-second calm interval. The snowpack builds independently and melts after changing weather. The road, shoulders, rocks, roofs and foliage shade the settled snow in their existing materials. Wet puddles retain the existing short-lived procedural impact rings.

The shared precipitation pool caps at 3,600 instances. Density changes the active instance count. Ambient lighting updates on mode changes and meaningful changes to the snow envelope. The weather gain bus layers crossfaded noise loops with scheduled low-frequency thunder.

## Reference bend

Use the Reference bend menu under the canvas to restart the same approach in Clear, Drizzle, or Storm with the headlights on, AgX exposure set to 1.16, and preset surface water. Look for the green sign, raised amber markers and the broken center stripe. The paint response falls sharply where the drainage channel floods it. The elevated marker face retains a separate angular response. The light profiles move with the suspension and share the same lookup in surface lighting, retroreflection and precipitation.

Both candela charts are idealized. Use Photometry for per-lamp readings at the three fixed stations. The white and green dock sign use 3M DG³ Table A initial minima, with the −5° measurement mapped to a 5° entrance magnitude. The readout samples the white border and reports the unobstructed return. The lighting shader clips rays against continuous guardrail bands and the parked car. Guardrail posts, buildings and terrain do not cast headlamp shadows. The white edge lines, yellow center line, and raised markers have estimated returns. Puddle reflections use a planar approximation.

The Ammo driver uses estimated per-wheel grip for asphalt, gravel, rain, and snow. A 12 m/s scripted braking check stops from dry pavement in about 6.8 m and from saturated pavement in about 11.0 m from brake application. Those distances describe the simulation. Tire spray uses surface wetness and wheel speed as an estimate of available water. Windshield droplets refract the rendered scene in driving mode. Use Lighting lab → Wipers to switch the sweep on or off. Walking clears the windshield pass.

Use Graphics under the canvas to switch profiles during play. Auto selects Pixel 10 for a browser reporting mobile or a coarse touch pointer without hover, and RTX 3060 otherwise. It uses pointer behavior rather than identifying the installed GPU. Profile selection is saved on the device.

| Profile | Internal pixel ceiling | FPS target | AO scale / samples | Puddle capture scale | Particle budget |
| --- | --- | --- | --- | --- | --- |
| Pixel 10 | 230,400 | 30 | Off | Off | 1,300 |
| RTX 3060 | 2,073,600 | 30 | 0.50 / 16 | 0.35 | 2,800 |
| RTX 5070 | 3,686,400 | 30 | 0.65 / 24 | 0.45 | 3,600 |

Adaptive resolution lowers the linear scale after sustained slow frames, down to 55% of the profile's starting resolution, and restores detail gradually when cadence recovers. All three profiles cap the scene at 30 rendered frames per second. The cap follows browser display ticks, and fast displays skip excess callbacks. Visual comparisons and sustained profiling require a WebGPU device. The reference menu makes the starting geometry, beam state and exposure repeatable while weather particles and lightning remain dynamic.


## Performance capture

Choose **Performance** and **Record drive** after the scene warms up, then drive the route. For comparable results, use the same profile, weather and route and record at least one full lap with the tab visible. Stop recording to see average FPS, the 95th-percentile frame interval and the share of frames that missed the 30 FPS budget by more than 1 ms. The capture stops at three minutes, when the tab is hidden, or when rendering stops.

**Download results** saves a local JSON report with additional frame interval percentiles and a timeline of weather, travel mode and drawing-buffer changes. Frame intervals measure browser animation cadence during rendering. They do not measure GPU command duration.

## Photographic materials and geometry

The source images are CC0 from Poly Haven. Alder Inlet ships WebP albedo and OpenGL normal maps resized from the 2K downloads. Color maps use sRGB and normal maps use linear sampling. Road water, snow, ripples and retroreflection retain their existing simulation.

- Asphalt aggregate. https://polyhaven.com/a/asphalt_04
- Weathered dock and facade timber. https://polyhaven.com/a/wood_planks_grey
- Cracked shoreline rock. https://polyhaven.com/a/rock_boulder_cracked

Pixel 10 loads six 1K maps (about 1 MB transferred). Both RTX profiles load six 2K maps (about 4.6 MB transferred) and use beveled dock planks. The RTX 5070 profile also increases spruce branch and shoreline rock tessellation above the RTX 3060 profile. Changing profiles swaps the texture resolution and mesh detail in place. Road collision geometry and the 30 FPS adaptive-resolution target are shared across profiles.


The road accumulates estimated local water, loose snow, packed snow and slush. The texture and per-wheel samples come from the same map. Water flows toward lower cells and drains at the verge. Snow moves downwind, accumulates at sheltered edges, compacts under moving tires and melts through slush. Rain impacts are sampled against the road, roof envelopes, dock and car. Wind shifts streaks and spray, and changes the wetting on exposed faces. These are procedural models awaiting matched real-world comparisons.

Use Moon phase, Moon elevation and Cloud coverage for repeatable comparisons. The phase curve uses Krisciunas and Schaefer (1991) and elevation extinction uses Kasten and Young (1989) air mass with an estimated extinction coefficient. The direct and diffuse cloud response remains an approximation. Disable Harbor lights and use the Lights button to isolate the sky. The 30 FPS cap and the original optical coefficients apply to all graphics profiles.


The Pixel render path defaults to WebGL2 and uses one scene pass and the windshield composite. It keeps both headlamp profiles, retroreflection, weather state, and rain impacts. It omits ambient occlusion, bloom, planar puddle captures, sky environment baking and moon shadow maps. Four reused spotlights follow the closest harbor fixtures. The desktop path retains the full effects. Use `?graphics=pixel` to explicitly start with the lighter path. Switching between Pixel and desktop rendering on a desktop browser reloads the scene.


## Browser asset cache

The game uses a first-party service worker on HTTPS (or localhost) to cache requested textures, bundled libraries and WebAssembly. It loads only the assets requested by the current graphics profile. GitHub Pages versions the cache by deployed commit and removes old versions. The HTML and game code follow the usual browser network policy, so this is a repeat-load optimization. GPU upload, texture decoding and frame rendering still happen normally.

Spruce crowns and shoreline rocks render in three distance batches. The near mesh follows the graphics profile, and midrange and distant geometry are shared. Distance checks run five times per second with a 6 m buffer on either side of a transition. The harbor mesh uses finer spacing near the coast and coarser spacing offshore.

Snow coverage uses a soft blend from the simulated road and shoulder into surrounding snow. Wind can transport loose snow after precipitation stops. A moving car pushes loose snow outward behind its wheels, while packed tracks stay in place. Airborne powder and liquid spray use different lifetimes and appearance. Drift and wake transport are estimates. Below freezing, repeated tire passes glaze existing packed tracks and liquid water or slush can refreeze. Use Lighting lab → Road temperature (°C) to compare freezing and thawing. Ice lowers grip at individual wheels and makes walking respond more slowly to changes in input.


For a fixed-resolution comparison, open the same scene with `?graphics=pixel&fixed-resolution` and then with `?graphics=pixel&fixed-resolution&scenery=baseline`. Use the same weather and drive. The Performance JSON includes average and peak triangles, draw calls, and visible scenery sectors. The base world stays resident as the camera moves.
