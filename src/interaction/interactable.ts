import * as THREE from 'three';
import type { ModelLibrary } from '../assets/modelLoader';
import type { BoxPlatform, CylinderCollider, DialogueMessage, InteractableKind } from '../types';
import { getTerrainHeight } from '../world/terrain';

export interface WorldInteractable {
  id: string;
  kind: InteractableKind;
  name: string;
  x: number;
  y: number;
  z: number;
  interactRadius: number;
  activated: boolean;
  root: THREE.Group;
  getPrompt: (litCount: number, totalLanterns: number) => string;
  trigger: (litCount: number, totalLanterns: number) => {
    newlyLitLantern: boolean;
    dialogue: DialogueMessage;
  };
  updateVisual: (dt: number, elapsed: number, litCount: number, totalLanterns: number, isFocused: boolean) => void;
  reset: () => void;
}

interface LanternSpec {
  id: string;
  name: string;
  x: number;
  z: number;
  platformId?: string;
  litMessage: string;
}

const LANTERN_SPECS: LanternSpec[] = [
  {
    id: 'lantern_moss',
    name: 'Batı Yosun Feneri',
    x: -7.4,
    z: 1.4,
    litMessage: 'Yosun Feneri sıcak bir kehribar ışığıyla uyandı. Batı patikasındaki sis aralanıyor.',
  },
  {
    id: 'lantern_ridge',
    name: 'Kaya Üstü Feneri',
    x: 10.6,
    z: -5.6,
    platformId: 'platform_east_lantern_ledge',
    litMessage: 'Kaya Üstü Feneri parladı! Ateşböcekleri yüksek kayanın etrafında dans etmeye başladı.',
  },
  {
    id: 'lantern_roots',
    name: 'Eski Kök Feneri',
    x: -5.6,
    z: -11.4,
    litMessage: 'Eski Kök Feneri tutuştu. Kuzey açıklıktaki karanlık gölgeler geri çekiliyor.',
  },
];

export function buildWorldInteractables(
  scene: THREE.Scene,
  models: ModelLibrary,
  platforms: readonly BoxPlatform[],
  collidersOut: CylinderCollider[],
): WorldInteractable[] {
  const list: WorldInteractable[] = [];

  for (let i = 0; i < LANTERN_SPECS.length; i++) {
    const spec = LANTERN_SPECS[i];
    const plat = spec.platformId ? platforms.find((p) => p.id === spec.platformId) : undefined;
    const baseY = plat ? plat.topY : getTerrainHeight(spec.x, spec.z);
    const lantern = createLanternPost(spec, baseY, i * 1.9);
    scene.add(lantern.root);
    list.push(lantern);

    collidersOut.push({
      id: `col_${spec.id}`,
      x: spec.x,
      z: spec.z,
      radius: 0.34,
      maxY: baseY + 2.2,
    });
  }

  // 1. Fener Bekcisi (Lantern Keeper — user's Meshy model)
  const keeperX = 2.45;
  const keeperZ = 5.35;
  const keeperY = getTerrainHeight(keeperX, keeperZ);
  const keeper = createNpcInteractable({
    id: 'npc_keeper',
    name: 'Fener Bekçisi',
    modelId: 'lantern_keeper',
    models,
    x: keeperX,
    y: keeperY,
    z: keeperZ,
    rotY: -0.55,
    interactRadius: 3.1,
    hasHeldLanternLight: true,
    getPrompt: () => 'Fener Bekçisi ile Konuş',
    getDialogue: (lit, total) => {
      if (lit === 0) {
        return {
          speaker: 'Fener Bekçisi',
          text: 'Hoş geldin küçük yolcu. Ormandaki 3 Fısıltı Feneri söndü — batı açıklıktaki fenerden başla, doğudaki kayalara zıplamayı unutma.',
          durationS: 6.5,
        };
      }
      if (lit < total) {
        return {
          speaker: 'Fener Bekçisi',
          text: `Harika gidiyorsun (${lit}/${total} fener yandı). Kalan fenerleri de uyandırınca Atkılı Canavar rahat nefes alacak.`,
          durationS: 5.5,
        };
      }
      return {
        speaker: 'Fener Bekçisi',
        text: 'Üç fener de yeniden yanıyor! Fısıltı Ormanı bu gece güvenle uyuyabilir.',
        durationS: 5.5,
      };
    },
  });
  scene.add(keeper.root);
  list.push(keeper);
  collidersOut.push({ id: 'col_npc_keeper', x: keeperX, z: keeperZ, radius: 0.55, maxY: keeperY + 1.9 });

  // 2. Orman Tilkisi (Woodland Fox — user's Meshy model)
  const foxX = 6.5;
  const foxZ = -0.5;
  const foxY = getTerrainHeight(foxX, foxZ);
  const fox = createNpcInteractable({
    id: 'npc_fox',
    name: 'Orman Tilkisi',
    modelId: 'woodland_fox',
    models,
    x: foxX,
    y: foxY,
    z: foxZ,
    rotY: -1.1,
    interactRadius: 2.9,
    hasHeldLanternLight: false,
    getPrompt: () => 'Orman Tilkisini Selamla',
    getDialogue: (lit, total) => {
      if (lit < total) {
        return {
          speaker: 'Orman Tilkisi',
          text: '*Hafifçe zıplar ve doğudaki yosunlu basamak kayalara bakar.* [Space] ile zıplayıp Kaya Üstü Feneri’ne ulaşabilirsin!',
          durationS: 5.5,
        };
      }
      return {
        speaker: 'Orman Tilkisi',
        text: '*Kuyruğunu neşeyle sallar.* Orman ışıl ışıl oldu!',
        durationS: 4.5,
      };
    },
  });
  scene.add(fox.root);
  list.push(fox);
  collidersOut.push({ id: 'col_npc_fox', x: foxX, z: foxZ, radius: 0.55, maxY: foxY + 1.1 });

  // 3. Atkili Canavar (Scarf Monster — user's Meshy model)
  const monsterX = 0.4;
  const monsterZ = -14.8;
  const monsterY = getTerrainHeight(monsterX, monsterZ);
  const monster = createNpcInteractable({
    id: 'npc_monster',
    name: 'Atkılı Canavar',
    modelId: 'scarf_monster',
    models,
    x: monsterX,
    y: monsterY,
    z: monsterZ,
    rotY: 0.08,
    interactRadius: 3.4,
    hasHeldLanternLight: false,
    shiverWhenDark: true,
    getPrompt: (lit, total) => (lit >= total ? 'Atkılı Canavarla Kutla' : 'Atkılı Canavara Seslen'),
    getDialogue: (lit, total) => {
      if (lit < total) {
        return {
          speaker: 'Atkılı Canavar',
          text: `Brrr... Bu karanlık beni ürkütüyor! Kırmızı atkım yetmiyor — lütfen kalan ${total - lit} feneri de yakar mısın?`,
          durationS: 5.5,
        };
      }
      return {
        speaker: 'Atkılı Canavar',
        text: 'Yaşasın! Orman yeniden sıcacık ve aydınlık! Artık hiç korkmuyorum!',
        durationS: 5.5,
      };
    },
  });
  scene.add(monster.root);
  list.push(monster);
  collidersOut.push({ id: 'col_npc_monster', x: monsterX, z: monsterZ, radius: 0.72, maxY: monsterY + 2.1 });

  return list;
}

function createLanternPost(spec: LanternSpec, baseY: number, phaseOffset: number): WorldInteractable {
  const root = new THREE.Group();
  root.name = spec.id;
  root.position.set(spec.x, baseY, spec.z);

  const woodMat = new THREE.MeshStandardMaterial({
    color: '#5a4334',
    roughness: 0.92,
    metalness: 0.05,
  });
  const ironMat = new THREE.MeshStandardMaterial({
    color: '#2b3036',
    roughness: 0.78,
    metalness: 0.25,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    color: '#4c5450',
    roughness: 0.94,
  });

  // Base pedestal stone
  const pedestal = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.42, 0.28, 7), stoneMat);
  pedestal.position.y = 0.14;
  pedestal.castShadow = true;
  pedestal.receiveShadow = true;
  root.add(pedestal);

  // Hand-sculpted slightly tilted clay-wood post
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.125, 2.05, 7), woodMat);
  post.position.y = 1.15;
  post.rotation.z = 0.04;
  post.castShadow = true;
  post.receiveShadow = true;
  root.add(post);

  // Overhanging arm
  const arm = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.1), woodMat);
  arm.position.set(0.28, 2.08, 0);
  arm.rotation.z = -0.06;
  arm.castShadow = true;
  root.add(arm);

  // Hanging lantern head
  const lanternHead = new THREE.Group();
  lanternHead.position.set(0.55, 1.82, 0);
  root.add(lanternHead);

  const cap = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.16, 6), ironMat);
  cap.position.y = 0.22;
  cap.castShadow = true;
  lanternHead.add(cap);

  const bottomCap = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.08, 6), ironMat);
  bottomCap.position.y = -0.18;
  lanternHead.add(bottomCap);

  const coreMat = new THREE.MeshStandardMaterial({
    color: '#7da5d9',
    emissive: '#3e6da8',
    emissiveIntensity: 0.85,
    roughness: 0.45,
  });
  const core = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.11, 0.32, 6), coreMat);
  lanternHead.add(core);

  const haloMat = new THREE.MeshBasicMaterial({
    color: '#6ca0e6',
    transparent: true,
    opacity: 0.22,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const halo = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 10), haloMat);
  lanternHead.add(halo);

  const pointLight = new THREE.PointLight('#6fa8ff', 1.4, 6.0, 1.7);
  pointLight.position.set(0.55, 1.85, 0);
  root.add(pointLight);

  let lit = false;
  let glowBlend = 0;

  const unlitColor = new THREE.Color('#6ca0e6');
  const litColor = new THREE.Color('#ff9d2e');
  const workColor = new THREE.Color();

  const item: WorldInteractable = {
    id: spec.id,
    kind: 'lantern',
    name: spec.name,
    x: spec.x,
    y: baseY,
    z: spec.z,
    interactRadius: 2.85,
    activated: false,
    root,
    getPrompt: () => (lit ? `${spec.name} (Yanıyor)` : `${spec.name} — Yak`),
    trigger: () => {
      if (!lit) {
        lit = true;
        item.activated = true;
        return {
          newlyLitLantern: true,
          dialogue: {
            speaker: spec.name,
            text: spec.litMessage,
            durationS: 4.8,
          },
        };
      }
      return {
        newlyLitLantern: false,
        dialogue: {
          speaker: spec.name,
          text: 'Fenerin kehribar alevi karanlığı sıcakça dağıtıyor.',
          durationS: 3.2,
        },
      };
    },
    updateVisual: (dt, elapsed, _litCount, _total, isFocused) => {
      const targetBlend = lit ? 1 : 0;
      const alpha = 1 - Math.exp(-5.0 * dt);
      glowBlend += (targetBlend - glowBlend) * alpha;

      // Gentle hanging lantern pendulum sway
      lanternHead.rotation.z = Math.sin(elapsed * 1.5 + phaseOffset) * 0.06;

      workColor.copy(unlitColor).lerp(litColor, glowBlend);
      coreMat.color.copy(workColor);
      coreMat.emissive.copy(workColor);
      haloMat.color.copy(workColor);
      pointLight.color.copy(workColor);

      const flicker = 1 + Math.sin(elapsed * 7.3 + phaseOffset) * 0.06 + Math.sin(elapsed * 13.1) * 0.035;
      const focusBoost = isFocused && !lit ? 0.35 : 0;
      coreMat.emissiveIntensity = (0.75 + glowBlend * 1.35 + focusBoost) * flicker;
      pointLight.intensity = (1.5 + glowBlend * 13.0 + focusBoost * 1.2) * flicker;
      pointLight.distance = 6.5 + glowBlend * 13.5;
      haloMat.opacity = (0.14 + glowBlend * 0.24 + focusBoost * 0.08) * flicker;
      halo.scale.setScalar(0.95 + glowBlend * 0.55 + Math.sin(elapsed * 3.0 + phaseOffset) * 0.05);
    },
    reset: () => {
      lit = false;
      item.activated = false;
      glowBlend = 0;
    },
  };

  return item;
}

interface NpcSpec {
  id: string;
  name: string;
  modelId: string;
  models: ModelLibrary;
  x: number;
  y: number;
  z: number;
  rotY: number;
  interactRadius: number;
  hasHeldLanternLight: boolean;
  shiverWhenDark?: boolean;
  getPrompt: (lit: number, total: number) => string;
  getDialogue: (lit: number, total: number) => DialogueMessage;
}

function createNpcInteractable(spec: NpcSpec): WorldInteractable {
  const root = new THREE.Group();
  root.name = spec.id;
  root.position.set(spec.x, spec.y, spec.z);

  const modelPivot = new THREE.Group();
  modelPivot.rotation.y = spec.rotY;
  const mesh = spec.models.instantiateStatic(spec.modelId);
  modelPivot.add(mesh);
  root.add(modelPivot);

  let heldLight: THREE.PointLight | null = null;
  if (spec.hasHeldLanternLight) {
    heldLight = new THREE.PointLight('#ffb14f', 7.5, 13.5, 1.6);
    heldLight.position.set(-0.5, 1.38, 0.45);
    modelPivot.add(heldLight);
  }

  let hopTimer = 0;

  const item: WorldInteractable = {
    id: spec.id,
    kind: 'npc',
    name: spec.name,
    x: spec.x,
    y: spec.y,
    z: spec.z,
    interactRadius: spec.interactRadius,
    activated: false,
    root,
    getPrompt: spec.getPrompt,
    trigger: (litCount, totalLanterns) => {
      item.activated = true;
      hopTimer = 0.65;
      return {
        newlyLitLantern: false,
        dialogue: spec.getDialogue(litCount, totalLanterns),
      };
    },
    updateVisual: (dt, elapsed, litCount, totalLanterns) => {
      if (hopTimer > 0) {
        hopTimer = Math.max(0, hopTimer - dt);
        const t = 1 - hopTimer / 0.65;
        modelPivot.position.y = Math.sin(t * Math.PI) * 0.36;
      } else if (spec.shiverWhenDark && litCount >= totalLanterns) {
        // Scarf Monster celebrates once all 3 lanterns are lit
        modelPivot.position.y = Math.abs(Math.sin(elapsed * 4.2)) * 0.24;
      } else {
        modelPivot.position.y = 0;
      }

      // Subtle stop-motion breathing / shivering
      const steppedT = Math.floor(elapsed * 12) / 12;
      if (spec.shiverWhenDark && litCount < totalLanterns) {
        modelPivot.rotation.z = Math.sin(steppedT * 18) * 0.035;
      } else {
        modelPivot.rotation.z = Math.sin(steppedT * 2.1 + spec.x) * 0.014;
      }
      const breath = 1 + Math.sin(steppedT * 2.3 + spec.z) * 0.015;
      modelPivot.scale.set(1, breath, 1);

      if (heldLight) {
        heldLight.intensity = 7.2 + Math.sin(elapsed * 6.8) * 0.65 + Math.sin(elapsed * 12.4) * 0.3;
      }
    },
    reset: () => {
      item.activated = false;
      hopTimer = 0;
      modelPivot.position.y = 0;
    },
  };

  return item;
}
