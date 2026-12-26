// A machine-readable credit is not proof of permission: the normal rights
// review, publication and validity checks are still mandatory.
export function hasCopyCredit(rights: {
  attributionText: string | null;
  licenseName: string | null;
}): boolean {
  return Boolean(
    rights.licenseName?.trim() &&
    /^临摹者：[^\s；;，,。]/u.test(rights.attributionText ?? ""),
  );
}
