# Coast Road

The default scene is a WebGPU-only coastal boulevard. For its source guide, lighting conventions and performance assumptions, see `dist/coast/README.md`. The separate optics circuit is available at `circuit.html`.

# Night Return

Night Return is a small Three.js driving and lighting demo. From the starting position, hold Forward and compare what the low and high beams reveal. At any position, switch to the flashlight and select a target, or aim with the pointer. The offset slider moves the flashlight while keeping the aim fixed.

- Desktop movement uses WASD or arrow keys. F toggles the lights, B switches between low and high beams, E switches between walking and driving, and R resets the position.
- Touch controls support simultaneous movement and lateral input. The driver and both headlamp mounts translate together when changing lane position. The 447 m oval has two straights and two constant-radius bends. A bicycle steering model with lane assist turns the car and the headlamps through each bend. Walking provides shoulder access and a handheld flashlight.
- The sign readout reports distance, observation angle for each lamp, and direct illuminance at the center of the selected sign.

## Reusing the lighting in a game

`dist/photometry.mjs` contains the sign coefficient tables, angle interpolation, and headlamp distributions. `beamCandela` evaluates lamp intensity. For a receiving point, multiply the intensity by the cosine of the entrance angle and divide by lamp distance squared to obtain modeled lux. In `dist/scene.mjs`, each sign receives a separate contribution from each unoccluded lamp. The renderer uses contrast-preserving display mapping with a fixed exposure.

The lookup tables store published initial minimum sign coefficients. The code interpolates between tabulated angles and uses an estimated falloff beyond the tabulated range. The approximately asymmetric low beam and the wider high beam use idealized candela profiles. Replace those profiles with measurements for a specific lamp and vehicle if available. Road paint uses an approximate grazing-angle glass-bead response and roadside posts use a separate reflector material. The sign and eye occlusion check uses tree trunks. The road lighting has no full shadow map. Deer eyeshine uses an approximate angle response.

## Rendering budget

The WebGL path uses one forward pass with instanced trees and road markings, two lamp texture lookups at most per shaded pixel, and no post-processing. Balanced targets 30 fps with a 540,000-pixel cap and reduces its resolution when frame pacing drops. Battery lowers the cap to 330,000 pixels. Detail allows up to 60 fps at 920,000 pixels. The scene redraws when controls change and pauses at rest.

Use the motion FPS readout for a sustained drive on the target phone. Browser scheduling, screen orientation, and thermal conditions can affect the result. The optics circuit requires WebGL 2.

The site is static. Serve `dist/` over HTTP, or use the existing Sites publication. Three.js is bundled locally.
