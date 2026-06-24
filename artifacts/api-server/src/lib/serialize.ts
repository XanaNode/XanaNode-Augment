export function ser<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
