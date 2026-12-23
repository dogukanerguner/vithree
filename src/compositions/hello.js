// En küçük örnek: Stage yok, post-process yok — yalnızca three.js ve kare numarası.
import * as THREE from 'three';
import { defineComposition, interpolate, spring, Easing } from 'vithree';

export default defineComposition({
  id: 'hello',
  width: 1280,
  height: 720,
  fps: 30,
  durationInFrames: 90,

  setup({ renderer, width, height, fps }) {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#0b0d1a');
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.1, 100);
    camera.position.set(0, 0, 6);

    const cube = new THREE.Mesh(new THREE.BoxGeometry(2, 2, 2), new THREE.MeshStandardMaterial({ color: '#5fd4ff', roughness: 0.3, metalness: 0.4 }));
    scene.add(cube, new THREE.HemisphereLight('#ffffff', '#221133', 1.2));
    const key = new THREE.DirectionalLight('#ff5fa2', 4);
    key.position.set(3, 4, 5);
    scene.add(key);

    return {
      // Durum tutma, zaman okuma, Math.random yok: her şey `frame`den türetilir.
      render({ frame }) {
        cube.scale.setScalar(spring({ frame, fps, stiffness: 120, damping: 9 }));
        cube.rotation.y = interpolate(frame, [0, 90], [0, Math.PI * 2], { easing: Easing.inOutCubic });
        cube.rotation.x = frame * 0.02;
        renderer.render(scene, camera);
      },
    };
  },
});
