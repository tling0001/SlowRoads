// Independent Babylon.js prototype; does not replace the Three.js game renderer.
(() => {
  const status = document.getElementById('status');
  try {
    const B = window.BABYLON, canvas = document.getElementById('scene');
    if (!B) throw new Error('Babylon.js could not be loaded');
    const engine = new B.Engine(canvas, true);
    const scene = new B.Scene(engine);
    scene.clearColor = new B.Color4(0.55, 0.75, 0.85, 1);
    const camera = new B.FreeCamera('camera', new B.Vector3(0, 7, 15), scene);
    camera.setTarget(new B.Vector3(0, 0, -15));
    const light = new B.HemisphericLight('daylight', new B.Vector3(0, 1, 0), scene);
    light.intensity = 0.9;
    function material(name, r, g, b) {
      const m = new B.StandardMaterial(name, scene);
      m.diffuseColor = new B.Color3(r, g, b);
      return m;
    }
    const grass = material('grass', .23, .42, .25);
    const asphalt = material('asphalt', .16, .18, .20);
    const paint = material('paint', .95, .87, .65);
    const carMat = material('car', .12, .52, .83);
    const treeMat = material('trees', .12, .32, .19);
    const ground = B.MeshBuilder.CreateGround('ground', {width: 160, height: 600}, scene);
    ground.material = grass;
    const road = B.MeshBuilder.CreateGround('road', {width: 9, height: 600}, scene);
    road.position.y = .025; road.material = asphalt;
    const markers = [];
    for (let i = 0; i < 50; i++) {
      const line = B.MeshBuilder.CreateBox('lane', {width: .12, height: .015, depth: 4}, scene);
      line.material = paint; line.position.y = .05; line.position.z = -290 + i * 12;
      markers.push(line);
      for (const side of [-1, 1]) {
        const tree = B.MeshBuilder.CreateSphere('tree', {diameter: 4, segments: 4}, scene);
        tree.material = treeMat;
        tree.position.set(side * (12 + (i * 17 % 27)), 2, -290 + i * 12);
      }
    }
    const car = B.MeshBuilder.CreateBox('car', {width: 1.8, height: 1.1, depth: 3.8}, scene);
    car.material = carMat; car.position.y = .7;
    const keys = new Set();
    addEventListener('keydown', e => keys.add(e.key.toLowerCase()));
    addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => keys.clear());
    let speed = 0, distance = 0;
    engine.runRenderLoop(() => {
      const dt = Math.min(engine.getDeltaTime() / 1000, .05);
      speed = Math.max(-5, Math.min(28, speed + ((keys.has('w') ? 12 : 0) - (keys.has('s') ? 18 : 0) - speed * .7) * dt));
      car.position.x = Math.max(-4, Math.min(4, car.position.x + ((keys.has('d') ? 1 : 0) - (keys.has('a') ? 1 : 0)) * Math.abs(speed) * dt * .25));
      distance += speed * dt;
      const shift = Math.floor((distance + 300) / 600) * 600;
      road.position.z = ground.position.z = distance - shift;
      for (const m of markers) {
        const z = m.position.z + shift;
        if (z < distance - 290) m.position.z += 600;
        else if (z > distance + 310) m.position.z -= 600;
      }
      car.position.z = distance;
      camera.position.set(car.position.x * .6, 7, distance + 15);
      camera.setTarget(new B.Vector3(car.position.x, 0, distance - 15));
      scene.render();
    });
    addEventListener('resize', () => engine.resize());
    status.textContent = 'Babylon.js ' + B.Engine.Version + ' · experimental WebGL';
  } catch (error) { status.textContent = 'Renderer failed: ' + error.message; }
})();