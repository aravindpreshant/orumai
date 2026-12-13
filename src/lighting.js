// Physical sky, image-based lighting, cascaded sun shadows and horizon-matched fog.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { CSM } from 'three/addons/csm/CSM.js';

// Keyframes along the slider: 0 = midday, 1 = sunset.
const STOPS = [
  { at: 0, elev: 56, azim: 88, sun: '#fff3e2', sunI: 5.2, env: 0.15, turbidity: 2.2, rayleigh: 1.1, mie: 0.004, exposure: 0.55 },
  { at: 0.55, elev: 32, azim: 92, sun: '#ffeacc', sunI: 5.0, env: 0.16, turbidity: 2.8, rayleigh: 1.4, mie: 0.005, exposure: 0.58 },
  { at: 0.85, elev: 11, azim: 95, sun: '#ffc590', sunI: 4.4, env: 0.22, turbidity: 3.2, rayleigh: 1.6, mie: 0.005, exposure: 0.8 },
  { at: 1, elev: 4.5, azim: 98, sun: '#ffa060', sunI: 3.6, env: 0.42, turbidity: 4, rayleigh: 1.9, mie: 0.006, exposure: 1.25 },
];

const lerp = (a, b, k) => a + (b - a) * k;

export function createLighting({ renderer, scene, camera }) {
  const makeSky = () => {
    const sky = new Sky();
    sky.scale.setScalar(9000);
    const u = sky.material.uniforms;
    u.mieDirectionalG.value = 0.8;
    u.cloudCoverage.value = 0.32;
    u.cloudDensity.value = 0.35;
    u.cloudScale.value = 0.00025;
    return sky;
  };
  const sky = makeSky();
  sky.frustumCulled = false;
  scene.add(sky);

  // A sky-only scene feeds the environment map and the fog colour.
  const envScene = new THREE.Scene();
  const envSky = makeSky();
  envScene.add(envSky);
  const pmrem = new THREE.PMREMGenerator(renderer);
  let envTarget = null;
  const cubeTarget = new THREE.WebGLCubeRenderTarget(16, { type: THREE.FloatType });
  const cubeCamera = new THREE.CubeCamera(1, 20000, cubeTarget);
  envScene.add(cubeCamera);
  const pixels = new Float32Array(16 * 2 * 4);

  const csm = new CSM({
    camera,
    parent: scene,
    cascades: 4,
    maxFar: 1800,
    mode: 'practical',
    shadowMapSize: 2048,
    shadowBias: -0.0002,
    lightMargin: 400,
    lightDirection: new THREE.Vector3(-1, -1, -1).normalize(),
  });
  csm.fade = true;
  csm.lights.forEach((light) => (light.shadow.normalBias = 0.08));

  const sunColor = new THREE.Color();
  const tmp = new THREE.Color();

  function horizonColor(out) {
    try {
      cubeCamera.update(renderer, envScene);
      // Average each horizontal face, then keep the two dimmest so the sun's glare
      // does not wash the haze out.
      const faces = [0, 1, 4, 5].map((face) => {
        renderer.readRenderTargetPixels(cubeTarget, 0, 7, 16, 2, pixels, face);
        const c = [0, 0, 0];
        for (let i = 0; i < pixels.length; i += 4) {
          c[0] += pixels[i];
          c[1] += pixels[i + 1];
          c[2] += pixels[i + 2];
        }
        return c.map((v) => v / (pixels.length / 4));
      });
      faces.sort((x, y) => x[0] + x[1] + x[2] - (y[0] + y[1] + y[2]));
      const [r, g, b] = [0, 1, 2].map((i) => (faces[0][i] + faces[1][i]) / 2);
      if (Number.isFinite(r)) out.setRGB(r, g, b, THREE.LinearSRGBColorSpace);
    } catch {
      out.set('#c9d7e2');
    }
  }

  // Applies a slider position (0..1) to sun, sky, environment, fog and exposure.
  function setTime(s) {
    let i = 0;
    while (i < STOPS.length - 2 && s > STOPS[i + 1].at) i++;
    const a = STOPS[i];
    const b = STOPS[i + 1];
    const k = Math.min(1, Math.max(0, (s - a.at) / (b.at - a.at)));
    const elev = THREE.MathUtils.degToRad(lerp(a.elev, b.elev, k));
    const azim = THREE.MathUtils.degToRad(lerp(a.azim, b.azim, k));
    const dir = new THREE.Vector3(Math.cos(elev) * Math.cos(azim), Math.sin(elev), Math.cos(elev) * Math.sin(azim));

    for (const target of [sky, envSky]) {
      const u = target.material.uniforms;
      u.sunPosition.value.copy(dir);
      u.turbidity.value = lerp(a.turbidity, b.turbidity, k);
      u.rayleigh.value = lerp(a.rayleigh, b.rayleigh, k);
      u.mieCoefficient.value = lerp(a.mie, b.mie, k);
    }
    envSky.material.uniforms.showSunDisc.value = 0;

    sunColor.set(a.sun).lerp(tmp.set(b.sun), k);
    csm.lightDirection.copy(dir).negate();
    csm.lights.forEach((light) => {
      light.color.copy(sunColor);
      light.intensity = lerp(a.sunI, b.sunI, k);
    });

    if (envTarget) envTarget.dispose();
    envTarget = pmrem.fromScene(envScene, 0, 1, 20000);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = lerp(a.env, b.env, k);

    horizonColor(scene.fog.color);
    renderer.toneMappingExposure = lerp(a.exposure, b.exposure, k);

    const minutes = Math.round((12 * 60 + s * 450) / 5) * 5;
    return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`;
  }

  function update(seconds) {
    sky.position.copy(camera.position);
    sky.material.uniforms.time.value = seconds;
    csm.update();
  }

  // Wires a material into the cascaded shadows, keeping any custom shader code it has.
  function setupMaterial(material) {
    const extend = material.userData.extendShader;
    csm.setupMaterial(material);
    const csmHook = material.onBeforeCompile;
    material.onBeforeCompile = (shader, r) => {
      csmHook.call(material, shader, r);
      if (extend) extend(shader);
    };
    material.customProgramCacheKey = () => (extend ? 'csm-terrain' : 'csm');
  }

  function releaseMaterial(material) {
    csm.shaders.delete(material);
  }

  return { setTime, update, setupMaterial, releaseMaterial };
}
