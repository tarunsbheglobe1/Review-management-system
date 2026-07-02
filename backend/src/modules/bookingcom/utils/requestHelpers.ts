import { normalizeString } from "../../../utils/params";

// Route params are always plain strings at runtime; this just satisfies
// the (loosely-typed) Express `ParamsDictionary` and query typings.
export function param(value: unknown): string {
  return normalizeString(value) ?? "";
}

export function queryParam(value: unknown): string | undefined {
  return normalizeString(value);
}
