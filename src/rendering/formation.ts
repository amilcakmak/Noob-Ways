/**
 * Computes mirror-symmetric [x, z] slot positions centered around x = 0
 * for any team count so single units stand dead center and larger groups
 * always stay visually balanced on both sides.
 */
export function computeSymmetricFormation(
  count: number,
  side: 'hero' | 'enemy',
): [number, number][] {
  const n = Math.max(0, Math.floor(count));
  if (n === 0) return [];
  const zFront = side === 'hero' ? 3.2 : -2.5;
  const rowStep = side === 'hero' ? 0.95 : -1.1;

  if (n === 1) return [[0, zFront]];
  if (n === 2) return [[-1.25, zFront], [1.25, zFront]];
  if (n === 3) return [[0, zFront], [-1.9, zFront + rowStep], [1.9, zFront + rowStep]];
  if (n === 4) {
    return [
      [-1.1, zFront],
      [1.1, zFront],
      [-2.0, zFront + rowStep],
      [2.0, zFront + rowStep],
    ];
  }

  // 5+: anchor unit 0 (e.g. Boss or frontline tank) dead center, fill symmetric rows behind
  const slots: [number, number][] = [[0, zFront]];
  let remaining = n - 1;
  let row = 1;
  while (remaining > 0) {
    const z = zFront + row * rowStep;
    const perRow = Math.min(remaining, row === 1 ? 2 : 3);
    if (perRow === 1) {
      slots.push([0, z]);
    } else if (perRow === 2) {
      const spread = row === 1 ? 1.95 : 1.25;
      slots.push([-spread, z], [spread, z]);
    } else {
      slots.push([0, z], [-2.15, z], [2.15, z]);
    }
    remaining -= perRow;
    row += 1;
  }
  return slots;
}
