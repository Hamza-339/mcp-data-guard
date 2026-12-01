/**
 * ADR-0003: a Principal is established only from the launch environment,
 * never from a request. There is no other constructor for this type.
 */
export interface Principal {
  readonly id: string;
  readonly role: string;
}

export function loadPrincipalFromEnv(
  env: Partial<Record<'PRINCIPAL_ID' | 'PRINCIPAL_ROLE', string>>,
): Principal {
  const id = env.PRINCIPAL_ID;
  if (!id) {
    throw new Error(
      'PRINCIPAL_ID is missing from the launch environment; refusing to start without a Principal.',
    );
  }

  const role = env.PRINCIPAL_ROLE;
  if (!role) {
    throw new Error(
      'PRINCIPAL_ROLE is missing from the launch environment; refusing to start without a Principal.',
    );
  }

  return Object.freeze({ id, role });
}
