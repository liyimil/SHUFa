import type { components } from "./generated.js";

type PublishedGrade =
  components["schemas"]["PublishedGlyph"]["authenticityGrade"];

export const authenticityLabels: Record<PublishedGrade, string> = {
  A_ORIGINAL: "A · 原作",
  B_RUBBING_OR_AUTHORIZED_EDITION: "B · 拓本、摹本或授权版本",
  C_MODERN_COPY: "C · 现代临摹（非原作）",
};

export type { components, operations, paths } from "./generated.js";
export {
  ApiClientError,
  apiRequestIdHint,
  readApiClientError,
} from "./client-error";
