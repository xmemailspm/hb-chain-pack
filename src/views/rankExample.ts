/** 仅拆分固定示例总数（分或次），整数余数按名次分配，避免小数累加偏差。 */
export function splitExample(total: number) {
  return [0, 1, 2].map(index => Math.floor((total + 2 - index) / 3))
}
