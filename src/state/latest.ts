/** Only the newest request of a list counts: a late answer to an older one must not overwrite it. */
export function latest() {
  let n = 0;
  return () => {
    const mine = ++n;
    return () => mine === n;
  };
}
