import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { DecalGeometry } from "three/addons/geometries/DecalGeometry.js";
import { appearanceOf, type Appearance } from "../domain/appearance";
import type { CharacterMood } from "../domain/characters";
import { foosballHead } from "./foosball-head";
import type { FaceFit } from "../domain/character-fit";

/** A solid, armless foosball figurine: one joined kicking foot, never a humanoid rig. */
export async function foosballModel(
  input: Appearance | undefined,
  items: readonly string[],
  fit?: FaceFit,
) {
  const a = appearanceOf(input),
    has = (id: string) => items.includes(id),
    head = await foosballHead(a, has("cap"));
  const root = new T.Group(),
    pivot = new T.Group(),
    figure = new T.Group();
  root.add(pivot);
  pivot.position.y = 1.42;
  pivot.add(figure);
  figure.position.y = -1.42;
  figure.add(head.root);
  const geometries = new Set<T.BufferGeometry>(),
    materials = new Set<T.Material>(),
    textures = new Set<T.Texture>();
  const material = (color: string, metalness = 0, roughness = 0.3) => {
    const m = new T.MeshPhysicalMaterial({
      color,
      metalness,
      roughness,
      clearcoat: 0.3,
      clearcoatRoughness: 0.36,
    });
    materials.add(m);
    return m;
  };
  const kit = material(a.shirt),
    shorts = material(a.shorts),
    skin = material(a.skin, 0, 0.52),
    trim = material("#f4f1e8"),
    navy = material("#21193c"),
    gold = material("#d4a543", 0.78, 0.23);
  function mesh(
    parent: T.Object3D,
    g: T.BufferGeometry,
    m: T.Material,
    x = 0,
    y = 0,
    z = 0,
  ) {
    geometries.add(g);
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = true;
    o.receiveShadow = true;
    parent.add(o);
    return o;
  }

  const torsoGeometry = new T.LatheGeometry(
    [
      [0.3, 1.08],
      [0.33, 1.1],
      [0.35, 1.27],
      [0.38, 1.5],
      [0.45, 1.7],
      [0.45, 1.8],
      [0.41, 1.88],
      [0.32, 1.93],
      [0.14, 1.99],
    ].map(([r, y]) => new T.Vector2(r, y)),
    64,
  );
  torsoGeometry.scale(1, 1, 0.62);
  const torso = mesh(figure, torsoGeometry, kit);
  const design = has("shirt-rayo")
    ? 3
    : has("shirt-faro")
      ? 4
      : has("shirt-heritage")
        ? 2
        : has("shirt-striker")
          ? 1
          : 0;
  if (design) {
    kit.customProgramCacheKey = () => `foosball-kit-${design}`;
    kit.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 vBody;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\nvBody=position;",
        );
      shader.fragmentShader =
        "varying vec3 vBody;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
 ${design === 4 ? "float ax=abs(vBody.x);if(vBody.y>1.28&&vBody.y<1.82&&ax<.075)diffuseColor.rgb=vec3(.035,.31,.29);if(vBody.y>1.28&&vBody.y<1.82&&ax>.095&&ax<.115)diffuseColor.rgb=vec3(.69,.79,.38);" : design === 3 ? "float diagonal=vBody.y-vBody.x*.45;if(diagonal>1.36&&diagonal<1.64)diffuseColor.rgb=vec3(.014,.009,.047);if((diagonal>1.345&&diagonal<1.365)||(diagonal>1.635&&diagonal<1.655))diffuseColor.rgb=vec3(.434,.591,.122);" : design === 2 ? "if(mod(vBody.x+.5,.20)<.075)diffuseColor.rgb=vec3(.022,.014,.055);" : "float band=vBody.y-vBody.x*.14;if((band>1.38&&band<1.42)||(band>1.49&&band<1.52))diffuseColor.rgb=vec3(.92,.92,.86);"}`,
        );
    };
  }
  // Portraits already contain their lighting; avoid a glossy band under the chin.
  const neckMaterial =
    a.face === "real"
      ? new T.MeshBasicMaterial({
          color: a.skin,
          vertexColors: true,
          toneMapped: false,
        })
      : skin;
  if (neckMaterial !== skin) materials.add(neckMaterial);
  const neckGeometry = new T.LatheGeometry(
    [
      [0.13, 1.88],
      [0.13, 1.95],
      [0.115, 2.04],
      [0.105, 2.16],
    ].map(([r, y]) => new T.Vector2(r, y)),
    64,
  );
  const neckNormals = neckGeometry.getAttribute("normal"),
    neckColors: number[] = [];
  for (let i = 0; i < neckNormals.count; i++) {
    const shade = 0.83 + 0.17 * Math.max(0, neckNormals.getZ(i));
    neckColors.push(shade, shade, shade);
  }
  neckGeometry.setAttribute(
    "color",
    new T.Float32BufferAttribute(neckColors, 3),
  );
  mesh(figure, neckGeometry, neckMaterial);
  const collar = mesh(
    figure,
    new T.TorusGeometry(0.14, 0.021, 12, 48),
    kit,
    0,
    1.995,
    0,
  );
  collar.rotation.x = Math.PI / 2;
  collar.scale.z = 0.75;
  // No sleeves, shoulders-as-arms, fingers or articulated legs: these are painted solid parts.
  // Continuous moulded sections keep the joined-leg silhouette without the
  // stacked rectangular blocks of the first prototype.
  const mould = (profile: number[][], mat: T.Material) => {
    const g = new T.LatheGeometry(
      profile.map(([r, y]) => new T.Vector2(r, y)),
      64,
    );
    g.scale(1, 1, 0.65);
    return mesh(figure, g, mat);
  };
  mould(
    [
      [0.26, 0.81],
      [0.3, 0.82],
      [0.325, 0.86],
      [0.325, 1.065],
      [0.31, 1.095],
    ],
    shorts,
  );
  const seam = mesh(
    figure,
    new T.BoxGeometry(0.008, 0.2, 0.004),
    material("#000000", 0, 0.7),
    0,
    0.92,
    0.185,
  );
  (seam.material as T.Material).transparent = true;
  (seam.material as T.MeshPhysicalMaterial).opacity = 0.13;
  if (has("shorts-pro"))
    for (const s of [-1, 1])
      mesh(
        figure,
        new RoundedBoxGeometry(0.027, 0.22, 0.025, 3, 0.008),
        trim,
        s * 0.28,
        0.98,
        0.17,
      );
  if (has("shorts-banda")) {
    const side = material("#127b76", 0, 0.62),
      piping = material("#b0ca62", 0, 0.6);
    for (const sign of [-1, 1]) {
      mesh(
        figure,
        new RoundedBoxGeometry(0.055, 0.205, 0.018, 3, 0.009),
        side,
        sign * 0.275,
        0.965,
        0.144,
      );
      const slash = mesh(
        figure,
        new T.BoxGeometry(0.048, 0.014, 0.008),
        piping,
        sign * 0.25,
        0.985,
        0.158,
      );
      slash.rotation.z = sign * -0.22;
      mesh(
        figure,
        new T.BoxGeometry(0.043, 0.014, 0.008),
        piping,
        sign * 0.25,
        0.935,
        0.158,
      ).rotation.z = sign * -0.22;
    }
  }
  mould(
    [
      [0.246, 0.58],
      [0.25, 0.62],
      [0.258, 0.77],
      [0.267, 0.83],
    ],
    skin,
  );
  mould(
    [
      [0.236, 0.25],
      [0.249, 0.28],
      [0.249, 0.56],
      [0.246, 0.6],
    ],
    trim,
  );
  mesh(
    figure,
    new RoundedBoxGeometry(0.515, 0.028, 0.305, 3, 0.01),
    kit,
    0,
    0.55,
    0,
  );
  const socksSeam = mesh(
    figure,
    new T.BoxGeometry(0.006, 0.29, 0.003),
    material("#21193c", 0, 0.8),
    0,
    0.42,
    0.152,
  );
  (socksSeam.material as T.MeshPhysicalMaterial).transparent = true;
  (socksSeam.material as T.MeshPhysicalMaterial).opacity = 0.18;
  const bootMat = has("vip-boots")
    ? gold
    : material(a.boots, has("boots-velocity") ? 0.32 : 0, 0.28);
  mesh(
    figure,
    new RoundedBoxGeometry(0.62, 0.235, 0.43, 6, 0.065),
    bootMat,
    0,
    0.17,
    0.025,
  );
  mesh(
    figure,
    new RoundedBoxGeometry(0.62, 0.033, 0.43, 4, 0.012),
    has("boots-grip") && !has("vip-boots") ? material("#b0ca62", 0, 0.7) : navy,
    0,
    0.068,
    0.025,
  );
  if (has("boots-velocity")) {
    for (const s of [-1, 1]) {
      const flash = mesh(
        figure,
        new T.BoxGeometry(0.2, 0.018, 0.006),
        material("#b0ca62"),
        s * 0.13,
        0.19,
        0.242,
      );
      flash.rotation.z = -s * 0.18;
    }
  }
  if (has("boots-grip") && !has("vip-boots")) {
    const rubber = material("#102e32", 0, 0.95);
    mesh(
      figure,
      new RoundedBoxGeometry(0.49, 0.13, 0.012, 3, 0.009),
      rubber,
      0,
      0.175,
      0.245,
    );
    const groove = material("#53716a", 0, 0.9);
    for (let i = 0; i < 6; i++)
      mesh(
        figure,
        new T.BoxGeometry(0.012, 0.097, 0.005),
        groove,
        (i - 2.5) * 0.072,
        0.175,
        0.254,
      );
    mesh(
      figure,
      new RoundedBoxGeometry(0.43, 0.014, 0.012, 3, 0.005),
      material("#b0ca62", 0, 0.65),
      0,
      0.247,
      0.245,
    );
  }
  const badgeCanvas = document.createElement("canvas");
  badgeCanvas.width = 256;
  badgeCanvas.height = 256;
  const ctx = badgeCanvas.getContext("2d")!;
  ctx.fillStyle = "#f4f1e8";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 162px sans-serif";
  ctx.fillText(String(a.number), 128, 148);
  const badgeTexture = new T.CanvasTexture(badgeCanvas);
  badgeTexture.colorSpace = T.SRGBColorSpace;
  textures.add(badgeTexture);
  const badgeMaterial = new T.MeshStandardMaterial({
    map: badgeTexture,
    transparent: true,
    depthWrite: false,
    roughness: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -4,
  });
  materials.add(badgeMaterial);
  root.updateMatrixWorld(true);
  mesh(
    figure,
    new DecalGeometry(
      torso,
      new T.Vector3(0.01, 1.51, 0.24),
      new T.Euler(),
      new T.Vector3(0.28, 0.28, 0.18),
    ),
    badgeMaterial,
  );
  // Glove award is a chest insignia, never a pair of human hands on the figurine.
  if (has("vip-gloves")) {
    const plaque = mesh(
      figure,
      new T.CircleGeometry(0.069, 40),
      gold,
      -0.21,
      1.75,
      0.266,
    );
    plaque.scale.y = 1.12;
    const glove = new T.Shape();
    glove.moveTo(-0.025, -0.03);
    glove.lineTo(-0.032, 0.015);
    glove.quadraticCurveTo(-0.035, 0.035, -0.02, 0.024);
    glove.lineTo(-0.016, 0.005);
    glove.lineTo(-0.014, 0.042);
    glove.lineTo(-0.006, 0.045);
    glove.lineTo(-0.002, 0.015);
    glove.lineTo(0.002, 0.047);
    glove.lineTo(0.011, 0.045);
    glove.lineTo(0.01, 0.014);
    glove.lineTo(0.019, 0.04);
    glove.lineTo(0.027, 0.035);
    glove.lineTo(0.02, -0.008);
    glove.lineTo(0.018, -0.03);
    glove.closePath();
    mesh(figure, new T.ShapeGeometry(glove), navy, -0.21, 1.75, 0.269);
  }
  const portraitMaterial = new T.MeshBasicMaterial({
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    toneMapped: false,
  });
  materials.add(portraitMaterial);
  // A gently curved relief, rather than a flat card: its lower edge meets the
  // neck surface, while cheeks retain depth when the figurine turns slightly.
  const portraitGeometry = new T.PlaneGeometry(
    (272 * 3.1) / 512,
    (205 * 3.1) / 512,
    32,
    24,
  );
  const portraitVertices = portraitGeometry.getAttribute("position");
  const portraitHeight = (205 * 3.1) / 512;
  for (let i = 0; i < portraitVertices.count; i++) {
    const x = portraitVertices.getX(i),
      v = portraitVertices.getY(i) / portraitHeight + 0.5;
    portraitVertices.setZ(
      i,
      0.065 * Math.max(0, 1 - (x / 0.6) ** 2) * Math.sin(v * Math.PI) -
        0.018 * (1 - v),
    );
  }
  portraitGeometry.computeVertexNormals();
  const portrait = mesh(
    figure,
    portraitGeometry,
    portraitMaterial,
    0,
    3.15 - (205 * 3.1) / 1024,
    0.15,
  );
  portrait.visible = false;
  const headAccessories = new T.Group();
  figure.add(headAccessories);
  if (a.face === "real") {
    headAccessories.position.z = 0.07;
    headAccessories.scale.set(4.7 * (fit?.sx ?? 1), 3.8 * (fit?.sy ?? 1), 1.2);
    headAccessories.position.y =
      3.15 - ((fit?.y ?? 100) * 3.1) / 512 - 1.694 * headAccessories.scale.y;
  } else {
    headAccessories.scale.setScalar(3.8);
    headAccessories.position.y = -3.922;
  }
  function attachHead(node: T.Object3D, y: number) {
    headAccessories.add(node);
    node.position.set(0, y, 0);
  }
  const crown = items.find((id) =>
    ["crown", "vip-gold", "vip-silver", "vip-bronze"].includes(id),
  );
  if (crown) {
    const crownGroup = new T.Group(),
      m =
        crown === "vip-silver"
          ? material("#c5ced8", 0.8, 0.22)
          : crown === "vip-bronze"
            ? material("#b67e50", 0.75, 0.25)
            : gold;
    mesh(
      crownGroup,
      new T.CylinderGeometry(0.093, 0.091, 0.032, 48, 1, true),
      m,
      0,
      0,
      0,
    );
    for (let i = 0; i < 8; i++) {
      const t = (i * Math.PI) / 4;
      mesh(
        crownGroup,
        new T.ConeGeometry(0.017, 0.052, 4),
        m,
        Math.sin(t) * 0.091,
        0.036,
        Math.cos(t) * 0.091,
      );
    }
    attachHead(crownGroup, 1.82);
  }
  if (has("cap")) {
    const group = new T.Group();
    const cap = mesh(
      group,
      new T.SphereGeometry(0.1, 32, 20, 0, Math.PI * 2, 0, 1.5),
      material("#1da099"),
    );
    cap.scale.y = 0.7;
    const visor = mesh(
      group,
      new T.SphereGeometry(1, 32, 12),
      material("#127b76"),
      0,
      0.005,
      0.075,
    );
    visor.scale.set(0.097, 0.006, 0.064);
    if (a.face === "custom") group.scale.setScalar(1.075);
    attachHead(group, a.face === "custom" ? 1.785 : 1.775);
  }
  if (has("glasses") || has("visor-cordoba")) {
    const group = new T.Group(),
      lens = material(has("visor-cordoba") ? "#14666c" : "#151426", 0.4, 0.21);
    for (const s of [-1, 1]) {
      const l = mesh(
        group,
        new T.SphereGeometry(1, 24, 16),
        lens,
        s * 0.043,
        0,
        0.099,
      );
      l.scale.set(0.038, 0.024, 0.011);
      mesh(
        group,
        new T.BoxGeometry(0.008, 0.006, 0.085),
        gold,
        s * 0.079,
        0,
        0.06,
      );
    }
    mesh(group, new T.BoxGeometry(0.025, 0.006, 0.008), gold, 0, 0, 0.104);
    attachHead(group, 1.694);
  }
  const base = has("gold-base")
    ? gold
    : material(has("base-cordoba") ? "#127b76" : "#21193c", 0.4, 0.36);
  if (has("base-saque")) {
    mesh(
      root,
      new RoundedBoxGeometry(1.4, 0.065, 0.82, 4, 0.03),
      navy,
      0,
      -0.015,
      0,
    );
    mesh(
      root,
      new RoundedBoxGeometry(1.24, 0.012, 0.66, 3, 0.005),
      material("#127b76", 0, 0.65),
      0,
      0.021,
      0,
    );
    const chalk = new T.LineBasicMaterial({ color: "#eaf4d3" });
    materials.add(chalk);
    for (const points of [
      [
        [-0.53, 0.029, -0.25],
        [0.53, 0.029, -0.25],
        [0.53, 0.029, 0.25],
        [-0.53, 0.029, 0.25],
        [-0.53, 0.029, -0.25],
      ],
      [
        [0, 0.029, -0.25],
        [0, 0.029, 0.25],
      ],
    ]) {
      const line = new T.BufferGeometry().setFromPoints(
        points.map(([x, y, z]) => new T.Vector3(x, y, z)),
      );
      geometries.add(line);
      root.add(new T.Line(line, chalk));
    }
    const circle = mesh(
      root,
      new T.TorusGeometry(0.26, 0.005, 8, 48),
      trim,
      0,
      0.031,
      0,
    );
    circle.rotation.x = Math.PI / 2;
    const screw = material("#b0ca62", 0.35, 0.4);
    for (const x of [-0.61, 0.61])
      for (const z of [-0.32, 0.32])
        mesh(
          root,
          new T.CylinderGeometry(0.019, 0.019, 0.009, 12),
          screw,
          x,
          0.026,
          z,
        );
  } else if (has("base-noche")) {
    mesh(
      root,
      new T.CylinderGeometry(0.7, 0.76, 0.085, 8),
      navy,
      0,
      -0.02,
      0,
    ).rotation.y = Math.PI / 8;
    mesh(
      root,
      new T.CylinderGeometry(0.655, 0.69, 0.025, 8),
      material("#127b76", 0.08, 0.48),
      0,
      0.032,
      0,
    ).rotation.y = Math.PI / 8;
    for (const radius of [0.52, 0.34]) {
      const track = mesh(
        root,
        new T.TorusGeometry(radius, 0.008, 8, 64),
        material(radius > 0.4 ? "#b0ca62" : "#eaf4d3", 0.12, 0.48),
        0,
        0.049,
        0,
      );
      track.rotation.x = Math.PI / 2;
    }
    mesh(
      root,
      new T.BoxGeometry(0.012, 0.002, 0.9),
      material("#eaf4d3", 0, 0.7),
      0,
      0.049,
      0,
    );
  } else {
    mesh(
      root,
      new T.CylinderGeometry(0.68, 0.7, 0.065, 64),
      base,
      0,
      -0.015,
      0,
    );
    const rim = mesh(
      root,
      new T.TorusGeometry(0.66, 0.011, 10, 64),
      material("#b0ca62", 0.4, 0.3),
      0,
      0.024,
      0,
    );
    rim.rotation.x = Math.PI / 2;
  }
  if (has("base-cordoba")) {
    const points = [
      [-0.5, -0.32],
      [0.5, -0.32],
      [0.5, 0.32],
      [-0.5, 0.32],
      [-0.5, -0.32],
    ].map(([x, z]) => new T.Vector3(x, 0.02, z));
    const lines = new T.BufferGeometry().setFromPoints(points);
    geometries.add(lines);
    const chalk = new T.LineBasicMaterial({
      color: "#eaf4d3",
      transparent: true,
      opacity: 0.65,
    });
    materials.add(chalk);
    root.add(new T.Line(lines, chalk));
    const middle = new T.BufferGeometry().setFromPoints([
      new T.Vector3(0, 0.02, -0.32),
      new T.Vector3(0, 0.02, 0.32),
    ]);
    geometries.add(middle);
    root.add(new T.Line(middle, chalk));
  }
  const fx = new T.Group();
  root.add(fx);
  if (has("orbit-cordoba") || has("aura"))
    for (let i = 0; i < 2; i++) {
      const ring = mesh(
        fx,
        new T.TorusGeometry(0.7, 0.009, 10, 64),
        material(i ? "#b0ca62" : "#7ddcca", 0.45, 0.3),
        0,
        1.03 + i * 0.5,
        0,
      );
      ring.rotation.x = 1.2;
      ring.rotation.z = i ? 0.2 : -0.2;
    }
  if (has("spark"))
    for (let i = 0; i < 9; i++)
      mesh(
        fx,
        new T.OctahedronGeometry(0.022),
        gold,
        Math.sin(i * 2.4) * 0.64,
        0.2 + i * 0.27,
        Math.cos(i * 2.4) * 0.4,
      );
  const shieldShape = new T.Shape();
  shieldShape.moveTo(-0.035, 0.045);
  shieldShape.lineTo(0.035, 0.045);
  shieldShape.lineTo(0.03, -0.016);
  shieldShape.quadraticCurveTo(0, -0.065, -0.03, -0.016);
  shieldShape.closePath();
  mesh(figure, new T.ShapeGeometry(shieldShape), trim, 0.2, 1.76, 0.268);
  const clubA = new T.Shape();
  clubA.moveTo(-0.022, -0.025);
  clubA.lineTo(-0.007, 0.028);
  clubA.lineTo(0.007, 0.028);
  clubA.lineTo(0.022, -0.025);
  clubA.lineTo(0.01, -0.025);
  clubA.lineTo(0, 0.009);
  clubA.lineTo(-0.01, -0.025);
  clubA.closePath();
  mesh(figure, new T.ShapeGeometry(clubA), navy, 0.2, 1.76, 0.27);
  const firstHeadPosition = head.root.position.clone();
  return {
    root,
    faceMaterial: torso.material,
    setFace(texture: T.Texture) {
      portraitMaterial.map = texture;
      portraitMaterial.needsUpdate = true;
      portrait.visible = true;
      head.root.visible = false;
    },
    setSkin(color: T.Color) {
      skin.color.copy(color);
      neckMaterial.color.copy(color);
      head.setSkin(color);
    },
    pose(t: number, mood: CharacterMood, motion: boolean, rotation: number) {
      const goal = motion && mood !== "idle",
        phase = goal ? Math.min(t / 1.6, 1) : 0;
      root.rotation.y = rotation - 0.08;
      pivot.rotation.set(0, 0, 0);
      pivot.position.y = 1.42;
      if (motion) {
        if (goal && has("celebration-spin"))
          pivot.rotation.x = -Math.PI * 2 * phase;
        else if (goal && has("celebration-salute"))
          pivot.rotation.x = Math.sin(phase * Math.PI) * 0.42;
        else if (goal && has("celebration-heart"))
          pivot.position.y += Math.abs(Math.sin(phase * Math.PI * 2)) * 0.18;
        else if (goal) {
          pivot.rotation.z = Math.sin(t * 5) * 0.045;
          pivot.position.y += Math.abs(Math.sin(t * 4)) * 0.045;
        } else pivot.rotation.z = Math.sin(t * 1.6) * 0.008;
      }
      if (portrait.visible) {
        const flip = Math.abs(pivot.rotation.x) % (Math.PI * 2);
        head.root.visible =
          Math.abs(rotation) > 0.6 || (flip > 0.7 && flip < Math.PI * 2 - 0.7);
      }
      head.root.position.copy(firstHeadPosition);
      head.pose(t, motion);
      fx.rotation.y = motion ? t * 0.18 : 0;
    },
    dispose() {
      head.dispose();
      for (const geometry of geometries) geometry.dispose();
      for (const m of materials) m.dispose();
      for (const texture of textures) texture.dispose();
    },
  };
}
