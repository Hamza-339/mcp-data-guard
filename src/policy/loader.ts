import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

export const DEFAULT_POLICY_PATH = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../policy/roles.json',
);

/**
 * GLOSSARY: Role -> Actions mapping, version-controlled. The parser is
 * fail-closed (#5): any malformed input, or any Action name the registry
 * doesn't recognize, is refused outright rather than loaded partially.
 */
export interface Policy {
  isActionAllowed(role: string, actionName: string): boolean;
}

const PolicyFileSchema = z.record(z.string(), z.array(z.string()));

export function parsePolicy(raw: string, knownActionNames: ReadonlySet<string>): Policy {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error('Policy file is not valid JSON; refusing to start.');
  }

  const result = PolicyFileSchema.safeParse(parsed);
  if (!result.success) {
    throw new Error('Policy file is malformed (expected a Role -> Action name[] mapping); refusing to start.');
  }

  const rolesToActionNames = result.data;
  for (const [role, actionNames] of Object.entries(rolesToActionNames)) {
    for (const actionName of actionNames) {
      if (!knownActionNames.has(actionName)) {
        throw new Error(
          `Policy file maps Role "${role}" to unknown Action "${actionName}"; refusing to start.`,
        );
      }
    }
  }

  const rolesToActionSets = new Map(
    Object.entries(rolesToActionNames).map(([role, actionNames]) => [role, new Set(actionNames)]),
  );

  return {
    isActionAllowed(role: string, actionName: string): boolean {
      return rolesToActionSets.get(role)?.has(actionName) ?? false;
    },
  };
}

export function loadPolicyFromFile(filePath: string, knownActionNames: ReadonlySet<string>): Policy {
  return parsePolicy(readFileSync(filePath, 'utf8'), knownActionNames);
}
