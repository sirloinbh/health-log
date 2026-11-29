/** A food as the screens show it: "brand name", or just the name when it has no brand (#198). */
export const fullName = ({ brand, name }: { brand: string | null; name: string }) =>
  brand ? `${brand} ${name}` : name;
