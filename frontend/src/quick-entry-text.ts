/** "3 cups · 750 ml" for the water counter. */
export const waterText = (count: number, amount: number) =>
  `${count} ${count === 1 ? 'cup' : 'cups'} · ${amount.toLocaleString('en-US')} ml`;
