import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial, OctahedronGeometry } from 'three';

export type Inlay = Mesh<BufferGeometry, MeshStandardMaterial>;

export class Goldsmith {
  private readonly points: number[] = [];
  private readonly colors: number[] = [];

  private lay(shape: BufferGeometry, tint: string, x: number, y: number, z: number, tilt: number): void {
    shape.rotateZ(tilt);
    shape.translate(x, y, z);
    const p = shape.getAttribute('position');
    const color: Color = new Color(tint);
    const count: number = shape.index?.count ?? p.count;
    for (let i: number = 0; i < count; i++) {
      const j: number = shape.index?.getX(i) ?? i;
      this.points.push(p.getX(j), p.getY(j), p.getZ(j));
      this.colors.push(color.r, color.g, color.b);
    }
    shape.dispose();
  }

  bar(tint: string, x: number, y: number, z: number, width: number, height: number, depth: number, tilt: number = 0): void {
    this.lay(new BoxGeometry(width, height, depth), tint, x, y, z, tilt);
  }

  socket(tint: string, x: number, y: number, z: number, top: number, base: number, height: number): void {
    this.lay(new CylinderGeometry(top, base, height, 10), tint, x, y, z, 0);
  }

  gem(tint: string, x: number, y: number, z: number, width: number, length: number, tilt: number = 0): void {
    this.lay(new OctahedronGeometry(1).scale(width, length, width), tint, x, y, z, tilt);
  }

  finish(): Inlay {
    const geometry: BufferGeometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.points, 3));
    geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.computeVertexNormals();
    return new Mesh(geometry, new MeshStandardMaterial({ vertexColors: true, metalness: 0.32, roughness: 0.46 }));
  }
}

export function releaseInlay(mesh: Inlay): void {
  mesh.removeFromParent();
  mesh.geometry.dispose();
  mesh.material.dispose();
}
