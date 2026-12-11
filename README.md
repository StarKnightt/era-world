# Era World

The whole story of humanity on one disc in the sky. A round world floats above a sea of clouds, cut
into slices like a pie, and every slice is a different era: clockwise from the stone age, through the
ancient world, the middle ages, the industrial age and today, to the future. It runs in a browser tab,
built in three.js on WebGPU. Watch the 73-second flight round it, then fly it yourself. The land, the
buildings, the trees, the water, the clouds, the smoke, the sound and the interface are all made in
code. There are no image files, 3D models or audio recordings behind any of it.

![Nine moments from the film: the whole disc, the six eras, the climb and the sunset](media/reel.webp)

*Nine moments from the film, which `tools/render-film.mjs` draws frame by frame from the built page.
Nothing is retouched. The only compositing is a short dissolve at each end of the film, from and back to
the opening and closing frames of its first cut.*

<p align="center">
  <a href="https://starknightt.github.io/era-world/"><img src="https://img.shields.io/badge/fly_it-live-e9b96b" alt="Fly it live"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-e9b96b" alt="MIT license"></a>
  <a href="https://github.com/StarKnightt/era-world/stargazers"><img src="https://img.shields.io/github/stars/StarKnightt/era-world?style=flat&color=e9b96b" alt="GitHub stars"></a>
</p>

<p align="center">
  <a href="https://buymeacoffee.com/prasenx"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/bmc-button.png" alt="Buy me a coffee" height="44"></a>&nbsp;&nbsp;<a href="https://github.com/sponsors/StarKnightt"><img src="https://raw.githubusercontent.com/StarKnightt/StarKnightt/main/assets/support/github-sponsor.svg" alt="Sponsor on GitHub" height="44"></a>
</p>

**Fly it: https://starknightt.github.io/era-world/**

**Watch the film: [era-world-film-github.mp4](https://github.com/StarKnightt/era-world/raw/main/media/era-world-film-github.mp4)**
(1080p, 60 fps, with sound).

**Read the brief it was built from: [PROMPT.md](PROMPT.md).** Unedited.

It needs WebGPU, so use a current Chrome, Edge or Safari. It was built and measured on an RTX 4060,
where the world takes about 8 seconds to build before the title appears. Phones get a lighter version.

## Running it locally

Open `index.html` in Chrome or Edge. It is a single self-contained file of about 1 MB that runs
straight from disk, with three.js bundled in.

To change it:

```
git clone https://github.com/StarKnightt/era-world.git
cd era-world
pnpm install
pnpm dev        # live development server
pnpm build      # rebuilds index.html
```

GitHub Pages serves the root `index.html` from `main`, so a change ships when the rebuilt file is
pushed.

![The walled hill town and its castle in the middle ages](media/stills/02-middle-ages.jpg)

## Controls

Press **watch the film**, or **fly around yourself**. When the film ends you are left in free flight.

| Key or action | What it does |
|---|---|
| Click | Captures the mouse for looking around. **Esc** releases it. Dragging also looks |
| **W** **A** **S** **D** or the arrows | Fly |
| **Space** or **E** / **Q** or **C** | Up / down |
| **Shift** | Faster |
| **1** to **6**, the era buttons or the little map | Glide to an era |
| **0** or "whole disc" | Back out to see all of it |
| **M** or the speaker button | Sound on and off |
| **Esc** during the film | Leave the film and fly from there |

On a touch screen, drag to look, push the stick to fly, and use the three buttons for up, down and
faster.

| URL option | Effect |
|---|---|
| `play` | Starts the film at once |
| `t=30` | Starts the film at that second |
| `hud=0` | Recording mode: plays the film with no interface at all |
| `cam=today` | Starts on a composed view: `hero`, `stone`, `ancient`, `medieval`, `industrial`, `today`, `future` or `finale` |
| `q=low` / `q=high` / `q=film` | Forces a quality setting |
| `mute` | Starts silent |

## The one take

The film has no cuts. The camera comes down out of the sky, goes once round the disc clockwise,
crossing each border low and fast, and goes back up.

| Seconds | Where | What passes |
|---|---|---|
| 0 to 6 | Above | The whole disc over the clouds at golden hour, the sun on the harbour, flocks of birds, then the swoop down |
| 6 to 15 | Stone age | A wild river, dugout canoes, a camp of hide tents under a cave, a mammoth hunt, a stone circle, deer |
| 15 to 24 | Ancient world | Gangs hauling blocks up a ramp beside the pyramids, a great temple, irrigated fields, rowed boats |
| 24 to 34 | Middle ages | Up the hill, over the town walls and past the castle with its banners, windmills, patchwork farms |
| 34 to 43 | Industrial age | Between the smokestacks, a steam train on a long viaduct, barges, an airship |
| 43 to 52 | Today | Up out of the smoke to the skyline, the river, harbour and highway below, then between towers of glass, stone and brick |
| 52 to 63 | The future | White towers wrapped in gardens, one of them a standing ring, sky bridges, a maglev loop, flying pods, solar fields |
| 63 to 73 | Above | Straight up between the towers and back to the whole disc, now at sunset |

![Chimneys, brick mills and the railway viaduct](media/stills/03-industrial-age.jpg)

## What is in it

- **About 9,700 lines of JavaScript** across 48 files in `src/`, blank and comment lines aside.
- **A disc 2.4 km across**, with a snow-capped mountain at its centre, a river that runs through the
  eras and falls off the edge, a rock underside that tapers into the clouds, and a harbour.
- **Six eras** with soft borders, each with its own ground colour so the pie reads from the sky:
  wild green, sand, patchwork fields, brick red, city grey and pale garden. Where two meet, the soil,
  the grass, the trees, the water and the sound blend into each other. Every landmark is invented.
- **Eighteen kinds of tower**, nine for today and nine for the future, each recognisable by its
  outline.
- **25,150 trees** with three-dimensional crowns.
- **About 8,500 people**, animated where they are: hunters round their fires, gangs hauling blocks,
  rowers, a fair under the castle walls, workers in the factory yards, crowds and cyclists in the city,
  strollers on the garden terraces. They are simple figures, made to be seen from 30 m or more.
- **About 1,500 vehicles, boats and animals**: canoes, sailing boats, barges and ships, camels and carts,
  steam trains, cars, an airship, maglevs, flying pods, mammoths, deer and sheep.
- **About 49,000 tufts, flowers, reeds, crops and stones** on the ground.
- **349 birds** and **7,032 puffs** of smoke, steam, dust and spray.

![The future city: white towers wrapped in hanging gardens](media/stills/04-the-future.jpg)

## How it works

### One sky for everything

The sky dome, the haze on distant things, the environment light, the water's reflection and the cloud
sea all read the same colours, so far land fades into exactly the sky behind it. One low sun casts
cascaded shadows. The frame gets bloom, ACES tone mapping and a gentle grade that adds contrast as the
camera climbs.

### The sea of clouds

A ray-marched slab of cloud, shaped by 3D Perlin-Worley noise that the GPU bakes at load. It is drawn
at reduced resolution, accumulated over frames by reprojecting the last one, and scaled up with a
depth-aware filter, so it stays soft with clean edges against the disc.

### Land, buildings and trees

One module knows the shape of the world and everything else asks it. The terrain is a single material
that knows which era it is standing in, with fields, roads and plazas painted onto one large ground
map. Buildings are assembled from a few primitives and merged by material, with texture coordinates in
metres, so bricks and roof tiles come out at true size and are filtered cleanly in the distance. The
towers the film passes close to get real ledges, piers and roof plant. Trees are instanced at three
levels of detail: clumps of leaf cards up close, a lumpy solid far away.

### Nothing hits the lens

Everything that moves is a pure function of time. That lets the film render frame by frame, and lets
`pnpm flyers` walk the whole flight in 0.05 s steps and measure every bird, vehicle, puff and person
against the camera. In the final build the closest bird stays 51 m away, the closest flying pod 63 m
and the closest person 31 m. A second check, `node tools/check-clip.mjs`, measures the flight against
everything that stands still: the lens never comes within 7 m of a wall, a roof or a tree.

### Sound without samples

Every sound is built from oscillators and noise through Web Audio, and the mix follows what the camera
is over: drums and a campfire in the stone age, a market in the ancient world, church bells and
windmills, steam engines and factory whistles, city traffic, and a soft hum in the future. High up
there is mostly wind.

![The disc at sunset](media/stills/05-sunset.jpg)

## Performance

Frame rate while the film plays, at 1920×1080 in headless Chromium with the frame limiter off, on an
RTX 4060 and a Ryzen 5 7600X, measured on 11 December 2026 with `pnpm perf --dist`.

| Moment | Frames per second |
|---|---:|
| Whole disc | 107 |
| Dive | 92 |
| Stone age | 99 |
| Ancient world | 99 |
| Middle ages | 101 |
| Industrial age | 101 |
| Today | 104 |
| The future | 88 |
| Climb | 83 |
| Sunset | 104 |

Each figure is an average over about three seconds, so a single slow frame would not show in it.

Phones and other small touch screens get a lighter setting, with half the trees, smaller shadows and
cheaper clouds. If a machine cannot hold the frame rate, the page lowers its resolution, down to 60%.

## What is not good enough yet

- It reads as a very detailed miniature more than as real aerial footage.
- Trees, palms, houses and chimneys repeat.
- The mountain and the stone-age cliff are smoother than real rock.
- People, horses, mammoths and boats are simple shapes. They hold up at the distance the film keeps,
  not when you fly right up to them.
- A few things end bluntly: the viaduct runs into a plain block, and the pyramid ramp into a plain box.
- Water reflects the sky but not the buildings beside it.
- Zoomed in, there is a faint blue fringe along the rim of the disc.
- In free flight only the ground stops you. You can pass through buildings.
- The phone layouts were checked in emulated phone screens on a desktop GPU, not on a real phone.
- The sound's levels were measured, but nobody has judged it by ear.

## The film

`pnpm build && pnpm film` renders the film: 73 seconds at 60 fps, drawn frame by frame from the page
itself, with no screen recording. Every frame is drawn at 3840×2160 and scaled down to 1920×1080 with
a lanczos filter, so fine detail stays sharp without shimmering. Each frame is also the average of 12
renders spread across the shutter, which gives motion blur, with sharper shadows and finer clouds than
the live page. The soundtrack is rendered offline by the same code that plays it live, and an
interrupted render carries on where it stopped.

The film opens on the first frame of its first cut and dissolves into the current world over 1.6
seconds, and ends the same way in reverse (`tools/film-ends.mjs`). That first cut is not in the
repository, so in a fresh clone run `pnpm film --new-ends`.

NVENC writes three files:

| File in `media/` | What it is for |
|---|---|
| `era-world-film.mp4` | The master, at constant quality 16 |
| `era-world-film-x.mp4` | Posting on X, about 44 Mbps |
| `era-world-film-github.mp4` | Under 100 MB, the one kept in this repository |

## Tools

The capture and test tools drive the page in headless Chromium and refuse to run on anything but an
NVIDIA GPU. They were written for Windows. Install their browser once with
`pnpm exec playwright install chromium`.

| Command | What it does |
|---|---|
| `pnpm film` | Renders the film and the stills. Needs ffmpeg with NVENC on the PATH |
| `pnpm check` | Screenshots from fixed cameras, measured and set beside reference photos, in `.world-check/`. The photos are not in the repository |
| `pnpm flyers` | Fails if anything that flies comes close to the lens at any moment of the film |
| `node tools/check-clip.mjs` | Fails if the camera comes near anything that stands still |
| `pnpm perf` | Frame rate at ten moments of the film |
| `pnpm shot hero stone` | Quick screenshots of composed views |
| `node tools/ui-check.mjs` | Clicks through the title, film, free flight, era buttons, phone layouts and sound |
| `node tools/contact.mjs` | Contact sheets of the film, a frame every 2.5 s |

## Layout

```
index.html      the built page, one self-contained file
src/
  main.js       boot, frame loop, URL options, the recorder's hooks
  world/        layout, terrain, the rim and waterfall, water, trees, painted ground
  eras/         the six slices, one file each, and the two sets of towers
  arch/         building primitives and procedural surfaces
  life/         boats, trains, traffic, herds, flying pods, birds, smoke
  render/       sky and haze, sun and shadows, cloud sea, post pipeline, noise
  film/         the camera path and the composed views
  play/         free flight
  ui/           title, captions, era buttons, map, touch controls
  audio/        the synthesised soundscape
  core/         math, seeded random numbers, quality settings
tools/          capture, check, timing and film scripts
media/          the pictures on this page
```

## Zero assets

There is no `TextureLoader`, `GLTFLoader`, `RGBELoader`, `AudioLoader`, `fetch`, `XMLHttpRequest`,
`new Image` or `createImageBitmap` anywhere in `src/`. The pictures in `media/` are output of the
page, not input to it.

## How it was built

Claude Sonnet 5.5 built it in Claude Code from the brief in [PROMPT.md](PROMPT.md), using the
[world-taste](https://github.com/StarKnightt/world-taste) skill for art direction. The direction was a
golden-hour aerial, mixed from its late-afternoon mountain valley and sunlit cliffside town, with the
dials at realism 9, density 9 and life 8. Twenty-five photographs were the targets, and the skill's
browser check was run against them until it had nothing left to flag.

## Credits

Built with [three.js](https://threejs.org) (MIT), Vite and Playwright.

The reference photos were used only as local visual targets while building. They are not part of the
page, and `refs/` is not committed or shipped. All are from Wikimedia Commons (licence texts:
https://creativecommons.org/licenses/):

| Reference | Author | Licence |
|---|---|---|
| [Karst peaks with sea of clouds at sunrise, South view from the top of Mount N...](https://commons.wikimedia.org/wiki/File:Karst_peaks_with_sea_of_clouds_at_sunrise,_South_view_from_the_top_of_Mount_Nam_Xay,_Vang_Vieng,_Laos.jpg) | Basile Morin | CC BY-SA 4.0 |
| [Sunrise at Corbert Gap above clouds](https://commons.wikimedia.org/wiki/File:Sunrise_at_Corbert_Gap_above_clouds.jpg) | Kasuna | CC BY-SA 4.0 |
| [Above the clouds Annapurna Conservation Area](https://commons.wikimedia.org/wiki/File:Above_the_clouds_Annapurna_Conservation_Area.jpg) | Sudeepacharya076 | CC BY-SA 4.0 |
| [Yellowstone flood event 2022- swollen Lamar River and Lamar Valley (after) (5...](https://commons.wikimedia.org/wiki/File:Yellowstone_flood_event_2022-_swollen_Lamar_River_and_Lamar_Valley_(after)_(52216503459).jpg) | YellowstoneNPS | Public domain |
| [Okavango Delta, Botswana4](https://commons.wikimedia.org/wiki/File:Okavango_Delta,_Botswana4.jpg) | Joachim Huber | CC BY-SA 2.0 |
| [Templo funerario de Hatshepsut, Luxor, Egipto, 2022-04-03, DD 13](https://commons.wikimedia.org/wiki/File:Templo_funerario_de_Hatshepsut,_Luxor,_Egipto,_2022-04-03,_DD_13.jpg) | Diego Delso | CC BY-SA 4.0 |
| [Karnak Temples](https://commons.wikimedia.org/wiki/File:Karnak_Temples.jpg) | Ahmed Bahloul Khier Galal | CC BY-SA 4.0 |
| [By ovedc - Aerial photographs of Luxor - 38](https://commons.wikimedia.org/wiki/File:By_ovedc_-_Aerial_photographs_of_Luxor_-_38.jpg) | Ovedc | CC BY-SA 4.0 |
| [Vallee fertile du Nil a Louxor](https://commons.wikimedia.org/wiki/File:Vallee_fertile_du_Nil_a_Louxor.jpg) | unknown | Public domain |
| [1 carcassonne aerial 2016](https://commons.wikimedia.org/wiki/File:1_carcassonne_aerial_2016.jpg) | Chensiyuan | CC BY-SA 4.0 |
| [Mont-Saint-Michel vu du ciel](https://commons.wikimedia.org/wiki/File:Mont-Saint-Michel_vu_du_ciel.jpg) | Amaustan | CC BY-SA 4.0 |
| [Windmills of Consuegra (7079300441)](https://commons.wikimedia.org/wiki/File:Windmills_of_Consuegra_(7079300441).jpg) | Michal Osmenda from Brussels, Belgium | CC BY 2.0 |
| [Consuegra Castle and Windmills - 2013.07 - panoramio](https://commons.wikimedia.org/wiki/File:Consuegra_Castle_and_Windmills_-_2013.07_-_panoramio.jpg) | rheins | CC BY 3.0 |
| [Steam across the viaduct - August 2023](https://commons.wikimedia.org/wiki/File:Steam_across_the_viaduct_-_August_2023.jpg) | Charles Miller | CC BY 2.0 |
| [SBB Historic A 3-5 705 Rümlingen Viaduct](https://commons.wikimedia.org/wiki/File:SBB_Historic_A_3-5_705_R%C3%BCmlingen_Viaduct.jpg) | Kabelleger / David Gubler | CC BY-SA 4.0 |
| [Ancoats Redhill Street- 4556](https://commons.wikimedia.org/wiki/File:Ancoats_Redhill_Street-_4556.JPG) | Clem Rutter, Rochester, Kent. | CC BY-SA 3.0 |
| [Kronospan's factory at y Waun (Chirk)](https://commons.wikimedia.org/wiki/File:Kronospan%27s_factory_at_y_Waun_(Chirk),_Wrexham_County_Borough,_Wales,_belching_out_smoke_within_200_meters_to_2_conservation_sites_(AONB_and_a_SSSI)_07.jpg) | Llywelyn2000 | CC BY-SA 4.0 |
| [Aerial view of the Nairobi skyline from the KICC rooftop at golden hour](https://commons.wikimedia.org/wiki/File:Aerial_view_of_the_Nairobi_skyline_from_the_KICC_rooftop_at_golden_hour.jpg) | Lebu Ayiga | CC BY-SA 4.0 |
| [Navy Pier Summer](https://commons.wikimedia.org/wiki/File:Navy_Pier_Summer.jpg) | Moses8910 | CC BY-SA 4.0 |
| [Sydney (AU), Harbour Bridge -- 2019 -- 2881](https://commons.wikimedia.org/wiki/File:Sydney_(AU),_Harbour_Bridge_--_2019_--_2881.jpg) | Dietmar Rabich | CC BY-SA 4.0 |
| [Highway 401 and Highway 62 Interchange in Belleville, ON](https://commons.wikimedia.org/wiki/File:Highway_401_and_Highway_62_Interchange_in_Belleville,_ON.jpg) | Crombie McNeill | CC0 |
| [Parco Biblioteca degli alberi](https://commons.wikimedia.org/wiki/File:Parco_Biblioteca_degli_alberi.jpg) | Goldmund100 | CC BY-SA 4.0 |
| [Oasia Hotel Downtown](https://commons.wikimedia.org/wiki/File:Oasia_Hotel_Downtown.jpg) | Leonid | CC BY-SA 2.0 |
| [Aerial view of the Supertree Grove, Gardens by the Bay, Singapore - 20170721](https://commons.wikimedia.org/wiki/File:Aerial_view_of_the_Supertree_Grove,_Gardens_by_the_Bay,_Singapore_-_20170721.jpg) | dronepicr . | CC BY 2.0 |
| [Kōwhai Park Solar Farm PA01](https://commons.wikimedia.org/wiki/File:K%C5%8Dwhai_Park_Solar_Farm_PA01.jpg) | Paora | CC0 |

## Licence

MIT. See [LICENSE](LICENSE).

Built by [Prasenjit Nayak](https://prasen.dev) ([@prasenx](https://x.com/prasenx)).
