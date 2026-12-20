# Third-party notices

## 3D characters (public/models/)

All three models are by **Quaternius** (https://quaternius.com), released under
**CC0 1.0 Universal** (public domain dedication,
https://creativecommons.org/publicdomain/zero/1.0/). No attribution is required;
we credit the author anyway.

| File | Source model | Pack | Licence |
| --- | --- | --- | --- |
| `public/models/wolf.glb` | Wolf | Ultimate Animated Animal Pack, https://quaternius.com/packs/ultimateanimatedanimals.html | CC0 1.0 |
| `public/models/dog.glb` | Shiba Inu (recoloured black and white) | Ultimate Animated Animal Pack, https://quaternius.com/packs/ultimateanimatedanimals.html | CC0 1.0 |
| `public/models/shepherd.glb` | Male_LongSleeve (recoloured, our hat and crook added in code) | Animated Men Characters (Feb 2019), Quaternius free models | CC0 1.0 |

Where the files came from (fetched 2026-12-19 through GitHub, the only host reachable from the build sandbox):

- Wolf and Shiba Inu `.glb`: the mirror in https://github.com/trebeljahr/quaternius-showcase
  (`public/glb/animals_pack/`). Its `LICENSES.md` lists the pack as CC0-1.0 with the source page above.
- Male_LongSleeve `.fbx`: https://github.com/beep2bleep/FreeAssetsByKenneyNLandQuaternius
  (`FreeModels by Quaternius[Patreon]/Characters and Animals/Animated Men Characters - Feb 2019/`), whose
  `License.txt` from Quaternius states CC0 1.0 Universal. Converted to glTF with three.js (FBXLoader → GLTFExporter).

Processing: unused animation clips removed and the rest renamed (idle, walk, run, hit, attack, sit, bark,
swing), primitives merged by material, keyframes resampled, vertices quantized and the buffers compressed with
EXT_meshopt_compression (glTF-Transform 4, meshoptimizer). Materials are replaced at runtime by the game's toon
materials in its own palette.

## Font (src/assets/fonts/)

**Baloo 2** by Ek Type (https://github.com/EkType/Baloo2), SIL Open Font License 1.1 (full text in
`src/assets/fonts/OFL-Baloo2.txt`). The two variable `woff2` subsets (latin and latin-ext, weights 400–800,
which together cover Czech) were taken from the npm package `@fontsource-variable/baloo-2` 5.x and are
self-hosted (no font CDN).

Look pass note: the new 3D pieces (fluffy fleece, vest, hat, lupins, daisies, staff rings) are procedural
geometry written in `src/game/render3d/models.ts`; no further third-party models or textures were added
(Poly Haven was not reachable from the build sandbox).

## Libraries

- three.js (MIT), including its GLTFLoader, SkeletonUtils and the meshoptimizer decoder (MIT) shipped with it.
