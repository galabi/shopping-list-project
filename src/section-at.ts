interface Section<Id> {
  id: Id;
  top: number;
  bottom: number;
}

/**
 * The section at this height, or the nearest one. Comparing centres instead would pick a short neighbour
 * over the long section that the finger is still on.
 */
export function sectionAt<Id>(y: number, sections: Section<Id>[]): Id | null {
  const distance = ({ top, bottom }: Section<Id>) => Math.max(top - y, y - bottom, 0);
  let nearest: Section<Id> | null = null;
  for (const section of sections) {
    if (!nearest || distance(section) < distance(nearest)) nearest = section;
  }
  return nearest && nearest.id;
}
