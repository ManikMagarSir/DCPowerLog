import type { Inspection, Template, TemplateSection } from "./types";

export function progressFor(
  template: Template,
  inspection: Inspection,
): { answered: number; total: number; notOk: number } {
  let answered = 0;
  let total = 0;
  let notOk = 0;
  for (const section of template.sections) {
    if (section.kind !== "checklist") continue;
    for (const item of section.items) {
      total += 1;
      const status = inspection.answers[item.id]?.status;
      if (status === "ok" || status === "not_ok") answered += 1;
      if (status === "not_ok") notOk += 1;
    }
  }
  return { answered, total, notOk };
}

export function groupSections(template: Template): Array<[string, TemplateSection[]]> {
  const groups = new Map<string, TemplateSection[]>();
  for (const section of template.sections) {
    const list = groups.get(section.group) ?? [];
    list.push(section);
    groups.set(section.group, list);
  }
  return Array.from(groups.entries());
}
