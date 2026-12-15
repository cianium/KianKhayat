// Explicit framework metadata wins; older approved Studio records continue to work.
export function projectFrameworks(project: {frameworks?: string[]; tags: string[]}): string[] {
  return project.frameworks ?? project.tags.filter(tag => /^(?:Astro|React|Vue|Angular|Svelte|Next\.js|Nuxt|Laravel|Django|Flask|Express|Tailwind CSS)(?:\s|$)/i.test(tag));
}
export function cardSummary(project: {shortSummary?: string; summary: string}): string {
  return project.shortSummary?.trim() || project.summary.split(/\n\s*\n/)[0].trim();
}
