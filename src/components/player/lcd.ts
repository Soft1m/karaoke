/** The unlit segments behind an LCD figure: every digit becomes "8" ("01:42" -> "88:88"). */
export const ghostOf = (s: string) => s.replace(/\d/g, "8");
