import "server-only";
import { randomInt } from "node:crypto";
import { checkPasswordPolicy } from "./password";

// No look-alikes: no i, l, o, 0, 1.
export const TEMP_PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

const GROUPS = 4;
const GROUP_LENGTH = 4;

function build(rand: (max: number) => number): string {
  const groups: string[] = [];
  for (let g = 0; g < GROUPS; g += 1) {
    let group = "";
    for (let i = 0; i < GROUP_LENGTH; i += 1) {
      group += TEMP_PASSWORD_ALPHABET.charAt(
        rand(TEMP_PASSWORD_ALPHABET.length),
      );
    }
    groups.push(group);
  }
  return groups.join("-");
}

/**
 * Four groups of four characters, e.g. "k7mq-x2hd-p9wt-c4nr". Generated again
 * in the rare case that it fails the password policy.
 */
export function generateTempPassword(
  rand: (max: number) => number = (max) => randomInt(max),
): string {
  for (;;) {
    const candidate = build(rand);
    if (checkPasswordPolicy(candidate) === null) return candidate;
  }
}
