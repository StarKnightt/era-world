// The film keeps the first cut's opening and closing frames. It opens on that cut's first frame and dissolves
// into the new world on the way down, and dissolves back into its last frame at the very end. The camera path is
// the same in both, so the two pictures line up and only the ground and the buildings change.
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FIRST_CUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'media', 'fallback', 'era-world-film.mp4');
const HOLD = 6;                                        // frames at each end that are the first cut alone
const FADE = 90;                                       // frames the dissolve takes (1.5 s at 60 fps)

/** Do the frames [first, last) of a film `total` frames long reach into either end? */
export const touchesEnds = (first, last, total) => first < HOLD + FADE || last > total - HOLD - FADE - 1;

/**
 * The extra ffmpeg input and the filter graph that lay the first cut over a run of new frames starting at
 * frame `first`. `convert` is the filter the new frames go through on their own.
 */
export function withFirstCutEnds({ first, total, fps, convert }) {
  const frame = `(N+${first})`;
  const k = `max(1-clip((${frame}-${HOLD})/${FADE},0,1),clip((${frame}-${total - 1 - HOLD - FADE})/${FADE},0,1))`;
  const weight = `(${k})*(${k})*(3-2*(${k}))`;         // eased, 1 = all first cut
  return {
    input: ['-hwaccel', 'cuda', '-ss', (first / fps).toFixed(6), '-i', FIRST_CUT],
    graph: `[0:v]${convert},setpts=PTS-STARTPTS[new];[1:v]fps=${fps},format=yuv420p,setpts=PTS-STARTPTS[old];`
      + `[new][old]blend=all_expr='A+(B-A)*${weight}':shortest=1[v]`,
  };
}
