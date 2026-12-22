Before you start: install the skill this prompt uses with `npx -y skills add StarKnightt/world-taste -y`, then read its SKILL.md and follow it.

﻿first, reply with just your reasoning effort number, nothing else. then do the task below.

build "era world": a round world floating above a sea of clouds, cut into slices like a pie, where every slice is a different era of human history. you fly around it and dive into each era in the browser with three.js, and it looks like real drone footage.

the idea in one line: the whole story of humanity on one disc in the sky, going clockwise from the stone age to the future.

the slices, clockwise (each a wedge of the same disc, with soft natural borders where one era blends into the next, never hard walls):
1. stone age: wild river valley, grassland, cave mouths with campfire smoke, a few far-off hunters as tiny silhouettes, mammoth-like herds far away.
2. ancient: stone temples and stepped monuments in sand-coloured stone, irrigated fields along a river, boats with sails.
3. medieval: a walled hill town, castle, timber houses, windmills, patchwork farm fields, smoke from chimneys.
4. industrial: brick factories, smokestacks, steam trains on viaducts, canals, grey-gold smoky light.
5. today: a modern city with glass towers, highways with moving traffic, parks, a harbour.
6. future: a clean bright city of tall white and glass towers wrapped in greenery, flying vehicles, solar fields, maglev lines. this is the payoff at the end.
all landmarks are generic and original: no copies of real famous buildings or any brand's designs.

the film (one continuous take, no cuts, about 60-75 s):
- 0-6 s: the first frame already stops the scroll: the whole disc floating above the clouds at golden hour, all six eras visible at once, sun glinting, haze, birds. the camera starts to swoop down.
- 6-60 s: fly clockwise from the stone age to the future, about 8-10 s per era. dive low into each one (over the river, past temple tops, over the castle walls, between smokestacks, between glass towers), and cross each border low and fast so you see one era turn into the next. something new appears every 3-4 seconds; never hold a shot where nothing happens.
- 60-72 s: in the future city, rise straight up between the towers and pull back to the whole disc again, now at sunset, with the edge of the disc dropping away into the clouds. hold 2-3 s. end.

the look:
- photoreal, bright and warm, like real aerial footage: golden hour, real cloud shapes, aerial haze and depth. not stylized, not cartoon, not game graphics. never dark, never night, never rainy.
- the air is full: smoke, steam, birds, dust, distant boats and vehicles moving at several depths. clean empty air looks fake.
- surfaces hold up close: weathered stone, real roofs, real trees with 3d canopies, water that reflects the sky.
- people only far away as small silhouettes; never fly close to a person.
- nothing that flies (birds, vehicles, smoke particles) may pass so close to the lens that it fills the frame or flashes. check every flying object's distance to the camera in code over the whole path.

the play (the page, not only the film):
- press play to watch the film in real time. after it ends, free-fly mode around the disc with mouse look (click to lock the pointer, esc releases), w a s d, up and down, shift for faster, and buttons to jump to each era.
- sounds made in code that change with each era: wind and birds, drums and campfire, market bustle, church bells and windmills, steam engines and factory whistles, city traffic, and a soft hum for the future.

github repo name: StarKnightt/era-world
rules:
- everything procedural or code-made. no downloaded models, textures or audio unless free with a clear license.
- use my world-taste skill fully (github.com/StarKnightt/world-taste): read SKILL.md and its references first, pick the closest art direction, plan the camera shots, then pull 15-25 real reference photos with refs.mjs (aerial photos: river valleys, ancient temples and irrigated fields, medieval walled hill towns, industrial towns with smokestacks and viaducts, modern city skylines from above, green futuristic city concept-like aerials), look at every one and keep only true matches. after every big change run world-check against those photos and go through the slop list. don't ship anything that hasn't passed the check against the real photos.
- also use the installed skills that fit: threejs-procedural-architecture, threejs-procedural-materials, threejs-volumetric-clouds, threejs-atmosphere-aerial-perspective, threejs-procedural-vfx, threejs-exposure-color-grading, threejs-camera-direction.
- clouds must be soft and clean, never pixelated or blocky (upscale with a depth-aware filter and temporal accumulation if drawn at reduced resolution). check zoomed crops.
- the page runs at 60fps on an rtx 4060 and works on phone. the film recording can use heavier settings than real time (more samples, higher-res shadows, motion blur), since it is rendered frame by frame.
- copy the <!-- star-toast --> script block from the end of index.html in F:\sky-islands into this page's index.html, with the repo name changed. keep a ?hud=0 recording mode that hides all UI including it.
- i'm away and can't answer questions. make your own calls and keep going until it's done. if the power goes out you'll be stopped: keep PROGRESS.md up to date with the exact next step.
- render gate: i play games on this pc. when you are about to render the final film, do NOT start it. write F:\era-world\RENDER-READY.md (what it is, length, expected render time) and wait, checking every 60 s, until F:\era-world\GO.txt exists. everything else (building, quick screenshots, checks) you can do any time.
- when it's done (after GO): render the full film with your own frame-by-frame recorder (?hud=0, 1920x1080 60fps, with the page's own sound) to media/era-world-film.mp4, encoded as standard h264 yuv420p + aac with faststart so X can play it, plus 4-5 stills of the best moments. write a README in the same style as github.com/StarKnightt/golden-line (read it first), with screenshots. push it to a new public github repo (name above) with github pages on. leave a DONE.md with the live link, run instructions and what you'd improve next.
