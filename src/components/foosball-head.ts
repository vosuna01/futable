import * as T from "three";
import { GLTFLoader, type GLTF } from "three/addons/loaders/GLTFLoader.js";
import { clone } from "three/addons/utils/SkeletonUtils.js";
import { appearanceOf, type Appearance } from "../domain/appearance";

const loader = new GLTFLoader(),
  sources = new Map<string, Promise<GLTF>>();
function source(file: string) {
  let task = sources.get(file);
  if (!task) {
    task = loader.loadAsync(
      import.meta.env.BASE_URL + "avatars/" + file + ".gltf",
    );
    sources.set(file, task);
    void task.catch(() => sources.delete(file));
  }
  return task;
}
const hairFiles = {
  crop: "Hair_Buzzed",
  swept: "Hair_SimpleParted",
  curls: "Hair_Buns",
  long: "Hair_Long",
  mohawk: "Hair_Buzzed",
  bald: null,
};

export async function foosballHead(input: Appearance | undefined) {
  const a = appearanceOf(input);
  const [base, hairAsset, beardAsset] = await Promise.all([
    source("FoosballHead"),
    hairFiles[a.hair] ? source(hairFiles[a.hair]!) : null,
    a.beard ? source("Hair_Beard") : null,
  ]);
  const root = clone(base.scene),
    head = root.getObjectByName("Head")!;
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>();
  const body = root.getObjectByName("Foosball_Head") as T.SkinnedMesh;
  root.traverse((node) => {
    if (node instanceof T.Mesh) {
      node.geometry = node.geometry.clone();
      geometries.add(node.geometry);
      const mat = (node.material as T.MeshStandardMaterial).clone();
      materials.add(mat);
      node.material = mat;
      mat.vertexColors = false;
      if (node === body) {
        const pos = node.geometry.getAttribute("position"),
          index = node.geometry.getIndex()!,
          indices: number[] = [],
          joints = node.geometry.getAttribute("skinIndex"),
          weights = node.geometry.getAttribute("skinWeight"),
          headIndex = (node as T.SkinnedMesh).skeleton.bones.findIndex(
            (b) => b.name === "Head",
          );
        const isHead = (n: number) => {
          let weight = 0;
          for (let j = 0; j < 4; j++)
            if (joints.getComponent(n, j) === headIndex)
              weight += weights.getComponent(n, j);
          return weight > 0.5;
        };
        for (let i = 0; i < index.count; i += 3) {
          const p = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
          if (p.every((n) => pos.getY(n) > 1.54 && isHead(n)))
            indices.push(...p);
        }
        node.geometry.setIndex(indices);
        mat.map = null;
        mat.roughnessMap = null;
        mat.roughness = 0.6;
        mat.normalScale.set(0.35, 0.35);
        mat.color.set(a.skin);
      } else if (node.name === "Eyebrows") {
        mat.map = null;
        mat.color.set(a.hairColor);
      } else if (node.name === "Eyes") {
        mat.color.set("#ffffff");
        const iris = new T.Color(
          a.eyes === "blue"
            ? "#3169a4"
            : a.eyes === "green"
              ? "#4d7849"
              : "#5f3823",
        );
        mat.onBeforeCompile = (shader) => {
          shader.uniforms.uIris = { value: iris };
          shader.fragmentShader =
            "uniform vec3 uIris;\n" +
            shader.fragmentShader.replace(
              "#include <color_fragment>",
              "#include <color_fragment>\nfloat irisMask=step(diffuseColor.b*1.35,diffuseColor.r)*step(diffuseColor.g*1.05,diffuseColor.r)*step(.15,diffuseColor.r);diffuseColor.rgb=mix(diffuseColor.rgb,uIris*clamp(diffuseColor.r*1.6,.25,1.0),irisMask);",
            );
        };
      }
    }
  });
  root.updateMatrixWorld(true);
  for (const asset of [hairAsset, beardAsset])
    if (asset) {
      const hair = asset.scene.clone(true);
      hair.traverse((node) => {
        if (node instanceof T.Mesh) {
          node.geometry = node.geometry.clone();
          geometries.add(node.geometry);
          const m = new T.MeshStandardMaterial({
            color: a.hairColor,
            roughness: 0.65,
          });
          materials.add(m);
          node.material = m;
        }
      });
      root.add(hair);
      root.updateMatrixWorld(true);
      head.attach(hair);
    }
  head.scale.multiplyScalar(1.12);
  root.scale.setScalar(3.8);
  root.position.y = -3.922;
  const q = head.quaternion.clone();
  return {
    root,
    head,
    setSkin(color: T.Color) {
      (body.material as T.MeshStandardMaterial).color.copy(color);
    },
    pose(t: number, motion: boolean) {
      head.quaternion.copy(q);
      if (motion)
        head.quaternion.multiply(
          new T.Quaternion().setFromAxisAngle(
            new T.Vector3(0, 0, 1),
            Math.sin(t * 1.6) * 0.014,
          ),
        );
    },
    dispose() {
      for (const geometry of geometries) geometry.dispose();
      for (const material of materials) material.dispose();
    },
  };
}
