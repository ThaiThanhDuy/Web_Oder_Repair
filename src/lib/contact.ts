export function telHref(e164: string): string {
  return `tel:${e164}`;
}

export function zaloHref(zaloPhone: string): string {
  return `https://zalo.me/${zaloPhone}`;
}
