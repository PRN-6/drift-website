import * as THREE from "three";

/**
 * Procedural HDR Automotive Studio Cyclorama Environment for crisp car paint clearcoat reflections,
 * horizon contrast lines, and glowing overhead softbox light banks.
 */
export function createStudioEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose: () => void }> = [];

  const domeGeo = new THREE.SphereGeometry(60, 48, 24);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vec3 d = normalize(vPos);

        // Clean dark horizon blocker creates razor-sharp metallic & window reflections on car flanks
        float horizonBand = 1.0 - smoothstep(0.0, 0.24, abs(d.y - 0.02));
        vec3 baseSky = mix(vec3(0.38, 0.44, 0.54), vec3(0.84, 0.88, 0.94), smoothstep(0.05, 0.72, d.y));
        vec3 floorBounce = vec3(0.60, 0.64, 0.70);
        vec3 col = d.y >= 0.0 ? baseSky : floorBounce;
        col = mix(col, vec3(0.03, 0.04, 0.06), horizonBand * 0.88);

        // Smooth studio cove glow behind primary sun key azimuth
        float keyGlow = pow(max(0.0, dot(d, normalize(vec3(0.55, 0.48, 0.42)))), 14.0);
        col += vec3(1.15, 1.08, 0.96) * keyGlow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  // Discrete HDR softbox strips & negative-fill blockers (car commercial showroom lighting)
  const panelGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(panelGeo);

  const panels: Array<{
    pos: [number, number, number];
    look: [number, number, number];
    scale: [number, number, number];
    color: [number, number, number];
  }> = [
    { pos: [0, 26, 0], look: [0, 0, 0], scale: [46, 5.2, 1], color: [3.6, 3.55, 3.45] },
    { pos: [11, 24, 9], look: [0, 0, 0], scale: [34, 3.0, 1], color: [2.9, 3.2, 3.7] },
    { pos: [-12, 24, -8], look: [0, 0, 0], scale: [34, 3.0, 1], color: [3.3, 3.0, 2.7] },
    { pos: [28, 7.5, 4], look: [0, 2, 0], scale: [38, 2.2, 1], color: [2.8, 2.6, 2.4] },
    { pos: [-28, 8.0, -4], look: [0, 2, 0], scale: [38, 2.0, 1], color: [2.1, 2.6, 3.4] },
    { pos: [0, 6.5, 30], look: [0, 2, 0], scale: [36, 9, 1], color: [0.02, 0.025, 0.035] },
    { pos: [0, 6.5, -30], look: [0, 2, 0], scale: [36, 9, 1], color: [0.02, 0.025, 0.035] },
  ];

  for (const p of panels) {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(p.color[0], p.color[1], p.color[2]),
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const mesh = new THREE.Mesh(panelGeo, mat);
    mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
    mesh.scale.set(p.scale[0], p.scale[1], p.scale[2]);
    mesh.lookAt(p.look[0], p.look[1], p.look[2]);
    envScene.add(mesh);
    disposables.push(mat);
  }

  const envRT = pmrem.fromScene(envScene, 0.025);
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return envRT.texture;
}
