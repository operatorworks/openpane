// Verification policy only: this module is never part of a published runtime.
// Keep service names in this one inventory so generic implementations stay neutral.
export const serviceDependency = /\b(?:crew|birbcrew|coworkers|crabber)\b/iu;
export function assertNoServiceDependency(input) {
  if (serviceDependency.test(input)) throw new Error(`Service-specific browser dependency: ${input}`);
}
