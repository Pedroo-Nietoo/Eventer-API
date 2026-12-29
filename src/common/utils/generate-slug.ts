export default function generateSlug(title: string): string {
  let slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replaceAll(/[^a-z0-9]+/g, '-');

  if (slug.startsWith('-')) {
    slug = slug.slice(1);
  }

  if (slug.endsWith('-')) {
    slug = slug.slice(0, -1);
  }

  return slug;
}
