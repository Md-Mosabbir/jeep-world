/**
 * What makes one kind of plant or thing differ from the next: colours, size,
 * sway, glow. It is kept in a little texture, a row for each kind, and not
 * written into the shader. So all kinds share one shader, where each used to
 * have its own: dozens fewer to make as the game starts, and none left to make
 * in the middle of a drive.
 */
import { DataTexture, FloatType, NearestFilter, RGBAFormat, type Node } from 'three/webgpu';
import { int, ivec2, textureLoad } from 'three/tsl';

type Four = readonly [number, number, number, number];

export class KindTable {
  private readonly data: Float32Array;
  readonly texture: DataTexture;
  private rows = 0;

  constructor(
    private readonly columns: number,
    private readonly most: number,
  ) {
    this.data = new Float32Array(columns * most * 4);
    this.texture = new DataTexture(this.data, columns, most, RGBAFormat, FloatType);
    this.texture.minFilter = this.texture.magFilter = NearestFilter;
    this.texture.needsUpdate = true;
  }

  /** Writes down a kind and gives its number, for its InstancePool. */
  add(...cells: Four[]): number {
    if (this.rows >= this.most || cells.length !== this.columns) throw new Error('This kind does not fit the table');
    cells.forEach((c, i) => this.data.set(c, (this.rows * this.columns + i) * 4));
    this.texture.needsUpdate = true;
    return this.rows++;
  }

  /** One column, for the kind whose number is `kind`. Read it for each corner (varying), not for each pixel. */
  read(column: number, kind: Node<'float'>): Node<'vec4'> {
    return textureLoad(this.texture, ivec2(int(column), int(kind.add(0.5)))) as unknown as Node<'vec4'>;
  }

  dispose(): void {
    this.texture.dispose();
  }
}
