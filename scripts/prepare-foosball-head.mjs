import fs from "node:fs";
import path from "node:path";
const pack = path.resolve(
  process.argv[2] ??
    "../../tmp/quaternius-base/Universal Base Characters[Standard]",
);
const original = path.join(pack, "Base Characters/Godot - UE");
const output = path.resolve("public/avatars");
fs.mkdirSync(output, { recursive: true });
const g = JSON.parse(
    fs.readFileSync(path.join(original, "Superhero_Male_FullBody.gltf")),
  ),
  binary = fs.readFileSync(path.join(original, g.buffers[0].uri));
const types = {
    5120: [1, "getInt8", Int8Array],
    5121: [1, "getUint8", Uint8Array],
    5122: [2, "getInt16", Int16Array],
    5123: [2, "getUint16", Uint16Array],
    5125: [4, "getUint32", Uint32Array],
    5126: [4, "getFloat32", Float32Array],
  },
  counts = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
function read(i) {
  const a = g.accessors[i],
    view = g.bufferViews[a.bufferView],
    [size, method] = types[a.componentType],
    width = counts[a.type],
    out = [];
  const d = new DataView(binary.buffer, binary.byteOffset, binary.byteLength),
    offset = (view.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let n = 0; n < a.count; n++)
    for (let c = 0; c < width; c++)
      out.push(
        d[method](
          offset + n * (view.byteStride ?? size * width) + c * size,
          true,
        ),
      );
  return out;
}
const accessors = [],
  views = [],
  chunks = [];
let offset = 0;
function add(values, definition, target) {
  const [size, , Type] = types[definition.componentType],
    array = new Type(values),
    buf = Buffer.from(array.buffer);
  const padding = (4 - (offset % 4)) % 4;
  if (padding) {
    chunks.push(Buffer.alloc(padding));
    offset += padding;
  }
  const view =
    views.push({
      buffer: 0,
      byteOffset: offset,
      byteLength: buf.length,
      ...(target ? { target } : {}),
    }) - 1;
  chunks.push(buf);
  offset += buf.length;
  const acc = {
    bufferView: view,
    componentType: definition.componentType,
    count: values.length / counts[definition.type],
    type: definition.type,
    ...(definition.normalized ? { normalized: true } : {}),
  };
  if (definition.type === "VEC3" && definition.componentType === 5126) {
    acc.min = [0, 1, 2].map((c) =>
      Math.min(...values.filter((_, i) => i % 3 === c)),
    );
    acc.max = [0, 1, 2].map((c) =>
      Math.max(...values.filter((_, i) => i % 3 === c)),
    );
  }
  return accessors.push(acc) - 1;
}
const headJoint = g.skins[0].joints.indexOf(
  g.nodes.findIndex((n) => n.name === "Head"),
);
for (let mi = 0; mi < g.meshes.length; mi++)
  for (const p of g.meshes[mi].primitives) {
    let indices = read(p.indices);
    const attrs = Object.fromEntries(
      Object.entries(p.attributes)
        .filter(([key]) =>
          [
            "POSITION",
            "NORMAL",
            "TEXCOORD_0",
            "JOINTS_0",
            "WEIGHTS_0",
          ].includes(key),
        )
        .map(([key, i]) => [
          key,
          { definition: g.accessors[i], values: read(i) },
        ]),
    );
    if (mi === 2) {
      const isHead = (n) => {
        if (attrs.POSITION.values[n * 3 + 1] <= 1.54) return false;
        let total = 0;
        for (let j = 0; j < 4; j++)
          if (attrs.JOINTS_0.values[n * 4 + j] === headJoint)
            total += attrs.WEIGHTS_0.values[n * 4 + j];
        return total > 0.5;
      };
      const filtered = [];
      for (let i = 0; i < indices.length; i += 3)
        if (indices.slice(i, i + 3).every(isHead))
          filtered.push(...indices.slice(i, i + 3));
      indices = filtered;
    }
    const unique = [...new Set(indices)],
      map = new Map(unique.map((n, i) => [n, i]));
    p.attributes = {};
    for (const [name, { definition, values }] of Object.entries(attrs)) {
      const width = counts[definition.type],
        data = unique.flatMap((n) =>
          values.slice(n * width, n * width + width),
        );
      p.attributes[name] = add(data, definition, 34962);
    }
    p.indices = add(
      indices.map((n) => map.get(n)),
      { componentType: 5123, type: "SCALAR" },
      34963,
    );
  }
for (const skin of g.skins)
  skin.inverseBindMatrices = add(
    read(skin.inverseBindMatrices),
    g.accessors[skin.inverseBindMatrices],
  );
for (const node of g.nodes)
  if (node.name === "SuperHero_Male") node.name = "Foosball_Head";
g.meshes[2].name = "Foosball_Head";
g.materials = [
  {
    name: "Eyebrows",
    pbrMetallicRoughness: {
      baseColorFactor: [1, 1, 1, 1],
      metallicFactor: 0,
      roughnessFactor: 0.7,
    },
  },
  {
    name: "Eyes",
    pbrMetallicRoughness: {
      baseColorTexture: { index: 0 },
      metallicFactor: 0,
      roughnessFactor: 0.4,
    },
  },
  {
    name: "Head",
    normalTexture: { index: 1 },
    pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.6 },
  },
];
g.images = [{ uri: "eyes.png" }, { uri: "head-normal.png" }];
g.textures = [{ source: 0 }, { source: 1 }];
delete g.samplers;
g.accessors = accessors;
g.bufferViews = views;
g.buffers = [{ byteLength: offset, uri: "FoosballHead.bin" }];
g.asset.copyright =
  "Head adapted from Universal Base Characters by Quaternius. CC0 1.0.";
fs.writeFileSync(path.join(output, "FoosballHead.gltf"), JSON.stringify(g));
fs.writeFileSync(path.join(output, "FoosballHead.bin"), Buffer.concat(chunks));
fs.copyFileSync(
  path.join(original, "T_Eye_Brown.png"),
  path.join(output, "eyes.png"),
);
fs.copyFileSync(
  path.join(original, "T_Superhero_Male_Normal.png"),
  path.join(output, "head-normal.png"),
);
const hairDir = path.join(pack, "Hairstyles/Origin at 0/glTF (Godot)");
for (const name of [
  "Hair_Buzzed",
  "Hair_SimpleParted",
  "Hair_Long",
  "Hair_Buns",
  "Hair_Beard",
]) {
  const h = JSON.parse(fs.readFileSync(path.join(hairDir, name + ".gltf")));
  for (const mat of h.materials) {
    delete mat.normalTexture;
    delete mat.pbrMetallicRoughness.baseColorTexture;
    delete mat.pbrMetallicRoughness.metallicRoughnessTexture;
  }
  delete h.images;
  delete h.textures;
  delete h.samplers;
  h.asset.copyright = "Hairstyle by Quaternius. CC0 1.0.";
  fs.writeFileSync(path.join(output, name + ".gltf"), JSON.stringify(h));
  for (const buffer of h.buffers)
    fs.copyFileSync(
      path.join(hairDir, buffer.uri),
      path.join(output, buffer.uri),
    );
}
fs.copyFileSync(
  path.join(pack, "License_Standard.txt"),
  path.join(output, "Quaternius-LICENSE.txt"),
);
console.log({
  headBytes: offset,
  meshes: g.meshes.map((m) => ({
    name: m.name,
    vertices: g.accessors[m.primitives[0].attributes.POSITION].count,
  })),
  headBounds: g.accessors[g.meshes[2].primitives[0].attributes.POSITION],
});

// Downsample generic CC0 UV maps only. Profile portraits never enter this pipeline.
const { chromium } = await import("@playwright/test");
const browser = await chromium.launch({
  channel: process.env.PLAYWRIGHT_CHANNEL ?? "chrome",
  headless: true,
});
try {
  const page = await browser.newPage();
  await page.setContent("<!doctype html><html><body></body></html>");
  for (const file of ["eyes.png", "head-normal.png"]) {
    const original = fs
      .readFileSync(path.join(output, file))
      .toString("base64");
    const encoded = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = "data:image/png;base64," + data;
      await img.decode();
      const canvas = document.createElement("canvas"),
        scale = Math.min(
          1,
          512 / Math.max(img.naturalWidth, img.naturalHeight),
        );
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL("image/png").split(",")[1];
    }, original);
    fs.writeFileSync(path.join(output, file), Buffer.from(encoded, "base64"));
  }
} finally {
  await browser.close();
}
