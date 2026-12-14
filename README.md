# Alder Inlet · Night Return

A small coastal Washington night-driving demo with weather, a walkable turnout, and a separate retroreflection lab.

- [Play Alder Inlet](https://shelbeeely.github.io/The-Night/)
- [Open the Pixel 10 profile](https://shelbeeely.github.io/The-Night/?graphics=pixel&backend=webgl)
- [Open the Optics Circuit](https://shelbeeely.github.io/The-Night/circuit.html)
- [Controls, lighting comparisons, and graphics profiles](dist/coast/README.md)
- [Architecture, simulation, testing, and deployment](ALDER-INLET.md)

## Run locally

The published files live in `dist/`. No build or dependency installation is required.

```sh
python3 -m http.server 3000 --directory dist
```

Open `http://localhost:3000/`. The desktop scene uses WebGPU. The Pixel profile and the Optics Circuit use WebGL2 by default. Use HTTPS when accessing a development server from another device so secure-context browser features are available.

Run the automated tests with Node.js 24.

```sh
node --test test/*.test.mjs
```

Choose **Start night drive** to begin the dock route. Choose **Performance → Record drive** to capture frame pacing on your device. All coastal graphics profiles cap rendering at 30 FPS. Sustained performance on physical devices remains a separate verification step.
