// (78차) 딜러 뒤 어둠 속의 아주 희미한 분위기: 위에서 비스듬히 떨어지는 빛줄기 하나 + 천천히 떠도는 연기.
// 모두 "더하기" 섞기(additive)라 검은 곳은 그대로 검고, 빛이 지나는 자리만 아주 살짝 밝아진다
// (반투명 흰 면을 덮으면 검은 배경 전체가 뿌옇게 보이므로 그 방식은 쓰지 않음 — 42차 메모).
// 딜러보다 뒤(z < -1.25)에 있어서 딜러 얼굴·손이 앞을 가린다.
import * as THREE from 'three';

const SHAFT_VS = /* glsl */ `
varying float vH;
varying vec3 vN;
varying vec3 vV;
void main() {
  vH = uv.y;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const SHAFT_FS = /* glsl */ `
uniform vec3 uColor;
uniform float uStrength;
uniform float uTime;
varying float vH;
varying vec3 vN;
varying vec3 vV;
void main() {
  // 가장자리(옆으로 보이는 면)는 흐리게, 가운데는 진하게 → 부드러운 빛기둥
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 4.0);
  // 위(광원)에서 아래로 갈수록 옅어지고, 맨 위 끝도 살짝 흐리게
  float h = smoothstep(0.0, 0.85, vH) * (1.0 - smoothstep(0.78, 1.0, vH));
  // 먼지 낀 공기처럼 천천히 일렁임
  float wob = 0.85 + 0.15 * sin(vH * 9.0 + uTime * 0.6) * sin(vH * 4.0 - uTime * 0.37);
  gl_FragColor = vec4(uColor * edge * h * wob * uStrength, 1.0);
}`;

function smokeTexture() {
  const S = 128;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  // 같은 결과가 나오는 난수
  let seed = 12345;
  const R = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  // 흐린 덩어리 여러 개를 겹쳐 뭉게뭉게한 연기 한 점
  for (let i = 0; i < 26; i++) {
    const a = R() * Math.PI * 2;
    const d = R() * S * 0.22;
    const x = S / 2 + Math.cos(a) * d;
    const y = S / 2 + Math.sin(a) * d;
    const r = S * (0.12 + R() * 0.2);
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.1 + R() * 0.12})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, S, S);
  }
  // 바깥은 완전히 0 (네모 테두리가 보이지 않게)
  c.globalCompositeOperation = 'destination-in';
  const m = c.createRadialGradient(S / 2, S / 2, S * 0.2, S / 2, S / 2, S / 2);
  m.addColorStop(0, 'rgba(0,0,0,1)');
  m.addColorStop(1, 'rgba(0,0,0,0)');
  c.fillStyle = m;
  c.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function makeHaze() {
  const group = new THREE.Group();
  group.name = 'haze';

  // 빛줄기: 천장 쪽(내 기준 오른쪽 위)에서 딜러 뒤 바닥 쪽으로 비스듬히. 위가 좁고 아래가 넓은 원뿔
  const len = 2.3;
  const geo = new THREE.CylinderGeometry(0.06, 0.42, len, 28, 1, true);
  geo.translate(0, -len / 2, 0); // 맨 위(광원)가 원점
  const shaftMat = new THREE.ShaderMaterial({
    vertexShader: SHAFT_VS,
    fragmentShader: SHAFT_FS,
    uniforms: { uColor: { value: new THREE.Color(0xff7a52) }, uStrength: { value: 0.05 }, uTime: { value: 0 } },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide, // 앞면만 (안쪽 면까지 더하면 가장자리에 줄이 생김)
  });
  const shaft = new THREE.Mesh(geo, shaftMat);
  shaft.position.set(0.5, 2.25, -1.62);
  shaft.rotation.set(0.12, 0, 0.42); // 아래로 갈수록 내 기준 왼쪽·조금 앞으로
  shaft.renderOrder = 2;
  shaft.frustumCulled = false;
  shaft.userData.noBake = true;
  group.add(shaft);

  // 연기: 큰 흐린 점 여러 개가 천천히 위로 떠오르며 돈다 (빛줄기 근처는 조금 더 밝게)
  const tex = smokeTexture();
  const puffs = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({ map: tex, color: 0x6e4a3c, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 });
    const sp = new THREE.Sprite(mat);
    sp.renderOrder = 2;
    sp.userData.noBake = true;
    const p = {
      sp,
      x: -0.9 + (i / 8) * 1.8 + Math.sin(i * 7.1) * 0.15,
      z: -1.32 - ((i * 0.37) % 1) * 0.36,
      y0: 0.75 + ((i * 0.53) % 1) * 1.2,
      size: 0.55 + ((i * 0.71) % 1) * 0.5,
      speed: 0.018 + ((i * 0.29) % 1) * 0.014,
      phase: i * 1.7,
      spin: (i % 2 ? 1 : -1) * (0.03 + ((i * 0.41) % 1) * 0.04),
    };
    puffs.push(p);
    group.add(sp);
  }
  const SPAN = 1.5; // 이만큼 떠오르면 아래에서 다시

  // 빛줄기와 가까운 정도 (빛줄기 축과의 거리)
  const axisA = new THREE.Vector3();
  const axisD = new THREE.Vector3(0, -1, 0).applyEuler(shaft.rotation);
  axisA.copy(shaft.position);
  const tmp = new THREE.Vector3();
  const nearShaft = (pos) => {
    tmp.copy(pos).sub(axisA);
    const along = tmp.dot(axisD);
    tmp.addScaledVector(axisD, -along);
    const radius = 0.06 + (0.36 * Math.max(0, along)) / len;
    return Math.exp(-Math.pow(tmp.length() / (radius + 0.25), 2));
  };

  function update(t) {
    shaftMat.uniforms.uTime.value = t;
    // 아주 느린 숨쉬기 (멀리 있는 등이 미세하게 흔들리는 느낌)
    shaftMat.uniforms.uStrength.value = 0.05 * (0.88 + 0.12 * Math.sin(t * 0.21) * Math.sin(t * 0.13 + 1));
    for (const p of puffs) {
      const k = ((t * p.speed + p.phase * 0.11) % 1 + 1) % 1; // 0 → 1 떠오르는 동안
      const y = p.y0 + k * SPAN - 0.3;
      p.sp.position.set(p.x + Math.sin(t * 0.07 + p.phase) * 0.12, y, p.z + Math.sin(t * 0.05 + p.phase * 2) * 0.05);
      const s = p.size * (0.8 + k * 0.5);
      p.sp.scale.set(s, s, 1);
      p.sp.material.rotation = p.phase + t * p.spin;
      // 처음·끝은 서서히 나타나고 사라짐, 빛줄기 가까이는 더 보임
      const fade = Math.sin(k * Math.PI);
      p.sp.material.opacity = fade * (0.1 + 0.32 * nearShaft(p.sp.position));
    }
  }
  update(0);
  return { group, update };
}
