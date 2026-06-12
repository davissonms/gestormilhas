/**
 * Re-export of the canonical `idade` helper.
 *
 * The implementation lives in `@gestormilhas/shared` so both API serializers
 * and Web display use the SAME algorithm (Mi-5 — avoid duplication).
 * Age is derived (D-03, CLI-02) — NEVER persisted.
 */
export { idade } from '@gestormilhas/shared';
