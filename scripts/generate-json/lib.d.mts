export interface Mesh { positions: number[]; normals: number[]; indices: number[] }
export type Axis = 'x' | 'y' | 'z';
export function box(o: { size: [number, number, number]; at?: [number, number, number] }): Mesh;
export function cylinder(o: { radius?: number; radiusTop?: number; height: number; axis?: Axis; at?: [number, number, number]; segments?: number }): Mesh;
export function cone(o: { radius: number; height: number; axis?: Axis; at?: [number, number, number]; segments?: number }): Mesh;
export function sphere(o: { radius: number; at?: [number, number, number]; segments?: number }): Mesh;
export interface Part extends Mesh { name: string; pos: [number, number, number]; color: number[] }
export function part(name: string, pos: [number, number, number], prims: Mesh[], opts?: { color?: [number, number, number] }): Part;
export function buildGlb(parts: Part[]): Buffer;
export function writeGlb(path: string, parts: Part[]): void;
