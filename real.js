/* Shared realism layer for the AlgoraX demos.
   - Image-based light from a real sky (Poly Haven HDRIs, CC0) for reflections and soft fill.
   - Ground-truth ambient occlusion (GTAO) on desktop for contact shadows where objects meet.
   - Falls back silently to the plain renderer if anything fails, so the page always works. */
import * as T from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const SKY = n => `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/1k/${n}_1k.hdr`;

export function realism(renderer, scene, camera, { sky = 'kloofendal_48d_partly_cloudy_puresky', env = .8, rot = 0, ao = true, aoRadius = .6, aoStrength = 1 } = {}) {
  const pm = new T.PMREMGenerator(renderer);
  new HDRLoader().load(SKY(sky), hdr => {
    hdr.mapping = T.EquirectangularReflectionMapping;
    scene.environment = pm.fromEquirectangular(hdr).texture; scene.environmentIntensity = env;
    if (rot) scene.environmentRotation = new T.Euler(0, rot, 0);
    hdr.dispose(); pm.dispose();
  }, undefined, () => {});
  const phone = Math.min(innerWidth, innerHeight) < 700 || matchMedia('(pointer:coarse)').matches;
  if (!ao || phone) return { render: () => renderer.render(scene, camera), size() {} };
  let composer, gtao;
  try {
    composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
    gtao.updateGtaoMaterial({ radius: aoRadius, distanceExponent: 1.5, thickness: 1.5, scale: aoStrength, samples: 12 });
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    composer.addPass(gtao); composer.addPass(new OutputPass());
  } catch { return { render: () => renderer.render(scene, camera), size() {} }; }
  const size = () => { composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight); };
  size(); addEventListener('resize', size);
  return { render: () => composer.render(), size };
}

/* Real scanned/modelled props from Poly Haven (CC0), loaded at runtime. The .gltf asks for files by relative name;
   the files API tells us where each one actually lives, so the loader is pointed there. Resolves to a Group scaled so
   its largest side equals `size` metres, sitting on y = 0 and centred on x/z. */
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
const cache = new Map();
export function phModel(name, size = 1) {
  if (!cache.has(name)) cache.set(name, (async () => {
    const f = await (await fetch(`https://api.polyhaven.com/files/${name}`)).json(), g = f.gltf['1k'].gltf, map = {};
    for (const [rel, v] of Object.entries(g.include)) map[rel] = v.url;
    const mgr = new T.LoadingManager(); mgr.setURLModifier(u => { for (const rel in map) if (u.endsWith(rel)) return map[rel]; return u; });
    const gltf = await new GLTFLoader(mgr).loadAsync(g.url);
    gltf.scene.traverse(m => { if (m.isMesh) { m.castShadow = m.receiveShadow = true; } });
    return gltf.scene;
  })());
  return cache.get(name).then(src => {
    const o = src.clone(true), box = new T.Box3().setFromObject(o), s = new T.Vector3(); box.getSize(s);
    const k = size / Math.max(s.x, s.y, s.z); o.scale.setScalar(k); const c = new T.Vector3(); box.getCenter(c);
    o.position.set(-c.x * k, -box.min.y * k, -c.z * k); const wrap = new T.Group(); wrap.add(o); wrap.userData.dims = s.multiplyScalar(k); return wrap;
  });
}
