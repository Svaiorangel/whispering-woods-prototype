import fs from 'node:fs/promises';
import path from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, simplify, textureCompress, weld } from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';
import sharp from 'sharp';

const RAW_DIR =
  process.env.RAW_MODELS_DIR ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/9995707e-4b23-4e28-b38f-8d1bc136febe/scratch/raw_models';
const OUT_DIR = path.resolve(process.cwd(), 'public/models');

const JOBS = [
  {
    src: 'button_eyed_clay_boy_animated.glb',
    dst: 'clay_boy.glb',
    targetTris: 12000,
    maxTex: 1024,
    isSkinned: true,
    error: 0.015,
  },
  {
    src: 'clay_tree_a.glb',
    dst: 'clay_tree_a.glb',
    targetTris: 4000,
    maxTex: 512,
    isSkinned: false,
    error: 0.5,
  },
  {
    src: 'clay_tree_b.glb',
    dst: 'clay_tree_b.glb',
    targetTris: 4000,
    maxTex: 512,
    isSkinned: false,
    error: 0.5,
  },
  {
    src: 'clay_tree_c.glb',
    dst: 'clay_tree_c.glb',
    targetTris: 4000,
    maxTex: 512,
    isSkinned: false,
    error: 0.5,
  },
  {
    src: 'lantern_keeper.glb',
    dst: 'lantern_keeper.glb',
    targetTris: 8000,
    maxTex: 1024,
    isSkinned: false,
    error: 0.05,
  },
  {
    src: 'woodland_fox.glb',
    dst: 'woodland_fox.glb',
    targetTris: 6500,
    maxTex: 512,
    isSkinned: false,
    error: 0.05,
  },
  {
    src: 'scarf_monster.glb',
    dst: 'scarf_monster.glb',
    targetTris: 7000,
    maxTex: 1024,
    isSkinned: false,
    error: 0.06,
  },
];

function countTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      if (idx) {
        tris += Math.floor(idx.getCount() / 3);
      } else {
        const pos = prim.getAttribute('POSITION');
        if (pos) tris += Math.floor(pos.getCount() / 3);
      }
    }
  }
  return tris;
}

async function main() {
  await MeshoptSimplifier.ready;
  await fs.mkdir(OUT_DIR, { recursive: true });
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

  for (const job of JOBS) {
    const srcPath = path.join(RAW_DIR, job.src);
    const dstPath = path.join(OUT_DIR, job.dst);
    const inStat = await fs.stat(srcPath);
    const doc = await io.read(srcPath);
    const inTris = countTriangles(doc);

    const transforms = [
      dedup(),
      textureCompress({
        encoder: sharp,
        targetFormat: 'jpeg',
        resize: [job.maxTex, job.maxTex],
        quality: 84,
      }),
    ];

    if (inTris > job.targetTris * 1.15) {
      const ratio = Math.max(0.002, Math.min(0.95, job.targetTris / inTris));
      transforms.push(
        weld(),
        simplify({
          simplifier: MeshoptSimplifier,
          ratio,
          error: job.error,
          lockBorder: false,
        }),
      );
    }

    transforms.push(prune());

    await doc.transform(...transforms);
    await io.write(dstPath, doc);

    const outStat = await fs.stat(dstPath);
    const outTris = countTriangles(doc);
    const skins = doc.getRoot().listSkins().length;
    const anims = doc.getRoot().listAnimations().map((a) => a.getName());

    console.log(
      `${job.dst.padEnd(20)} | ${(inStat.size / 1e6).toFixed(2)} MB -> ${(outStat.size / 1e6).toFixed(2)} MB | ` +
        `tris ${inTris} -> ${outTris} | skins=${skins} | anims=[${anims.join(', ')}]`,
    );
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
