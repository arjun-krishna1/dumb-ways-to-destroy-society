/** Trauma-based screen shake. Returns zero offset when reduced motion is on. */
export class Shake {
  private trauma = 0;
  private t = 0;
  constructor(private reduced: () => boolean) {}

  /** amount 0..1; stacks and decays. */
  add(amount: number): void {
    if (this.reduced()) return;
    this.trauma = Math.min(1, this.trauma + amount);
  }

  update(dt: number): void {
    this.t += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
  }

  offset(): { x: number; y: number; r: number } {
    if (this.trauma <= 0 || this.reduced()) return { x: 0, y: 0, r: 0 };
    const k = this.trauma * this.trauma;
    const t = this.t * 38;
    return {
      x: k * 22 * (Math.sin(t * 1.1) * 0.6 + Math.sin(t * 2.3 + 1.7) * 0.4),
      y: k * 16 * (Math.sin(t * 1.7 + 0.5) * 0.6 + Math.sin(t * 2.9) * 0.4),
      r: k * 0.03 * Math.sin(t * 1.3 + 2.1),
    };
  }
}
