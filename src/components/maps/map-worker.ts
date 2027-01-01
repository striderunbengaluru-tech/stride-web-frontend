import { setWorkerUrl } from 'maplibre-gl'

// MapLibre runs its tile parsing in a web worker that ships as a separate file.
// A bundler can't find that file on its own, so the library has to be told
// where the bundled copy ends up. Importing this module once, before any map is
// created, does that. Client-only: it is reached through the map components,
// which load with `ssr: false`.
setWorkerUrl(new URL('maplibre-gl/dist/maplibre-gl-worker.mjs', import.meta.url).toString())
