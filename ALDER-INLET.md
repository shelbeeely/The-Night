# Alder Inlet engineering guide

See the [player guide](dist/coast/README.md) for controls, reference comparisons, profile settings, and asset credits. This guide covers the owned game code, test suite, and deployment. Third-party code is bundled under `dist/coast/vendor/` and `dist/three.mjs`. Consult the included license files for upstream terms.

## Entry points and frame order

| Entry point | Responsibility |
| --- | --- |
| `dist/index.html` and `dist/coast/style.css` | Coastal scene markup, import map, objectives, touch controls, photometry, performance UI, and browser cache registration |
| `dist/coast/main.mjs` | Renderer selection and error recovery, scene and physics initialization, controls, reference resets, and per-frame integration |
| `dist/circuit.html`, `dist/scene.mjs`, and `dist/style.css` | Standalone WebGL optics lab. It has its own driver and graphics options |
| `dist/course.mjs` and `dist/diagrams.js` | Optics Circuit course and corner-cube and glass-bead diagrams |
| `dist/photometry.mjs` | Shared coefficient tables, idealized beam functions, and beam texture encoding and sampling |
| `dist/coastal-starter.zip` | Downloadable starter snapshot. It is separate from the current deployed scene |

The frame limiter accepts browser animation callbacks at a maximum sustained cadence of 30 FPS. The coastal frame consumes inputs, advances driving or walking, places the camera and lamp mounts, updates the environment, advances surface and precipitation effects, composites the windshield, and submits the frame. The FPS counter and recorder sample accepted frames. Ammo advances at 60 Hz using an accumulator inside the render loop. Very long frame deltas are clamped.

## World, interaction, and geometry

| Module | Responsibility |
| --- | --- |
| `course.mjs` | Coastal centerline, signed distance from the centerline, course wrapping, walk movement, and vehicle assist geometry |
| `road-profile.mjs` | Asphalt crown, wheel ruts, service cut, shared render and collision mesh, and baseline tire grip coefficients |
| `road-surface.mjs` | Reference Bend start, road-height export, and procedural drainage shader utility |
| `world.mjs` | Instanced terrain details, timber buildings, rails, vegetation, dock, ocean, fixtures, markings, and scene material wiring |
| `scenery-lod.mjs` | Per-profile distance bands, ocean mesh segment budgets, and transition hysteresis |
| `vehicle.mjs` | Ammo chassis, wheel contacts, suspension, steering assist, brake and drive forces, road and verge colliders, and per-wheel surface response |
| `walking.mjs` and `parked-car.mjs` | Parked-car access point, walking collision, and the visible car and courtesy lights |
| `guardrails.mjs` and `guardrail-shader.mjs` | Rail dimensions and CPU/GPU finite-ray intersections against the continuous rail bands |
| `night-drive.mjs` | Drive, park, inspect with the flashlight, reboard, and continue around the loop to finish |
| `sticks.mjs` | Pointer ownership and independent joystick axes with a dead zone |

World distances are in meters. The closed course has two straights and two 31 m radius bends. Heading zero faces north (negative world Z). The road mesh and Ammo ground triangles come from the same profile. Guardrails have collision proxies, and walking is bounded by the shoulders with collision around the parked car. Buildings and dock structures are scenery.

Trees and rocks use three instanced batches per 32 m world sector. The near mesh follows the selected graphics profile. Middle and distant geometry is shared. Distances are recomputed at 5 Hz with hysteresis, using the drawing buffer height, field of view and object size to estimate how much screen space each mesh occupies. Instance buffers are rewritten when objects change tiers. The asphalt ribbon uses roughly 32 m render chunks generated from the same continuous mesh, with shared edge normals. Three.js culls each mesh against the camera for that pass, including the separate shadow and reflection cameras. Collision, snow, rain, and gameplay stay resident everywhere. Ocean spacing is denser toward the shore.

## Weather and surface state

| Module | Responsibility |
| --- | --- |
| `weather.mjs` | Rain rate, wind heading and speed, temperature, blizzard envelope, lightning pulses, and thunder distance |
| `surface-state.mjs` | Persistent water, loose snow, packed snow, slush, and ice. This module is independent of Three.js |
| `road-weather.mjs` | GPU upload and coordinate mapping for the surface grid, plus the snow blend between road, shoulders, and terrain |
| `precipitation.mjs` and `rain-impacts.mjs` | View-centered rain and snow pool, wind drift, approximate roof and vehicle interception, and visible impact rings |
| `rain.mjs` and `materials.mjs` | Weathering of wood, rock, foliage, and sealed materials, and road water, snow, ice, clearcoat, and reflection |
| `windshield.mjs` | Screen-space bead refraction and a wiper sweep driven by rain. Walking bypasses the effect |
| `tire-spray.mjs` | Local water and loose snow sampled at the wheels, with separate liquid and powder appearance and wind response |
| `weather-audio.mjs` | Generated ambience, opt-in gain, and thunder timed by strike distance |

The 376 × 872 world-space surface grid uses 0.25 m cells. Only cells near the road and shoulders participate in updates. At 5 Hz, the solver adds precipitation, moves water to lower cells, drains the verge, and advects loose snow with wind. Sheltered cells release less powder. Diffusion and a visual shoulder-to-terrain blend soften the grid footprint. The car wake transfers a portion of loose mass from behind the wheels into adjacent cells. It leaves packed snow in place.

The road-condition texture stores water, loose snow, packed snow, and slush in RGBA. The ice texture stores glaze separately. CPU sampling uses the same byte values, coordinate origin, and bilinear interpolation as the shaders. The channel full scales are 4 mm water, 8 mm each for loose and packed accumulation, 4 mm slush, and 1.5 mm ice. These are modeling quantities, and the snow scalars are used as coverage proxies. They do not represent a surveyed snow-bank height. Values above the rendering scales saturate in the texture.

Driving compacts fresh snow. Below freezing, repeated wheel passes can glaze existing packed tracks, and standing water and slush can refreeze. Above freezing, ice releases water and snow melts through slush. The road shades fresh snow brighter than packed tracks and shows darker, smoother glaze. Tires lose grip at sampled ice patches. The walker responds more slowly to input on ice and slows in loose snow and slush. The road-temperature slider is an input to these approximations. The game does not model tire heat, salt, black-ice chemistry, body balance, or deep drifts that lift the car.

## Light transport and graphics

| Module | Responsibility |
| --- | --- |
| `moonlight.mjs` and `sky.mjs` | Lunar phase curve, elevation extinction, cloud attenuation, sky disc, glow, and stars |
| `headlamps.mjs` and `streetlights.mjs` | Beam atlas, moving lamp geometry, fixture lights, local fog illumination, and guardrail and parked-car occlusion |
| `optics.mjs` and `sign-photometry.mjs` | Road markings, raised markers, sign sheeting, and diagnostic return before weather or occlusion |
| `graphics.mjs` and `pipeline.mjs` | WebGL2 and WebGPU profiles, frame cap, adaptive drawing-buffer size, and post-processing |
| `surface-textures.mjs` and `loaders.mjs` | Locally bundled 1K and 2K material textures and optional glTF, KTX2, and meshopt loading |
| `frame-capture.mjs` | Local frame-interval statistics and downloadable JSON, including profile, backend, and buffer changes |
| `dist/asset-cache.js` | First-party, on-demand cache for textures, libraries, and WebAssembly. Each deployment has its own cache revision |

Sign sheeting uses published 3M initial minimums at the listed geometries, with interpolation and estimated tails. In the coastal scene, the signed −5° sample is mapped to 5° entrance magnitude. Beam patterns, paint, raised markers, cloud scattering, and vehicle grip are estimates. The optically distinct effects are modeled separately: ordinary material lighting, water and ice highlights, and retroreflective return. Full scene headlamp occlusion and measured wet-marking calibration remain open.

To compare culling at fixed resolution, use `?graphics=pixel&fixed-resolution` and `?graphics=pixel&fixed-resolution&scenery=baseline`. The baseline uses the previous scene-wide batches and distance bands. The Performance recorder now exports average and peak submitted triangles and draw calls from the renderer plus the number of tree and rock sectors visible to the main camera. Submitted metrics include other render passes when they run. The baseline reports no sector count. At six fixed Pixel-sized views, the camera-visible geometry estimate fell by about 41%. Draw calls increased on most views. A timed hardware comparison is needed to determine the net effect.

Pixel 10 defaults to a WebGL2 compatibility path. It skips ambient occlusion, bloom, planar reflections, moon shadows, and periodic environment bakes. It uses four reused physical spotlights and a 230,400-pixel buffer ceiling, with additional adaptive scaling. Desktop profiles use WebGPU with the full post-processing and larger asset budgets. Render frame intervals include browser scheduling and are not GPU execution times.

## Tests and release checks

Run `node --test test/*.test.mjs` from the repository root. The suite covers the beam and sign models, guardrail intersections, graphics pacing and resolution, LOD band selection, weather deposition and drift, vehicle wake, freeze and thaw, driving and parking, walking collision, and frame reporting.

1. Verify the coastal route and Optics Circuit both serve from the GitHub Pages subpath. Inspect the browser console for asset, shader, and device errors.
2. On each target device, drive the same route in Storm and Snow. Check rain impacts, wind reversal, wipers, snow tracks and glaze, touch or keyboard input, and the dock walk. Repeat with a clear sky for the moonlight comparison.
3. Export Performance JSON after warm-up. Compare average FPS and p95 frame interval against 29 FPS and 35 ms respectively. Record browser and device, and check for device loss or blocked controls.
4. Save fixed-exposure reference comparisons. Validate braking and material return only against measurements with matching inputs and geometry. Browser tests and software graphics captures do not qualify Pixel or RTX performance.

## Deploying

The Pages workflow downloads the triggering commit and extracts `dist/` directly. It substitutes the commit SHA into the asset-cache worker, uploads an artifact named for the run attempt, waits for that artifact to appear in the API, and deploys it to GitHub Pages. The workflow runs on pushes to `main` and manual dispatch. The site is [shelbeeely.github.io/The-Night](https://shelbeeely.github.io/The-Night/).

Use relative URLs for site assets. If the public build and the checkout disagree, verify the deployment run and the SHA stamped into `asset-cache.js`. Profile choices persist locally. WebGPU device loss on an explicitly selected Pixel WebGPU path retries via WebGL2. A browser with graphics support disabled may still show a startup error.
