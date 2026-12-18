(function () {
  'use strict';

  const fragmentShader = `
    precision highp float;
    varying vec2 vUv;
    uniform sampler2D uScene;
    uniform sampler2D uDepth;
    uniform sampler2D uNoise;
    uniform mat4 uInverseProjection;
    uniform mat4 uCameraWorld;
    uniform vec3 uCameraPosition;
    uniform vec3 uColor;
    uniform float uTime;
    uniform float uAmount;
    uniform float uCenterY;
    uniform float uStretch;
    uniform float uCollection;
    uniform float uDensity;

    float noise3(vec3 p) {
      vec3 i = floor(p);
      vec3 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      vec2 uv = i.xy + vec2(37.0, 17.0) * i.z + f.xy;
      vec2 rg = texture2D(uNoise, (uv + 0.5) / 128.0).rg;
      return mix(rg.r, rg.g, f.z);
    }
    float fbm(vec3 p) {
      float n = 0.57 * noise3(p);
      p = p * 2.03 + vec3(7.1, 11.3, 3.7);
      n += 0.28 * noise3(p);
      p = p * 2.01 + vec3(3.4, 5.7, 9.2);
      return n + 0.15 * noise3(p);
    }
    float smin(float a, float b, float k) {
      float h = max(k - abs(a - b), 0.0) / k;
      return min(a, b) - h * h * k * 0.25;
    }
    float ellipsoid(vec3 p, vec3 center, vec3 radii) {
      return (length((p - center) / radii) - 1.0) * min(radii.x, min(radii.y, radii.z));
    }
    float densityAt(vec3 worldPosition) {
      float scale = max(0.015, uAmount);
      vec3 p = (worldPosition - vec3(0.0, uCenterY, 0.0)) / scale;
      p.y /= uStretch;
      float throat = 1.0 - smoothstep(1.75, 2.55, worldPosition.y);
      p.xz /= mix(1.0, 0.66, throat * min(1.0, uCollection * 3.0));
      float turn = uCollection * (2.5 + p.y * 0.65);
      p.xz = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xz;
      p.x += sin(uTime * 0.38 + p.y * 1.8) * 0.065;
      p.z += cos(uTime * 0.3 + p.y * 2.0) * 0.06;
      float d = ellipsoid(p, vec3(0.0, -0.06, 0.0), vec3(1.0, 0.87, 0.82));
      d = smin(d, ellipsoid(p, vec3(-0.78, -0.24, 0.1), vec3(0.72, 0.62, 0.66)), 0.27);
      d = smin(d, ellipsoid(p, vec3(0.75, -0.17, 0.02), vec3(0.73, 0.68, 0.69)), 0.28);
      d = smin(d, ellipsoid(p, vec3(-0.42, 0.61, -0.03), vec3(0.72, 0.69, 0.64)), 0.26);
      d = smin(d, ellipsoid(p, vec3(0.4, 0.57, 0.04), vec3(0.68, 0.62, 0.6)), 0.26);
      d = smin(d, ellipsoid(p, vec3(0.03, -0.89, 0.02), vec3(0.52, 0.6, 0.5)), 0.3);
      vec3 flow = vec3(uTime * 0.085, -uTime * 0.13, uTime * 0.035);
      float n = fbm(p * 3.6 + flow);
      d += (n - 0.5) * 0.48;
      float cloud = 1.0 - smoothstep(-0.12, 0.2, d);
      cloud *= 0.48 + 0.52 * fbm(p * 5.0 + flow * 1.4);
      cloud *= smoothstep(0.44, 0.54, worldPosition.y);
      return cloud;
    }
    vec3 worldPoint(float depth) {
      vec4 view = uInverseProjection * vec4(vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
      view /= view.w;
      return (uCameraWorld * view).xyz;
    }
    void main() {
      vec4 background = texture2D(uScene, vUv);
      vec3 result = background.rgb;
      if (uAmount > 0.003) {
        vec3 ro = uCameraPosition;
        vec3 rd = normalize(worldPoint(1.0) - ro);
        vec3 boundsMin = vec3(-2.15, 0.44, -1.85);
        vec3 boundsMax = vec3(2.15, 4.75, 1.85);
        vec3 safeDirection = sign(rd) * max(abs(rd), vec3(0.00001));
        vec3 a = (boundsMin - ro) / safeDirection;
        vec3 b = (boundsMax - ro) / safeDirection;
        vec3 lo = min(a, b);
        vec3 hi = max(a, b);
        float nearT = max(max(lo.x, lo.y), max(lo.z, 0.0));
        float farT = min(min(hi.x, hi.y), hi.z);
        float sceneDepth = texture2D(uDepth, vUv).x;
        if (sceneDepth < 0.99999) farT = min(farT, length(worldPoint(sceneDepth) - ro));
        if (farT > nearT) {
          float stepSize = (farT - nearT) / 56.0;
          float jitter = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
          float distanceT = nearT + stepSize * (0.3 + jitter * 0.4);
          vec4 sum = vec4(0.0);
          for (int i = 0; i < 56; i++) {
            vec3 p = ro + rd * distanceT;
            float d = densityAt(p);
            if (d > 0.015) {
              float lightDensity = densityAt(p + vec3(-0.18, 0.25, 0.1));
              float light = clamp(0.97 - lightDensity * 0.48 + (d - lightDensity) * 0.45 + (p.y - 3.0) * 0.05, 0.42, 1.12);
              vec3 color = uColor * light;
              float alpha = 1.0 - exp(-d * stepSize * uDensity * 2.15);
              sum.rgb += (1.0 - sum.a) * color * alpha;
              sum.a += (1.0 - sum.a) * alpha;
              if (sum.a > 0.985) break;
            }
            distanceT += stepSize;
          }
          result = background.rgb * (1.0 - sum.a) + sum.rgb;
        }
      }
      gl_FragColor = vec4(result, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `;

  function createMistPass(renderer, camera) {
    const T = window.THREE;
    const noiseData = new Uint8Array(128 * 128 * 4);
    let seed = 1438;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    const noiseValues = new Uint8Array(128 * 128);
    for (let i = 0; i < noiseValues.length; i++) noiseValues[i] = Math.floor(random() * 256);
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const offset = (y * 128 + x) * 4;
        noiseData[offset] = noiseValues[y * 128 + x];
        noiseData[offset + 1] = noiseValues[((y + 17) % 128) * 128 + (x + 37) % 128];
        noiseData[offset + 2] = 0;
        noiseData[offset + 3] = 255;
      }
    }
    const noise = new T.DataTexture(noiseData, 128, 128, T.RGBAFormat);
    noise.wrapS = noise.wrapT = T.RepeatWrapping;
    noise.minFilter = noise.magFilter = T.LinearFilter;
    noise.needsUpdate = true;

    // Scene depth stops the volume at the lid and walls instead of painting over them.
    const target = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
    target.depthTexture = new T.DepthTexture(1, 1, T.UnsignedIntType);
    const uniforms = {
      uScene: { value: target.texture },
      uDepth: { value: target.depthTexture },
      uNoise: { value: noise },
      uInverseProjection: { value: camera.projectionMatrixInverse },
      uCameraWorld: { value: camera.matrixWorld },
      uCameraPosition: { value: camera.position },
      uTime: { value: 0 },
      uAmount: { value: 0 },
      uCenterY: { value: 1.97 },
      uStretch: { value: 1 },
      uCollection: { value: 0 },
      uDensity: { value: 1 },
      uColor: { value: new T.Vector3(1.22, 1.25, 1.23) }
    };
    const material = new T.ShaderMaterial({
      uniforms,
      depthTest: false,
      depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader
    });
    const screen = new T.Scene();
    const screenCamera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material);
    quad.frustumCulled = false;
    screen.add(quad);

    return {
      uniforms,
      resize(width, height) {
        target.setSize(width, height);
      },
      render(scene, time, pose) {
        uniforms.uTime.value = time;
        uniforms.uAmount.value = pose.scale;
        uniforms.uCenterY.value = pose.centerY;
        uniforms.uStretch.value = pose.stretch;
        uniforms.uCollection.value = pose.collection;
        renderer.setRenderTarget(target);
        renderer.render(scene, camera);
        renderer.setRenderTarget(null);
        renderer.render(screen, screenCamera);
      }
    };
  }

  window.createMistPass = createMistPass;
})();
