(function () {
  'use strict';

  function createBoxScene(container, timeline, onFrame, onFailure) {
    const T = window.THREE;
    if (!T) throw new Error('Three.js 未能加载，请保持 vendor 文件夹与 HTML 在同一个目录。');
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const renderer = new T.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.outputColorSpace = T.SRGBColorSpace;
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-label', '可拖动旋转的三维雾气收纳盒');
    renderer.domElement.setAttribute('role', 'img');
    renderer.domElement.addEventListener('webglcontextlost', (event) => {
      event.preventDefault();
      renderer.setAnimationLoop(null);
      onFailure(new Error('图形上下文已中断，请重新加载页面。'));
    });
    container.appendChild(renderer.domElement);

    const scene = new T.Scene();
    scene.background = new T.Color('#dfe5e1');
    const camera = new T.PerspectiveCamera(35, 1, 0.1, 100);
    const targetPoint = new T.Vector3(0, 2.1, 0);
    const orbit = { yaw: 0.52, pitch: 0.34, zoom: 1, auto: false };
    const goal = { yaw: orbit.yaw, pitch: orbit.pitch, zoom: 1 };

    function roundedShape(width, height, radius, path = new T.Shape()) {
      const x = -width / 2;
      const y = -height / 2;
      path.moveTo(x + radius, y);
      path.lineTo(x + width - radius, y);
      path.quadraticCurveTo(x + width, y, x + width, y + radius);
      path.lineTo(x + width, y + height - radius);
      path.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
      path.lineTo(x + radius, y + height);
      path.quadraticCurveTo(x, y + height, x, y + height - radius);
      path.lineTo(x, y + radius);
      path.quadraticCurveTo(x, y, x + radius, y);
      return path;
    }
    function roundedBox(width, height, depth, radius) {
      const geometry = new T.ExtrudeGeometry(roundedShape(width - radius * 2, height - radius * 2, radius), {
        depth: Math.max(0.001, depth - radius * 2), bevelEnabled: true,
        bevelSegments: 3, steps: 1, bevelSize: radius, bevelThickness: radius, curveSegments: 5
      });
      geometry.center();
      return geometry;
    }
    function ringGeometry(width, depth, thickness, height, radius) {
      const shape = roundedShape(width, depth, radius);
      shape.holes.push(roundedShape(width - thickness * 2, depth - thickness * 2, Math.max(0.02, radius - thickness * 0.5), new T.Path()));
      const geometry = new T.ExtrudeGeometry(shape, {
        depth: height, bevelEnabled: true, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 8
      });
      geometry.rotateX(-Math.PI / 2);
      return geometry;
    }
    function mesh(geometry, material, parent, position) {
      const object = new T.Mesh(geometry, material);
      if (position) object.position.set(...position);
      object.castShadow = true;
      object.receiveShadow = true;
      parent.add(object);
      return object;
    }
    function canvasTexture(width, height, paint) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      paint(canvas.getContext('2d'), width, height);
      const texture = new T.CanvasTexture(canvas);
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
      return texture;
    }

    const environment = canvasTexture(1024, 512, (ctx, w, h) => {
      ctx.fillStyle = '#929e96';
      ctx.fillRect(0, 0, w, h);
      const sky = ctx.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#e6ebe5');
      sky.addColorStop(0.48, '#9ba89f');
      sky.addColorStop(0.52, '#3d4a43');
      sky.addColorStop(1, '#87928b');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(80, 45, 185, 220);
      ctx.fillRect(660, 70, 75, 270);
      ctx.fillStyle = '#d9e2d7';
      ctx.fillRect(425, 90, 100, 110);
    });
    environment.mapping = T.EquirectangularReflectionMapping;
    const pmrem = new T.PMREMGenerator(renderer);
    const envTarget = pmrem.fromEquirectangular(environment);
    scene.environment = envTarget.texture;
    environment.dispose();
    pmrem.dispose();

    const brushedTexture = canvasTexture(256, 256, (ctx, w, h) => {
      ctx.fillStyle = '#afb4ae';
      ctx.fillRect(0, 0, w, h);
      let seed = 19;
      for (let y = 0; y < h; y++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        const value = 153 + Math.floor((seed / 4294967296) * 53);
        ctx.fillStyle = `rgb(${value},${value},${value})`;
        ctx.fillRect(0, y, w, 1);
      }
    });
    brushedTexture.colorSpace = T.NoColorSpace;
    brushedTexture.wrapS = brushedTexture.wrapT = T.RepeatWrapping;
    brushedTexture.repeat.set(2, 5);
    const shell = new T.MeshStandardMaterial({ color: '#8d9790', metalness: 0.92, roughness: 0.36, roughnessMap: brushedTexture, envMapIntensity: 1.15 });
    const silver = new T.MeshStandardMaterial({ color: '#b8c0b9', metalness: 0.86, roughness: 0.31, roughnessMap: brushedTexture, envMapIntensity: 1.1 });
    const edgeMetal = new T.MeshStandardMaterial({ color: '#cbd2c9', metalness: 0.95, roughness: 0.22 });
    const darkMetal = new T.MeshStandardMaterial({ color: '#263e34', metalness: 0.6, roughness: 0.43 });
    const interior = new T.MeshStandardMaterial({ color: '#273e34', metalness: 0.3, roughness: 0.8 });
    const rubber = new T.MeshStandardMaterial({ color: '#35473c', roughness: 0.9 });

    scene.add(new T.HemisphereLight('#f8fff7', '#8e9d90', 2.4));
    const keyLight = new T.DirectionalLight('#fffdf1', 4.1);
    keyLight.position.set(-3.5, 9, 5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(2048, 2048);
    keyLight.shadow.camera.left = -6;
    keyLight.shadow.camera.right = 6;
    keyLight.shadow.camera.top = 7;
    keyLight.shadow.camera.bottom = -6;
    keyLight.shadow.normalBias = 0.035;
    keyLight.shadow.bias = -0.0001;
    keyLight.shadow.radius = 4;
    scene.add(keyLight);
    const fill = new T.DirectionalLight('#d3efdf', 1.5);
    fill.position.set(5, 3, -4);
    scene.add(fill);

    const ground = new T.Mesh(new T.PlaneGeometry(200, 200), new T.ShadowMaterial({ color: '#45604d', opacity: 0.15 }));
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);
    const shadow = canvasTexture(128, 128, (ctx, w, h) => {
      const gradient = ctx.createRadialGradient(w / 2, h / 2, 5, w / 2, h / 2, 64);
      gradient.addColorStop(0, 'rgba(43,64,48,0.3)');
      gradient.addColorStop(0.45, 'rgba(43,64,48,0.18)');
      gradient.addColorStop(1, 'rgba(43,64,48,0)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, w, h);
    });
    const contact = new T.Mesh(new T.PlaneGeometry(5.8, 4.6), new T.MeshBasicMaterial({ map: shadow, transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.018;
    scene.add(contact);

    const box = new T.Group();
    scene.add(box);
    for (const x of [-1.22, 1.22]) {
      for (const z of [-0.87, 0.87]) mesh(roundedBox(0.35, 0.15, 0.35, 0.04), rubber, box, [x, 0.15, z]);
    }
    mesh(roundedBox(3.2, 0.23, 2.4, 0.07), shell, box, [0, 0.32, 0]);
    mesh(ringGeometry(3.2, 2.4, 0.17, 1.42, 0.15), shell, box, [0, 0.45, 0]);
    mesh(roundedBox(2.88, 0.13, 2.08, 0.055), interior, box, [0, 0.47, 0]);
    mesh(ringGeometry(3.19, 2.39, 0.13, 0.055, 0.15), edgeMetal, box, [0, 1.88, 0]);
    mesh(ringGeometry(2.95, 2.15, 0.045, 0.04, 0.1), darkMetal, box, [0, 1.84, 0]);

    const lid = new T.Group();
    lid.position.set(0, 1.96, -1.2);
    box.add(lid);
    mesh(roundedBox(3.28, 0.2, 2.48, 0.065), edgeMetal, lid, [0, 0.025, 1.2]);
    mesh(roundedBox(3.12, 0.045, 2.32, 0.02), silver, lid, [0, 0.135, 1.2]);
    mesh(roundedBox(2.94, 0.055, 2.13, 0.025), darkMetal, lid, [0, -0.1, 1.2]);
    mesh(roundedBox(2.73, 0.022, 1.92, 0.01), shell, lid, [0, -0.137, 1.2]);
    for (const x of [-1.08, 1.08]) {
      const hinge = mesh(new T.CylinderGeometry(0.095, 0.095, 0.44, 20), edgeMetal, box, [x, 1.9, -1.22]);
      hinge.rotation.z = Math.PI / 2;
    }
    const lidLabel = canvasTexture(512, 512, (ctx, w, h) => {
      ctx.textAlign = 'center';
      ctx.fillStyle = '#4e6554';
      ctx.font = '300 118px Segoe UI, sans-serif';
      ctx.fillText('M', w / 2, 254);
      ctx.font = '18px Segoe UI, sans-serif';
      ctx.fillText('M I S T   A R C H I V E', w / 2, 305);
      ctx.strokeStyle = '#718775';
      ctx.lineWidth = 1;
      ctx.strokeRect(138, 124, 236, 236);
    });
    const label = new T.Mesh(new T.PlaneGeometry(1.15, 1.15), new T.MeshBasicMaterial({ map: lidLabel, transparent: true, depthWrite: false, opacity: 0.75, toneMapped: false }));
    label.rotation.x = -Math.PI / 2;
    label.position.set(0, 0.16, 1.2);
    lid.add(label);

    const frontLabel = canvasTexture(512, 192, (ctx) => {
      ctx.fillStyle = '#3b5142';
      ctx.font = '500 49px Segoe UI, sans-serif';
      ctx.fillText('MIST', 16, 70);
      ctx.font = '20px Segoe UI, sans-serif';
      ctx.fillText('ARCHIVE  /  001', 18, 113);
      ctx.fillStyle = '#8b9e8d';
      ctx.fillRect(18, 144, 150, 2);
    });
    const plate = mesh(roundedBox(0.93, 0.4, 0.018, 0.006), silver, box, [-0.82, 1.03, 1.228]);
    plate.castShadow = false;
    const printedLabel = new T.Mesh(new T.PlaneGeometry(0.85, 0.32), new T.MeshBasicMaterial({ map: frontLabel, transparent: true, depthWrite: false, toneMapped: false }));
    printedLabel.position.set(-0.82, 1.03, 1.241);
    box.add(printedLabel);
    mesh(roundedBox(0.35, 0.23, 0.07, 0.025), darkMetal, box, [0, 1.81, 1.25]);
    mesh(roundedBox(0.26, 0.12, 0.025, 0.012), edgeMetal, box, [0, 1.84, 1.294]);
    const ledMaterial = new T.MeshStandardMaterial({ color: '#97c8ad', emissive: '#6dc79e', emissiveIntensity: 0.25, roughness: 0.5 });
    const led = mesh(new T.SphereGeometry(0.025, 12, 8), ledMaterial, box, [1.16, 1.19, 1.226]);
    led.scale.z = 0.35;
    const innerLight = new T.PointLight('#a5f2d1', 0, 4, 2);
    innerLight.position.set(0, 1.5, 0);
    box.add(innerLight);
    for (const x of [-1.39, 1.39]) {
      for (const y of [0.66, 1.63]) {
        const screw = mesh(new T.CylinderGeometry(0.027, 0.027, 0.018, 12), darkMetal, box, [x, y, 1.22]);
        screw.rotation.x = Math.PI / 2;
      }
    }
    for (let i = 0; i < 4; i++) mesh(roundedBox(0.018, 0.018, 0.36, 0.005), darkMetal, box, [1.618, 0.78 + i * 0.09, -0.22]);
    const mist = window.createMistPass(renderer, camera);

    let viewportWidth = 1;
    let viewportHeight = 1;
    let baseDistance = 12;
    function resize() {
      viewportWidth = container.clientWidth;
      viewportHeight = container.clientHeight;
      if (!viewportWidth || !viewportHeight) return;
      renderer.setSize(viewportWidth, viewportHeight);
      camera.aspect = viewportWidth / viewportHeight;
      camera.updateProjectionMatrix();
      baseDistance = viewportHeight < 420 ? 24 : viewportHeight < 600 ? 19 : Math.max(viewportWidth < 600 ? 19.5 : 14, 8.9 / camera.aspect);
      targetPoint.y = viewportHeight < 600 ? 1.35 : viewportWidth < 600 ? 2.2 : 1.45;
      const size = renderer.getDrawingBufferSize(new T.Vector2());
      mist.resize(size.x, size.y);
    }
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    resize();

    const pointers = new Map();
    let lastPinch = 0;
    const clamp = T.MathUtils.clamp;
    container.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      container.setPointerCapture(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      lastPinch = 0;
    });
    container.addEventListener('pointermove', (event) => {
      const previous = pointers.get(event.pointerId);
      if (!previous) return;
      if (pointers.size === 1) {
        goal.yaw -= (event.clientX - previous.x) * 0.006;
        goal.pitch = clamp(goal.pitch + (event.clientY - previous.y) * 0.004, 0.12, 0.72);
      }
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const distance = Math.hypot(a.x - b.x, a.y - b.y);
        if (lastPinch) goal.zoom = clamp(goal.zoom * lastPinch / distance, 0.78, 1.45);
        lastPinch = distance;
      }
    });
    const endPointer = (event) => { pointers.delete(event.pointerId); lastPinch = 0; };
    container.addEventListener('pointerup', endPointer);
    container.addEventListener('pointercancel', endPointer);
    container.addEventListener('lostpointercapture', endPointer);
    container.addEventListener('wheel', (event) => {
      event.preventDefault();
      goal.zoom = clamp(goal.zoom + event.deltaY * 0.0006, 0.78, 1.45);
    }, { passive: false });

    let previousTime;
    let time = 0;
    let failed = false;
    document.addEventListener('visibilitychange', () => { previousTime = undefined; });
    renderer.setAnimationLoop((milliseconds) => {
      if (failed) return;
      const delta = previousTime === undefined ? 0 : Math.max(0, (milliseconds - previousTime) / 1000);
      previousTime = milliseconds;
      if (document.hidden) return;
      time += delta;
      timeline.update(delta);
      const snapshot = timeline.snapshot();
      if (orbit.auto && pointers.size === 0 && !reducedMotion) goal.yaw += delta * 0.12;
      const follow = 1 - Math.exp(-delta * 10);
      orbit.yaw = T.MathUtils.lerp(orbit.yaw, goal.yaw, follow);
      orbit.pitch = T.MathUtils.lerp(orbit.pitch, goal.pitch, follow);
      orbit.zoom = T.MathUtils.lerp(orbit.zoom, goal.zoom, follow);
      const distance = baseDistance * orbit.zoom;
      camera.position.set(Math.sin(orbit.yaw) * Math.cos(orbit.pitch) * distance, targetPoint.y + Math.sin(orbit.pitch) * distance, Math.cos(orbit.yaw) * Math.cos(orbit.pitch) * distance);
      camera.lookAt(targetPoint);
      camera.updateMatrixWorld();
      lid.rotation.x = -snapshot.lid * 1.91;
      ledMaterial.emissiveIntensity = 0.25 + snapshot.lid * 1.1;
      innerLight.intensity = snapshot.lid * 3.5;
      try {
        mist.render(scene, reducedMotion ? 0 : time, timeline.mistPose());
        onFrame(snapshot);
      } catch (error) {
        failed = true;
        renderer.setAnimationLoop(null);
        onFailure(error);
      }
    });
    return {
      resetView() {
        goal.yaw = 0.52;
        goal.pitch = 0.34;
        goal.zoom = 1;
      },
      setDensity(value) { mist.uniforms.uDensity.value = value; },
      setColor(color) {
        const colors = { white: [1.22, 1.25, 1.23], mint: [0.87, 1.34, 1.12], blue: [0.88, 1.16, 1.48] };
        mist.uniforms.uColor.value.set(...colors[color]);
      },
      setAutoRotate(value) { orbit.auto = value; }
    };
  }

  window.createBoxScene = createBoxScene;
})();
