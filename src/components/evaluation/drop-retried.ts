/**
 * Photos sans les échecs choisis de nouveau. Un seul échec retiré par photo choisie : un iPhone donne le même
 * nom (« image.jpg ») à des photos différentes.
 */
export function dropRetried<T extends { name: string; status: string }>(photos: T[], chosen: string[]): T[] {
  const names = [...chosen];
  return photos.filter(({ name, status }) => {
    const retried = status === "ok" ? -1 : names.indexOf(name);
    if (retried === -1) return true;
    names.splice(retried, 1);
    return false;
  });
}
