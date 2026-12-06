/** The item at `index` of a list a test expects to be long enough; fails the test with a clear message if it is not. */
export function at<T>(list: readonly T[], index: number): T {
  const item = list[index];
  if (item === undefined) {
    throw new Error(`Expected an item at index ${index}, the list has ${list.length}`);
  }
  return item;
}
