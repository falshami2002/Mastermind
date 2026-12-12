/** Guard for auth redirects — reject protocol-relative and absolute URLs. */
export function isSafeRelativePath(path: string): boolean {
  return path.startsWith("/") && !path.startsWith("//") && !path.includes("\\");
}
