import type { Annotation, AnnotationType } from "../types";

export type AnnotationTypeFilter = AnnotationType | "all";

export function filterAnnotations(
  annotations: Annotation[],
  type: AnnotationTypeFilter = "all",
  trash = false,
): Annotation[] {
  return annotations.filter(annotation =>
    !!annotation.deletedAt === trash && (type === "all" || annotation.type === type));
}
