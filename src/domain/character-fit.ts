export interface CharacterPose {
  bodyY: number;
  bodyAngle: number;
  headAngle: number;
  headPivot: number;
}
export interface FaceFit {
  x: number;
  y: number;
  sx: number;
  sy: number;
  angle: number;
}
// Anchors in the 272 × 512 character coordinate system. These are geometry only.
export const FACE_FITS: Readonly<Record<string, FaceFit>> = {
  "c829a86c-97a4-49e6-a8b3-481ef20feb81": {
    x: 136,
    y: 104,
    sx: 1,
    sy: 1,
    angle: 0,
  },
  "3a83bc45-af34-47be-b098-cd06e87f6d95": {
    x: 136,
    y: 100,
    sx: 0.96,
    sy: 1,
    angle: 0,
  },
  "b87454e8-3c75-4500-80f8-513c71b219fe": {
    x: 136,
    y: 98,
    sx: 1.03,
    sy: 1.3,
    angle: 0,
  },
  "7d962eae-f944-48d6-a10a-a591a9258e5d": {
    x: 136,
    y: 94,
    sx: 1,
    sy: 1.15,
    angle: 0,
  },
  "aa3f52dd-00a8-431b-94c8-e50bc2c20432": {
    x: 136,
    y: 96,
    sx: 0.98,
    sy: 1.18,
    angle: 0,
  },
  "884ac43c-067b-4c16-a5ff-84c4bc6830e4": {
    x: 136,
    y: 102,
    sx: 0.9,
    sy: 1,
    angle: 0,
  },
  "084dfc87-2091-47ef-b0c3-cf42a8a417a8": {
    x: 136,
    y: 103,
    sx: 1.08,
    sy: 1.18,
    angle: 0,
  },
  "ad2f088d-7508-48a6-88b2-5920f954a58b": {
    x: 136,
    y: 106,
    sx: 1.07,
    sy: 1.2,
    angle: 0,
  },
  "f46c651c-3661-4b5e-afdb-633242f21634": {
    x: 136,
    y: 101,
    sx: 0.98,
    sy: 1,
    angle: 0,
  },
  "a1398844-d9ed-44de-ac4b-e8e385e4553b": {
    x: 136,
    y: 100,
    sx: 0.98,
    sy: 1,
    angle: 0,
  },
  "bdfe1685-9722-49b7-9ebe-07f1dc329a07": {
    x: 136,
    y: 101,
    sx: 1.04,
    sy: 1.2,
    angle: 0,
  },
  "82ecd33d-e244-496c-8361-04acb8356aab": {
    x: 136,
    y: 102,
    sx: 0.98,
    sy: 1,
    angle: 0,
  },
};
export const faceFit = (id: string): FaceFit =>
  FACE_FITS[id] ?? { x: 136, y: 104, sx: 1, sy: 1, angle: 0 };
export const faceTransform = (f: FaceFit) =>
  `translate(${f.x} ${f.y}) rotate(${f.angle}) scale(${f.sx} ${f.sy}) translate(-136 -104)`;
